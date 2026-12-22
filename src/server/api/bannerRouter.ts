import type express from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { countryCodeToCountryGroupId } from '../../shared/lib';
import type {
    BannerDesignFromTool,
    BannerProps,
    BannerTargeting,
    BannerTest,
    TestTracking,
    Tracking,
} from '../../shared/types';
import { channelFromBannerChannel } from '../../shared/types';
import type { ExclusionSettings } from '../channelExclusions';
import type { ChannelSwitches } from '../channelSwitches';
import type { ContributionsOnlyCountriesConfig } from '../contributionsOnly';
import type { DefaultChoiceCardSettings } from '../defaultChoiceCardSettings';
import type { Auxia, AuxiaInteractionType, GetTreatmentsAttributes } from '../lib/auxia';
import { isInAuxiaBannerRollout } from '../lib/auxia';
import {
    createAuxiaInteractionToken,
    verifyAuxiaInteractionToken,
} from '../lib/auxiaInteractionToken';
import { getChoiceCardsSettings } from '../lib/choiceCards/choiceCards';
import { getDeviceType } from '../lib/deviceType';
import type { TickerDataProvider } from '../lib/fetchTickerData';
import { getArticleViewCounts } from '../lib/history';
import type { MParticle, MParticleProfile } from '../lib/mParticle';
import { substituteMParticleTemplateInBannerVariant } from '../lib/mParticleTemplates';
import type { NewslettersByIdentityName } from '../lib/newsletters';
import { getConfiguredNewsletterBannerProps, isNewsletterBannerTest } from '../lib/newsletters';
import type { Okta } from '../lib/okta';
import type { Params } from '../lib/params';
import { getQueryParams } from '../lib/params';
import { getPromotionsForCountry, type PromotionsCache } from '../lib/promotions/promotions';
import { filterTestsForSensitiveContent, pageIdIsExcluded } from '../lib/targeting';
import { buildBannerCampaignCode } from '../lib/tracking';
import { bodyContainsAllFields, interactionRateLimiter } from '../middleware';
import type { ProductCatalog } from '../productCatalog';
import type { BanditData } from '../selection/banditData';
import type { BannerDeployTimesProvider } from '../tests/banners/bannerDeployTimes';
import { selectBannerTest } from '../tests/banners/bannerSelection';
import { getDesignForVariant } from '../tests/banners/channelBannerTests';
import type { Debug } from '../tests/epics/epicSelection';
import { inExclusions } from '../utils/channelExclusionsMatcher';
import { logError } from '../utils/logging';
import type { ValueProvider } from '../utils/valueReloader';

interface BannerDataResponse {
    data?: {
        module: {
            name: string;
            props: BannerProps;
        };
    };
    debug?: Debug;
}

