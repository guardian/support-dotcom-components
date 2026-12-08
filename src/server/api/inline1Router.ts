import type express from 'express';
import { Router } from 'express';
import type {
    Inline1Props,
    Inline1Targeting,
    Inline1Test,
    TestTracking,
    Tracking,
} from '../../shared/types';
import type { ChannelSwitches } from '../channelSwitches';
import type { ContributionsOnlyCountriesConfig } from '../contributionsOnly';
import { getDeviceType } from '../lib/deviceType';
import { getInline1BidPrice } from '../lib/inline1BidPrices';
import { getInline1Variant } from '../lib/inline1Newsletter';
import type { MParticle, MParticleProfile } from '../lib/mParticle';
import type { NewslettersByIdentityName } from '../lib/newsletters';
import type { Okta } from '../lib/okta';
import { getQueryParams } from '../lib/params';
import { pageIdIsExcluded } from '../lib/targeting';
import { selectInline1Test } from '../tests/inline1/inline1Selection';
import type { ValueProvider } from '../utils/valueReloader';

interface Inline1DataResponse {
    data?: {
        module: {
            name: string;
            props: Inline1Props;
        };
        meta: TestTracking;
        bid: string;
    };
}

export const buildInline1Router = (
    channelSwitches: ValueProvider<ChannelSwitches>,
    tests: ValueProvider<Inline1Test[]>,
    mParticle: MParticle,
    okta: Okta,
    contributionsOnlyCountriesConfig: ValueProvider<ContributionsOnlyCountriesConfig>,
    newsletters: ValueProvider<NewslettersByIdentityName>,
): Router => {
    const router = Router();

    const buildInline1Data = async (
        targeting: Inline1Targeting,
        req: express.Request,
        getMParticleProfile: () => Promise<MParticleProfile | undefined>,
    ): Promise<Inline1DataResponse> => {
        const { enableInline1Tests } = channelSwitches.get();
        if (!enableInline1Tests) {
            return {};
        }

        if (pageIdIsExcluded(targeting)) {
            return {};
        }

        const testSelection = await selectInline1Test(
            targeting,
            tests.get(),
            getDeviceType(req),
            getMParticleProfile,
            contributionsOnlyCountriesConfig.get().contributionsOnlyCountries,
            getQueryParams(req.query).preview,
        );

        if (!testSelection) {
            return { data: undefined };
        }

        const newsletterData = newsletters.get();
        const { test, variant } = testSelection;
        const inline1Variant = getInline1Variant(variant, newsletterData);
        if (!inline1Variant) {
            return { data: undefined };
        }

        const testTracking: TestTracking = {
            abTestName: test.name,
            abTestVariant: variant.name,
            campaignCode: `${test.name}_${variant.name}`,
            componentType: 'ACQUISITIONS_INLINE',
            uuid: variant.uuid,
        };
        const inline1Props: Inline1Props = {
            variant: inline1Variant,
            tracking: testTracking as Tracking,
            countryCode: targeting.countryCode,
        };

        const finalBidPrice = getInline1BidPrice(
            inline1Variant.bidScore,
            targeting.countryCode,
            getDeviceType(req),
        );

        return {
            data: {
                module: {
                    name: inline1Variant.name,
                    props: inline1Props,
                },
                meta: testTracking,
                bid: finalBidPrice.toFixed(2),
            },
        };
    };

    router.post(
        '/inline1',
        async (
            req: express.Request<Record<string, never>, unknown, { targeting: Inline1Targeting }>,
            res: express.Response,
            next: express.NextFunction,
        ) => {
            try {
                const { targeting } = req.body;
                const authHeader = req.headers.authorization;
                const { fetchProfile, forLogging: mParticleLogging } = mParticle.getProfileFetcher(
                    channelSwitches.get(),
                    okta,
                    authHeader,
                    targeting.isSignedIn ? undefined : targeting.browserId,
                );
                const response = await buildInline1Data(targeting, req, fetchProfile);

                // for response logging
                res.locals.inline1Response = response.data && {
                    bid: response.data.bid,
                    abTestName: response.data.meta.abTestName,
                    abTestVariant: response.data.meta.abTestVariant,
                };
                const { mParticleProfileStatus, mParticleProfileSource } = mParticleLogging();
                res.locals.hasAuthorization = !!authHeader;
                res.locals.gotMParticleProfile = mParticleProfileStatus === 'found';
                res.locals.mParticleProfileStatus = mParticleProfileStatus;
                res.locals.mParticleProfileSource = mParticleProfileSource;

                res.send(response);
            } catch (error) {
                next(error);
            }
        },
    );

    return router;
};
