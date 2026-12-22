import { isAfter } from 'date-fns/isAfter';
import { subDays } from 'date-fns/subDays';
import {
    countryCodeToCountryGroupId,
    inTargetedCountry,
    passesContributionsOnlyTargeting,
} from '../../../shared/lib';
import type {
    BannerTargeting,
    BannerTest,
    BannerTestSelection,
    BannerVariant,
    UserDeviceType,
} from '../../../shared/types';
import { uiIsDesign } from '../../../shared/types';
import type { GetTreatmentsAttributes } from '../../lib/auxia';
import { daysSince } from '../../lib/dates';
import { historyWithinArticlesViewedSettings } from '../../lib/history';
import { matchesHoldbackRequirement } from '../../lib/holdbackTargeting';
import type { MParticleProfile } from '../../lib/mParticle';
import { matchesMParticleTemplates } from '../../lib/mParticleTemplates';
import type { NewslettersByIdentityName } from '../../lib/newsletters';
import { isNewsletterBannerTest } from '../../lib/newsletters';
import { matchNewsletterTargeting } from '../../lib/newsletterTargeting';
import type { TestVariant } from '../../lib/params';
import {
    abandonedBasketMatches,
    audienceMatches,
    consentStatusMatches,
    correctSignedInStatus,
    deviceTypeMatches,
    matchesMParticleAudience,
    pageContextMatches,
} from '../../lib/targeting';
import { selectTargetingTest } from '../../lib/targetingTesting';
import type { BanditData } from '../../selection/banditData';
import { selectVariant } from '../../selection/selectVariant';
import { isWithinScheduler } from '../../utils/schedulerCheck';
import type { ScheduledBannerDeploys } from './bannerDeploySchedule';
import {
    defaultDeploySchedule,
    getLastScheduledDeploy,
    scheduleForWeekdays,
} from './bannerDeploySchedule';
import type { BannerDeployTimesProvider, ReaderRevenueRegion } from './bannerDeployTimes';
import { bannerTargetingTests } from './bannerTargetingTests';

export const readerRevenueRegionFromCountryCode = (countryCode: string): ReaderRevenueRegion => {
    switch (true) {
        case countryCode === 'GB':
            return 'UnitedKingdom';
        case countryCode === 'US':
            return 'UnitedStates';
        case countryCode === 'AU':
            return 'Australia';
        case countryCodeToCountryGroupId(countryCode) === 'EURCountries':
            return 'EuropeanUnion';
        default:
            return 'RestOfWorld';
    }
};

// Don't show the abandonedBasket banner if it was closed less than 1 day ago
function canShowAbandonedBasketBanner(
    abandonedBasketBannerLastClosedAt: string | undefined,
    now: Date,
): boolean {
    if (!abandonedBasketBannerLastClosedAt) {
        return true;
    }

    return daysSince(new Date(abandonedBasketBannerLastClosedAt), now) > 0;
}

export const isCountryTargetedForBanner = (
    test: BannerTest,
    targeting: BannerTargeting,
): boolean => {
    const targetedCountryGroups = test.regionTargeting
        ? test.regionTargeting.targetedCountryGroups
        : test.locations;
    const targetedCountryCodes = test.regionTargeting
        ? test.regionTargeting.targetedCountryCodes
        : [];
    return inTargetedCountry(
        targeting.countryCode,
        targetedCountryGroups, // Country groups/region
        targetedCountryCodes, // Individual country codes
    );
};

/**
 * If the banner has been closed previously, can we show it again?
 * Takes into account both the manual deploys (from RRCP) and the scheduled deploys.
 *
 * @param targeting - the targeting data from the client
 * @param test - the banner test config
 * @param manualBannerDeployTimes - holds the times of manual banner deploys
 * @param now - the time now
 * @param scheduledBannerDeploys - the configured banner channel deploy schedule
 * @param inAuxiaRollout - whether the reader is eligible for Auxia banner requests
 */