export const buildBannerRouter = (
    channelSwitches: ValueProvider<ChannelSwitches>,
    tickerData: TickerDataProvider,
    bannerTests: ValueProvider<BannerTest[]>,
    bannerDeployTimes: BannerDeployTimesProvider,
    bannerDesigns: ValueProvider<BannerDesignFromTool[]>,
    banditData: ValueProvider<BanditData[]>,
    productCatalog: ValueProvider<ProductCatalog>,
    promotions: ValueProvider<PromotionsCache>,
    mParticle: MParticle,
    okta: Okta,
    auxia: Auxia,
    channelExclusions: ValueProvider<ExclusionSettings>,
    contributionsOnlyCountriesConfig: ValueProvider<ContributionsOnlyCountriesConfig>,
    defaultChoiceCardSettings: ValueProvider<DefaultChoiceCardSettings>,
    newsletters: ValueProvider<NewslettersByIdentityName>,
    interactionTokenSecret: string,
): Router => {
    const router = Router();

    const buildBannerData = async (
        targeting: BannerTargeting,
        params: Params,
        req: express.Request,
        getMParticleProfile: () => Promise<MParticleProfile | undefined>,
        checkAuxiaSuppression: (
            browserId: string,
            attributes: GetTreatmentsAttributes,
        ) => Promise<boolean>,
        inAuxiaRollout: boolean,
    ): Promise<BannerDataResponse> => {
        const { enableBanners, enableHardcodedBannerTests, enableScheduledBannerDeploys } =
            channelSwitches.get();
        const channelExclusionsData = channelExclusions.get();
        const contributionsOnlyCountries =
            contributionsOnlyCountriesConfig.get().contributionsOnlyCountries;
        if (!enableBanners) {
            return {};
        }

        if (pageIdIsExcluded(targeting)) {
            return {};
        }

        if (inExclusions(targeting, channelExclusionsData.banner)) {
            return {};
        }
        const newsletterData = newsletters.get();
        const filteredTests = filterTestsForSensitiveContent(
            bannerTests.get(),
            targeting.isSensitive,
        );
        const selectedTest = await selectBannerTest({
            targeting,
            userDeviceType: getDeviceType(req, params),
            tests: filteredTests,
            bannerDeployTimes,
            enableHardcodedBannerTests,
            enableScheduledDeploys: enableScheduledBannerDeploys,
            banditData: banditData.get(),
            getMParticleProfile,
            now: new Date(),
            forcedTestVariant: params.force,
            previewTestVariant: params.preview,
            checkAuxiaSuppression,
            inAuxiaRollout,
            contributionsOnlyCountries,
            newsletters: newsletterData,
        });

        if (selectedTest) {
            const { test, moduleName, targetingAbTest } = selectedTest;

            const mParticleProfile = test.mParticleTemplates?.length
                ? await getMParticleProfile()
                : undefined;

            const variant = mParticleProfile
                ? substituteMParticleTemplateInBannerVariant(
                      selectedTest.variant,
                      mParticleProfile.user_attributes,
                  )
                : selectedTest.variant;

            const testTracking: TestTracking = {
                abTestName: test.name,
                abTestVariant: variant.name,
                campaignCode: buildBannerCampaignCode(test, variant),
                componentType: variant.componentType,
                targetingAbTest,
                ...(variant.products && { products: variant.products }),
            };

            const tickerSettings =
                variant.tickerSettings &&
                tickerData.addTickerDataToSettings(variant.tickerSettings);

            const design = getDesignForVariant(variant, bannerDesigns.get());

            const requiredCountry = targeting.countryCode || 'GB';
            const requiredRegion = countryCodeToCountryGroupId(requiredCountry);
            const isVatCompliantCountry = !contributionsOnlyCountries.includes(requiredCountry);
            const applicablePromotions =
                design?.visual?.kind === 'ChoiceCards' && isVatCompliantCountry
                    ? getPromotionsForCountry(
                          variant.promoCodes ?? [],
                          promotions.get(),
                          requiredCountry,
                      )
                    : undefined;

            const forceNoDefault =
                test.name.includes('_NO_DEFAULT_CHOICE_CARD_') ||
                variant.name.includes('_NO_DEFAULT_CHOICE_CARD_');

            const forceExpanded = variant.name.includes('_NO_DEFAULT_CHOICE_CARD_');

            const isWeeklyPriceVariant = variant.name.includes('WEEKLY_PRICE');

            const choiceCardsSettings = applicablePromotions
                ? getChoiceCardsSettings(
                      requiredRegion,
                      channelFromBannerChannel(test.bannerChannel),
                      productCatalog.get(),
                      applicablePromotions,
                      variant.choiceCardsSettings ?? undefined,
                      forceNoDefault,
                      forceExpanded,
                      isWeeklyPriceVariant,
                      defaultChoiceCardSettings,
                  )
                : undefined;

            const props: BannerProps = {
                tracking: testTracking as Tracking, // PageTracking is added client-side
                bannerChannel: test.bannerChannel,
                countryCode: targeting.countryCode,
                content: variant.bannerContent,
                mobileContent: variant.mobileBannerContent,
                articleCounts: getArticleViewCounts(
                    targeting.weeklyArticleHistory,
                    test.articlesViewedSettings?.periodInWeeks,
                    test.articlesViewedSettings?.tagIds,
                ),
                hasOptedOutOfArticleCount: targeting.hasOptedOutOfArticleCount,
                tickerSettings,
                separateArticleCount: variant.separateArticleCount,
                separateArticleCountSettings: variant.separateArticleCountSettings,
                choiceCardsSettings,
                design,
                abandonedBasket: targeting.abandonedBasket,
                isCollapsible: variant.isCollapsible ?? undefined,
                promoCodes:
                    applicablePromotions?.map((promo) => promo.promoCode) ??
                    variant.promoCodes ??
                    [],
            };

            if (!isNewsletterBannerTest(test)) {
                return { data: { module: { name: moduleName, props } } };
            }

            const newsletterProps = getConfiguredNewsletterBannerProps(
                test,
                newsletterData,
                design,
                variant.bannerContent,
            );
            if (!newsletterProps) {
                logError(
                    `Unable to build configured newsletter banner ${test.name}: missing or incompatible design, newsletter or image data`,
                );
                return { data: undefined };
            }

            return {
                data: {
                    module: {
                        name: moduleName,
                        props: { ...props, ...newsletterProps },
                    },
                },
            };
        } else {
            // No banner
            return { data: undefined };
        }
    };

    router.post(
        '/banner',
        async (
            req: express.Request<Record<string, never>, unknown, { targeting: BannerTargeting }>,
            res: express.Response,
            next: express.NextFunction,
        ) => {
            try {
                const { targeting } = req.body;
                const params = getQueryParams(req.query);
                const authHeader = req.headers.authorization;
                const switches = channelSwitches.get();
                const inAuxiaRollout = isInAuxiaBannerRollout(switches, targeting);
                const { fetchProfile, forLogging: mParticleLogging } = mParticle.getProfileFetcher(
                    switches,
                    okta,
                    authHeader,
                    targeting.isSignedIn ? undefined : targeting.browserId,
                    !!params.preview,
                );
                const {
                    checkAuxiaSuppression,
                    forLogging: auxiaStatus,
                    getTreatment,
                } = auxia.getBannerSuppressedChecker(switches, targeting.auxiaRolloutMvtId);

                const response = await buildBannerData(
                    targeting,
                    params,
                    req,
                    fetchProfile,
                    checkAuxiaSuppression,
                    inAuxiaRollout,
                );

                // Enrich the response with auxia treatment data if available
                const auxiaTreatment = getTreatment();
                if (response.data && auxiaTreatment) {
                    response.data.module.props.tracking = {
                        ...response.data.module.props.tracking,
                        auxia: targeting.browserId
                            ? {
                                  ...auxiaTreatment,
                                  interactionToken: createAuxiaInteractionToken(
                                      interactionTokenSecret,
                                      {
                                          aud: 'banner',
                                          browserId: targeting.browserId,
                                          treatmentTrackingId: auxiaTreatment.treatmentTrackingId,
                                          treatmentId: auxiaTreatment.treatmentId,
                                          surface: 'SUPPORTER_REVENUE_BANNER',
                                      },
                                  ),
                              }
                            : auxiaTreatment,
                    };
                }

                // for response logging
                const { mParticleProfileStatus, mParticleProfileSource } = mParticleLogging();
                res.locals.didRenderBanner = !!response.data;
                res.locals.hasAuthorization = !!authHeader;
                res.locals.gotMParticleProfile = mParticleProfileStatus === 'found';
                res.locals.mParticleProfileStatus = mParticleProfileStatus;
                res.locals.mParticleProfileSource = mParticleProfileSource;
                res.locals.auxiaBannerSuppressionStatus = auxiaStatus();
                // be specific about which fields to log, to avoid accidentally logging inappropriate things in future
                res.locals.bannerTargeting = {
                    shouldHideReaderRevenue: targeting.shouldHideReaderRevenue,
                    showSupportMessaging: targeting.showSupportMessaging,
                    countryCode: targeting.countryCode,
                    engagementBannerLastClosedAt: targeting.engagementBannerLastClosedAt,
                    subscriptionBannerLastClosedAt: targeting.subscriptionBannerLastClosedAt,
                    isPaidContent: targeting.isPaidContent,
                };

                res.send(response);
            } catch (error) {
                next(error);
            }
        },
    );

    router.post(
        '/banner/interaction',
        interactionRateLimiter,
        bodyContainsAllFields(['interactionToken', 'interactionType']),
        async (
            req: express.Request<
                Record<string, never>,
                unknown,
                {
                    interactionToken: string;
                    interactionType: AuxiaInteractionType;
                }
            >,
            res: express.Response,
            next: express.NextFunction,
        ) => {
            try {
                const parsedBody = z
                    .object({
                        interactionToken: z.string().min(1),
                        interactionType: z.enum(['VIEWED', 'CLICKED', 'SNOOZED', 'DISMISSED']),
                    })
                    .safeParse(req.body);
                if (!parsedBody.success) {
                    res.sendStatus(400);
                    return;
                }

                const claims = verifyAuxiaInteractionToken(
                    interactionTokenSecret,
                    parsedBody.data.interactionToken,
                    'banner',
                );
                if (claims?.surface !== 'SUPPORTER_REVENUE_BANNER') {
                    res.sendStatus(403);
                    return;
                }

                await auxia.logTreatmentInteraction({
                    browserId: claims.browserId,
                    treatmentTrackingId: claims.treatmentTrackingId,
                    treatmentId: claims.treatmentId,
                    surface: claims.surface,
                    interactionType: parsedBody.data.interactionType,
                    interactionTimeMicros: Date.now() * 1000,
                });

                res.send({ status: true });
            } catch (error) {
                next(error);
            }
        },
    );

    return router;
};