export const canShowBannerAgain = (
    targeting: BannerTargeting,
    test: BannerTest,
    manualBannerDeployTimes: BannerDeployTimesProvider,
    now: Date,
    scheduledBannerDeploys?: ScheduledBannerDeploys,
    inAuxiaRollout = false,
): boolean => {
    const {
        subscriptionBannerLastClosedAt,
        engagementBannerLastClosedAt,
        signInBannerLastClosedAt,
        abandonedBasketBannerLastClosedAt,
    } = targeting;
    const { bannerChannel, deploySchedule } = test;

    const region = readerRevenueRegionFromCountryCode(targeting.countryCode);

    // Never show a sign in prompt banner if it has been closed previously
    if (bannerChannel === 'signIn') {
        return !signInBannerLastClosedAt;
    }

    if (bannerChannel === 'abandonedBasket') {
        return canShowAbandonedBasketBanner(abandonedBasketBannerLastClosedAt, now);
    }

    const canShow = (lastClosedRaw: string | undefined): boolean => {
        if (!lastClosedRaw) {
            return true; // banner not yet closed
        }

        const lastClosed = new Date(lastClosedRaw);
        const deployTimes = manualBannerDeployTimes.getDeployTimes(bannerChannel);
        const lastManualDeploy = deployTimes[region];

        if (inAuxiaRollout && bannerChannel === 'contributions') {
            const variantSchedule = manualBannerDeployTimes.getVariantSchedule();
            const regionalManualRedeployTimestamp =
                variantSchedule.manualRedeploysByRegion?.[region]?.timestamp;
            const hasNewerVariantManualRedeploy = [
                variantSchedule.lastManualRedeployTimestamp,
                regionalManualRedeployTimestamp,
            ].some((timestamp) => timestamp !== undefined && new Date(timestamp) > lastClosed);
            const lastVariantScheduledDeploy = scheduledBannerDeploys
                ? getLastScheduledDeploy(now, scheduleForWeekdays(variantSchedule.daysOfWeek))
                : undefined;
            return (
                hasNewerVariantManualRedeploy ||
                (lastVariantScheduledDeploy !== undefined &&
                    lastVariantScheduledDeploy > lastClosed)
            );
        }

        if (deploySchedule) {
            // this test has its own deploy schedule
            return isAfter(subDays(now, deploySchedule.daysBetween), lastClosed);
        }

        const lastScheduledDeploy = scheduledBannerDeploys
            ? getLastScheduledDeploy(now, scheduledBannerDeploys[bannerChannel])
            : undefined;
        return (
            lastManualDeploy > lastClosed ||
            (lastScheduledDeploy !== undefined && lastScheduledDeploy > lastClosed)
        );
    };

    return canShow(
        bannerChannel === 'subscriptions'
            ? subscriptionBannerLastClosedAt
            : engagementBannerLastClosedAt,
    );
};

const DESIGNABLE_BANNER_TEMPLATE_NAME = 'DesignableBanner';
const NEWSLETTER_BANNER_TEMPLATE_NAME = 'NewsletterBanner';

const getModuleNameForVariant = (variant: BannerVariant, test: BannerTest): string => {
    if (isNewsletterBannerTest(test)) {
        return NEWSLETTER_BANNER_TEMPLATE_NAME;
    }

    if (uiIsDesign(variant.template)) {
        return DESIGNABLE_BANNER_TEMPLATE_NAME;
    } else {
        return variant.template;
    }
};

const isMobileDevice = (deviceType: UserDeviceType): boolean =>
    deviceType === 'iOS' || deviceType === 'Android';

// Fronts content types, see DotcomContentType in guardian/frontend
const TWO_STEP_ALLOWED_CONTENT_TYPES: Array<BannerTargeting['contentType']> = [
    'Network Front',
    'Section',
    'Tag',
];

const isTwoStepBannerAllowed = (
    targeting: BannerTargeting,
    userDeviceType: UserDeviceType,
): boolean =>
    targeting.countryCode === 'GB' ||
    !isMobileDevice(userDeviceType) ||
    TWO_STEP_ALLOWED_CONTENT_TYPES.includes(targeting.contentType);

const resolveBannerStepMode = (
    variant: BannerVariant,
    targeting: BannerTargeting,
    userDeviceType: UserDeviceType,
    bypassTwoStepCheck = false,
): BannerVariant => {
    switch (variant.bannerStepMode) {
        case 'OneStep':
            return { ...variant, isCollapsible: false };
        case 'TwoStep':
            return { ...variant, isCollapsible: true };
        case 'TwoStepIfAllowed':
            return {
                ...variant,
                isCollapsible:
                    bypassTwoStepCheck || isTwoStepBannerAllowed(targeting, userDeviceType),
            };
        default:
            return variant;
    }
};

const getForcedVariant = (
    forcedTestVariant: TestVariant,
    tests: BannerTest[],
    targeting: BannerTargeting,
    userDeviceType: UserDeviceType,
    options: { liveOnly?: boolean; bypassTwoStepCheck?: boolean } = {},
): BannerTestSelection | null => {
    const { liveOnly = true, bypassTwoStepCheck = false } = options;
    const filteredTests = liveOnly ? tests.filter((test) => test.status === 'Live') : tests;
    const test = filteredTests.find(
        (test) => test.name.toLowerCase() === forcedTestVariant.testName.toLowerCase(),
    );
    const variant = test?.variants.find(
        (v) => v.name.toLowerCase() === forcedTestVariant.variantName.toLowerCase(),
    );

    if (test && variant) {
        const resolvedVariant = resolveBannerStepMode(
            variant,
            targeting,
            userDeviceType,
            bypassTwoStepCheck,
        );
        return {
            test,
            variant: resolvedVariant,
            moduleName: getModuleNameForVariant(resolvedVariant, test),
        };
    }
    return null;
};

const purchaseMatches = (
    test: BannerTest,
    purchaseInfo: BannerTargeting['purchaseInfo'],
    isSignedIn: boolean,
) => {
    const { purchaseInfo: testPurchaseInfo } = test;

    // Ignore tests specifying purchase info if user is signed in / if no purchase info in targeting
    if (isSignedIn || !purchaseInfo) {
        return !testPurchaseInfo;
    }

    const { product, userType } = purchaseInfo;
    const productValid = testPurchaseInfo?.product.includes(product);
    const userValid = testPurchaseInfo?.userType.includes(userType);

    return productValid && userValid;
};

const TAYLOR_REPORT_TAG_ID = 'news/series/cotton-capital';
const isTaylorReportPage = (targeting: BannerTargeting): boolean => {
    return Boolean(targeting.tagIds?.includes(TAYLOR_REPORT_TAG_ID));
};

const matchesFrontsOnlyRequirement = (test: BannerTest, targeting: BannerTargeting): boolean => {
    if (test.frontsOnly) {
        return targeting.contentType === 'Network Front';
    }
    return true;
};

/**
 * Banner behavior is controlled by bannerStepMode (OneStep, TwoStep or
 * TwoStepIfAllowed). Users outside the UK on mobile devices viewing anything
 * other than fronts are excluded from TwoStep tests, while TwoStepIfAllowed
 * banners are converted to one-step. If bannerStepMode is absent, the legacy
 * isCollapsible value is used to preserve backwards compatibility.
 *
 * This is required due to advertising restrictions outside the UK that prevent
 * the 2-step banner from being shown on mobile. CRM can do this manually per
 * test in the banner tool, but this makes it automatic.
 */
const shouldSkipTwoStepBannerTest = (
    test: BannerTest,
    targeting: BannerTargeting,
    userDeviceType: UserDeviceType,
): boolean => {
    const hasTwoStepVariant = test.variants.some(
        (variant) =>
            variant.bannerStepMode === 'TwoStep' ||
            (variant.bannerStepMode == null && variant.isCollapsible),
    );

    if (!hasTwoStepVariant) {
        return false;
    }

    return !isTwoStepBannerAllowed(targeting, userDeviceType);
};

interface SelectBannerTestData {
    targeting: BannerTargeting;
    userDeviceType: UserDeviceType;
    tests: BannerTest[];
    bannerDeployTimes: BannerDeployTimesProvider;
    enableHardcodedBannerTests: boolean;
    enableScheduledDeploys: boolean;
    banditData: BanditData[];
    getMParticleProfile: () => Promise<MParticleProfile | undefined>;
    now: Date;
    forcedTestVariant?: TestVariant;
    previewTestVariant?: TestVariant;
    checkAuxiaSuppression: (
        browserId: string,
        attributes: GetTreatmentsAttributes,
    ) => Promise<boolean>;
    inAuxiaRollout?: boolean;
    contributionsOnlyCountries?: string[];
    newsletters?: NewslettersByIdentityName;
}

export const selectBannerTest = async ({
    targeting,
    userDeviceType,
    tests,
    bannerDeployTimes,
    enableHardcodedBannerTests,
    enableScheduledDeploys,
    banditData,
    getMParticleProfile,
    now,
    forcedTestVariant,
    previewTestVariant,
    checkAuxiaSuppression,
    inAuxiaRollout = false,
    contributionsOnlyCountries = [],
    newsletters = new Map(),
}: SelectBannerTestData): Promise<BannerTestSelection | null> => {
    if (isTaylorReportPage(targeting)) {
        return null;
    }

    if (forcedTestVariant) {
        return getForcedVariant(forcedTestVariant, tests, targeting, userDeviceType);
    }

    if (previewTestVariant) {
        return getForcedVariant(previewTestVariant, tests, targeting, userDeviceType, {
            liveOnly: false,
            bypassTwoStepCheck: true,
        });
    }

    const targetingTest = selectTargetingTest(targeting.mvtId, targeting, bannerTargetingTests);
    if (targetingTest && !targetingTest.canShow) {
        return null;
    }

    let selection: BannerTestSelection | null = null;

    for (const test of tests) {
        const deploySchedule = enableScheduledDeploys
            ? (targetingTest?.deploySchedule ?? defaultDeploySchedule)
            : undefined;

        if (
            test.status === 'Live' &&
            matchNewsletterTargeting(test, newsletters) &&
            !shouldSkipTwoStepBannerTest(test, targeting, userDeviceType) &&
            (!test.canRun || test.canRun(targeting)) &&
            (enableHardcodedBannerTests || !test.isHardcoded) &&
            !targeting.shouldHideReaderRevenue &&
            !targeting.isPaidContent &&
            audienceMatches(targeting.showSupportMessaging, test.userCohort) &&
            isCountryTargetedForBanner(test, targeting) &&
            passesContributionsOnlyTargeting(
                test.regionTargeting,
                targeting.countryCode,
                contributionsOnlyCountries,
            ) &&
            !(test.articlesViewedSettings && targeting.hasOptedOutOfArticleCount) &&
            historyWithinArticlesViewedSettings(
                test.articlesViewedSettings,
                targeting.weeklyArticleHistory,
                now,
            ) &&
            deviceTypeMatches(test, userDeviceType) &&
            purchaseMatches(test, targeting.purchaseInfo, targeting.isSignedIn) &&
            canShowBannerAgain(
                targeting,
                test,
                bannerDeployTimes,
                now,
                deploySchedule,
                inAuxiaRollout,
            ) &&
            correctSignedInStatus(targeting.isSignedIn, test.signedInStatus) &&
            pageContextMatches(targeting, test.contextTargeting) &&
            consentStatusMatches(targeting.hasConsented, test.consentStatus) &&
            abandonedBasketMatches(test.bannerChannel, targeting.abandonedBasket) &&
            matchesFrontsOnlyRequirement(test, targeting) &&
            matchesHoldbackRequirement(test, targeting.inHoldbackGroup) &&
            (!test.scheduler || isWithinScheduler(test.scheduler, now)) &&
            (await matchesMParticleAudience(
                getMParticleProfile,
                test.mParticleAudience ?? undefined,
                test.mParticleExcludeAudience ?? undefined,
            )) &&
            (await matchesMParticleTemplates(
                getMParticleProfile,
                test.mParticleTemplates ?? undefined,
            ))
        ) {
            const result = selectVariant<BannerVariant, BannerTest>(
                test,
                targeting.mvtId,
                banditData,
            );

            if (result) {
                const variant = resolveBannerStepMode(result.variant, targeting, userDeviceType);
                selection = {
                    test: result.test,
                    variant,
                    moduleName: getModuleNameForVariant(variant, result.test),
                    targetingAbTest: targetingTest ? targetingTest.test : undefined,
                };
                break;
            }
        }
    }

    if (!selection) {
        return null;
    }

    // If we have a browserId then check if auxia wants us to suppress the banner
    if (targeting.browserId) {
        const isSuppressed = await checkAuxiaSuppression(targeting.browserId, {
            isSupporter: !targeting.showSupportMessaging,
            hasConsented: targeting.hasConsented,
            countryCode: targeting.countryCode,
            dailyArticleCount: targeting.articleCountToday,
            articleIdentifier: targeting.pageId,
        });
        if (isSuppressed) {
            return null;
        }
    }

    return selection;
};
