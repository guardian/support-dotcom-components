import type { BannerTargeting, BannerTest } from '../../../shared/types';
import { SecondaryCtaType } from '../../../shared/types';
import type { ChannelSwitches } from '../../channelSwitches';
import { Auxia, isInAuxiaBannerRollout } from '../../lib/auxia';
import type { NewsletterData } from '../../lib/newsletters';
import type { BanditData } from '../../selection/banditData';
import { defaultDeploySchedule } from './bannerDeploySchedule';
import { BannerDeployTimesProvider } from './bannerDeployTimes';
import type { ReaderRevenueRegion } from './bannerDeployTimes';
import { canShowBannerAgain, selectBannerTest } from './bannerSelection';

jest.mock('../../utils/cloudwatch', () => ({
    putMetric: jest.fn(),
}));

jest.mock('../../utils/logging', () => ({
    logError: jest.fn(),
    logInfo: jest.fn(),
    logWarn: jest.fn(),
}));

const buildCheckAuxiaSuppressionMock = (isSuppressed = false) =>
    jest.fn().mockResolvedValue(isSuppressed);

const getBannerDeployTimesReloader = (
    date: string,
    variantDaysOfWeek?: number[],
    lastManualRedeployTimestamp?: number,
    manualRedeploysByRegion?: Partial<
        Record<ReaderRevenueRegion, { timestamp: number; email: string }>
    >,
) =>
    new BannerDeployTimesProvider({
        contributions: {
            get: () => ({
                UnitedKingdom: new Date(date),
                UnitedStates: new Date(date),
                Australia: new Date(date),
                RestOfWorld: new Date(date),
                EuropeanUnion: new Date(date),
            }),
        },
        subscriptions: {
            get: () => ({
                UnitedKingdom: new Date(date),
                UnitedStates: new Date(date),
                Australia: new Date(date),
                RestOfWorld: new Date(date),
                EuropeanUnion: new Date(date),
            }),
        },
        ...(variantDaysOfWeek === undefined &&
        lastManualRedeployTimestamp === undefined &&
        manualRedeploysByRegion === undefined
            ? {}
            : {
                  variantSchedule: {
                      get: () => ({
                          daysOfWeek: variantDaysOfWeek ?? [0, 1, 2, 3, 4, 5, 6],
                          ...(lastManualRedeployTimestamp === undefined
                              ? {}
                              : { lastManualRedeployTimestamp }),
                          ...(manualRedeploysByRegion === undefined
                              ? {}
                              : { manualRedeploysByRegion }),
                      }),
                  },
              }),
    });

const userDeviceType = 'Desktop' as const;
const banditData: BanditData[] = [];

describe('selectBannerTest', () => {
    const firstDate = 'Mon Jun 06 2020 19:20:10 GMT+0100';
    const secondDate = 'Mon Jul 06 2020 19:20:10 GMT+0100';

    const enableHardcodedBannerTests = true;
    const enableScheduledDeploys = true;

    const getMParticleProfile = () => Promise.resolve(undefined);
    const checkAuxiaSuppression = buildCheckAuxiaSuppressionMock();

    describe('Contributions banner rules', () => {
        const now = new Date('2020-03-31T12:30:00');

        const bannerDeployTimes = getBannerDeployTimesReloader(secondDate);

        const targeting: BannerTargeting = {
            shouldHideReaderRevenue: false,
            isPaidContent: false,
            showSupportMessaging: true,
            mvtId: 3,
            countryCode: 'AU',
            engagementBannerLastClosedAt: firstDate,
            hasOptedOutOfArticleCount: false,
            contentType: 'Article',
            isSignedIn: false,
            hasConsented: true,
        };

        const test: BannerTest = {
            channel: 'Banner1',
            name: 'test',
            priority: 1,
            status: 'Live',
            bannerChannel: 'contributions',
            isHardcoded: false,
            userCohort: 'Everyone',
            variants: [
                {
                    name: 'variant',
                    template: {
                        designName: 'TEST_DESIGN',
                    },
                    bannerContent: {
                        messageText: 'body',
                        highlightedText: 'highlighted text',
                        cta: {
                            text: 'cta',
                            baseUrl: 'https://support.theguardian.com',
                        },
                    },
                    componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                },
            ],
            articlesViewedSettings: {
                minViews: 5,
                periodInWeeks: 52,
            },
            locations: [],
            regionTargeting: {
                targetedCountryGroups: [],
                targetedCountryCodes: [],
            },
            contextTargeting: {
                tagIds: [],
                sectionIds: [],
                excludedTagIds: [],
                excludedSectionIds: [],
            },
        };

        it('returns test if enough article views', async () => {
            const result = await selectBannerTest({
                targeting: Object.assign(targeting, {
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                }),
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('test');
        });

        it('does not select a banner for a member of its excluded mParticle audience', async () => {
            const result = await selectBannerTest({
                targeting: {
                    ...targeting,
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                },
                userDeviceType,
                tests: [{ ...test, mParticleAudience: 99999, mParticleExcludeAudience: 88888 }],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile: () =>
                    Promise.resolve({
                        user_attributes: {},
                        audience_memberships: [
                            { audience_id: 99999, audience_name: 'included audience' },
                            { audience_id: 88888, audience_name: 'excluded audience' },
                        ],
                    }),
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result).toBeNull();
        });

        it('selects a banner for a member of the inclusion audience outside the excluded audience', async () => {
            const result = await selectBannerTest({
                targeting: {
                    ...targeting,
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                },
                userDeviceType,
                tests: [{ ...test, mParticleAudience: 99999, mParticleExcludeAudience: 88888 }],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile: () =>
                    Promise.resolve({
                        user_attributes: {},
                        audience_memberships: [
                            { audience_id: 99999, audience_name: 'included audience' },
                        ],
                    }),
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result?.test.name).toBe('test');
        });

        it('does not select a banner for a profile outside its inclusion audience', async () => {
            const result = await selectBannerTest({
                targeting: {
                    ...targeting,
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                },
                userDeviceType,
                tests: [{ ...test, mParticleAudience: 99999, mParticleExcludeAudience: 88888 }],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile: () =>
                    Promise.resolve({
                        user_attributes: {},
                        audience_memberships: [
                            { audience_id: 77777, audience_name: 'other audience' },
                        ],
                    }),
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result).toBeNull();
        });

        it('skips a newsletter test when newsletter data is unresolved', async () => {
            const result = await selectBannerTest({
                targeting: {
                    ...targeting,
                    countryCode: 'US',
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                },
                userDeviceType,
                tests: [
                    {
                        ...test,
                        name: 'newsletter-test',
                        newsletterBannerData: {
                            identityName: 'daily',
                            image: {
                                desktop: 'https://example.com/desktop.jpg',
                                mobile: 'https://example.com/mobile.jpg',
                            },
                        },
                    },
                    test,
                ],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
                newsletters: new Map(),
            });

            expect(result?.test.name).toBe('test');
        });

        it('selects a configured newsletter without requiring a name prefix, including preview', async () => {
            const configured = {
                ...test,
                newsletterBannerData: {
                    identityName: 'daily',
                    image: {
                        desktop: 'https://example.com/desktop.jpg',
                        mobile: 'https://example.com/mobile.jpg',
                    },
                },
            };
            const options = {
                targeting: { ...targeting, weeklyArticleHistory: [{ week: 18330, count: 6 }] },
                userDeviceType,
                tests: [configured],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                checkAuxiaSuppression,
                newsletters: new Map([['daily', { identityName: 'daily' } as NewsletterData]]),
            };
            expect((await selectBannerTest(options))?.moduleName).toBe('NewsletterBanner');
            expect(
                (
                    await selectBannerTest({
                        ...options,
                        previewTestVariant: { testName: 'test', variantName: 'variant' },
                    })
                )?.moduleName,
            ).toBe('NewsletterBanner');
            expect(await selectBannerTest({ ...options, newsletters: new Map() })).toBeNull();
        });

        it('returns test if regionTargeting (country code) matches country code from payload (targeting)', async () => {
            const testWithRegionTargeting: BannerTest = {
                ...test,
                regionTargeting: {
                    targetedCountryGroups: ['UnitedStates'],
                    targetedCountryCodes: ['AU'],
                },
            };

            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests: [testWithRegionTargeting],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('test');
        });

        it('returns test if regionTargeting (country group) matches country code from payload (targeting)', async () => {
            const testWithRegionTargeting: BannerTest = {
                ...test,
                regionTargeting: {
                    targetedCountryGroups: ['AUDCountries', 'GBPCountries'],
                    targetedCountryCodes: ['CA', 'DE'],
                },
            };

            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests: [testWithRegionTargeting],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('test');
        });

        it('returns null if regionTargeting does not match country code from payload (targeting)', async () => {
            const testWithRegionTargeting: BannerTest = {
                ...test,
                regionTargeting: {
                    targetedCountryGroups: ['NZDCountries'],
                    targetedCountryCodes: ['DE', 'FR'],
                },
            };

            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests: [testWithRegionTargeting],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBe(null);
        });

        it('returns null if hardcoded tests disabled', async () => {
            const result = await selectBannerTest({
                targeting: Object.assign(targeting, {
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                }),
                userDeviceType,
                tests: [{ ...test, isHardcoded: true }],
                bannerDeployTimes,
                enableHardcodedBannerTests: false,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBeUndefined();
        });

        it('returns null if not enough article views', async () => {
            const result = await selectBannerTest({
                targeting: Object.assign(targeting, {
                    weeklyArticleHistory: [{ week: 18330, count: 1 }],
                }),
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBe(null);
        });

        it('returns test if no articlesViewedSettings', async () => {
            const result = await selectBannerTest({
                targeting: Object.assign(targeting, {
                    weeklyArticleHistory: [{ week: 18330, count: 1 }],
                }),
                userDeviceType,
                tests: [
                    {
                        ...test,
                        articlesViewedSettings: undefined,
                    },
                ],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('test');
        });

        it('returns null if opted out', async () => {
            const result = await selectBannerTest({
                targeting: Object.assign(targeting, {
                    hasOptedOutOfArticleCount: true,
                }),
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBe(null);
        });

        it('returns null if page has Taylor Report tag', async () => {
            const targetingWithTaylorReportTag = {
                tagIds: ['news/series/cotton-capital'],
                ...targeting,
            };

            const result = await selectBannerTest({
                targeting: targetingWithTaylorReportTag,
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result).toBe(null);
        });
    });

    describe('Channel 2 banner rules', () => {
        const now = new Date('2020-03-31T12:30:00');

        const bannerDeployTimes = getBannerDeployTimesReloader(secondDate);
        const checkAuxiaSuppression = buildCheckAuxiaSuppressionMock();

        const targeting: BannerTargeting = {
            shouldHideReaderRevenue: false,
            isPaidContent: false,
            showSupportMessaging: true,
            mvtId: 3,
            countryCode: 'GB',
            engagementBannerLastClosedAt: firstDate,
            hasOptedOutOfArticleCount: false,
            contentType: 'Article',
            isSignedIn: false,
            hasConsented: true,
        };

        const test: BannerTest = {
            channel: 'Banner1',
            name: 'test',
            priority: 1,
            status: 'Live',
            bannerChannel: 'subscriptions',
            isHardcoded: false,
            userCohort: 'Everyone',
            variants: [
                {
                    name: 'variant',
                    template: {
                        designName: 'TEST_DESIGN',
                    },
                    bannerContent: {
                        messageText: 'body',
                        cta: {
                            text: 'cta',
                            baseUrl: 'https://support.theguardian.com',
                        },
                    },
                    componentType: 'ACQUISITIONS_SUBSCRIPTIONS_BANNER',
                },
            ],
            articlesViewedSettings: {
                minViews: 5,
                periodInWeeks: 52,
            },
            locations: [],
            regionTargeting: {
                targetedCountryGroups: [],
                targetedCountryCodes: [],
            },
            contextTargeting: {
                tagIds: [],
                sectionIds: [],
                excludedTagIds: [],
                excludedSectionIds: [],
            },
        };

        it('returns test if enough article views', async () => {
            const result = await selectBannerTest({
                targeting: Object.assign(targeting, {
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                }),
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('test');
        });

        it('returns null if not enough article views', async () => {
            const result = await selectBannerTest({
                targeting: Object.assign(targeting, {
                    weeklyArticleHistory: [{ week: 18330, count: 1 }],
                }),
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBe(null);
        });

        it('returns test if no articlesViewedSettings', async () => {
            const result = await selectBannerTest({
                targeting: Object.assign(targeting, {
                    weeklyArticleHistory: [{ week: 18330, count: 1 }],
                }),
                userDeviceType,
                tests: [
                    {
                        ...test,
                        articlesViewedSettings: undefined,
                    },
                ],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('test');
        });
    });

    describe('Sign in prompt banner rules', () => {
        const now = new Date('2020-03-31T12:30:00');

        const bannerDeployTimes = getBannerDeployTimesReloader(secondDate);
        const checkAuxiaSuppression = buildCheckAuxiaSuppressionMock();

        const baseTargeting: BannerTargeting = {
            shouldHideReaderRevenue: false,
            isPaidContent: false,
            showSupportMessaging: true,
            mvtId: 1,
            countryCode: 'AU',
            hasOptedOutOfArticleCount: false,
            contentType: 'Article',
            isSignedIn: false,
            hasConsented: true,
        };

        const baseTest: Omit<BannerTest, 'name'> = {
            channel: 'Banner1',
            bannerChannel: 'signIn',
            priority: 1,
            isHardcoded: true,
            userCohort: 'Everyone',
            status: 'Live',
            variants: [
                {
                    name: 'control',
                    template: {
                        designName: 'TEST_DESIGN',
                    },
                    componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                },
            ],
            locations: [],
            regionTargeting: {
                targetedCountryGroups: [],
                targetedCountryCodes: [],
            },
            contextTargeting: {
                tagIds: [],
                sectionIds: [],
                excludedTagIds: [],
                excludedSectionIds: [],
            },
        };

        const tests: BannerTest[] = [
            {
                ...baseTest,
                name: 'banner-new-contribution',
                purchaseInfo: { product: ['Contribution'], userType: ['new', 'guest'] },
            },
            {
                ...baseTest,
                name: 'banner-existing-subscriber',
                purchaseInfo: { product: ['SupporterPlus'], userType: ['current'] },
            },
        ];

        const runSelection = (targeting: BannerTargeting) => {
            return selectBannerTest({
                targeting: Object.assign(targeting, {
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                }),
                userDeviceType,
                tests,
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
        };

        it('It should return a test matching a contribution from a new user', async () => {
            const result = await runSelection({
                ...baseTargeting,
                purchaseInfo: { product: 'Contribution', userType: 'new' },
            });

            expect(result?.test.name).toEqual('banner-new-contribution');
        });

        it('It should return a test matching a subscription from an existing user', async () => {
            const result = await runSelection({
                ...baseTargeting,
                purchaseInfo: { product: 'SupporterPlus', userType: 'current' },
            });

            expect(result?.test.name).toEqual('banner-existing-subscriber');
        });

        it('It should ignore purchase information if user is signed in', async () => {
            const result = await runSelection({
                ...baseTargeting,
                purchaseInfo: { product: 'Contribution', userType: 'new' },
                isSignedIn: true,
            });

            expect(result).toBeNull();
        });

        it('It should ignore purchase information if sign in banner has previously been closed', async () => {
            const result = await runSelection({
                ...baseTargeting,
                purchaseInfo: { product: 'Contribution', userType: 'new' },
                signInBannerLastClosedAt: new Date().toISOString(),
            });

            expect(result).toBeNull();
        });
    });

    describe('Abandoned basket banner rules', () => {
        const now = new Date('2020-03-31T12:30:00');

        const bannerDeployTimes = getBannerDeployTimesReloader(secondDate);
        const checkAuxiaSuppression = buildCheckAuxiaSuppressionMock();

        const targeting: BannerTargeting = {
            shouldHideReaderRevenue: false,
            isPaidContent: false,
            showSupportMessaging: true,
            mvtId: 3,
            countryCode: 'AU',
            engagementBannerLastClosedAt: firstDate,
            hasOptedOutOfArticleCount: false,
            contentType: 'Article',
            isSignedIn: false,
            hasConsented: true,
        };

        const test: BannerTest = {
            channel: 'Banner1',
            name: 'abandonedBasket',
            priority: 1,
            status: 'Live',
            bannerChannel: 'abandonedBasket',
            isHardcoded: false,
            userCohort: 'Everyone',
            variants: [
                {
                    name: 'variant',
                    template: {
                        designName: 'TEST_DESIGN',
                    },
                    bannerContent: {
                        messageText: 'body',
                        highlightedText: 'highlighted text',
                        cta: {
                            text: 'cta',
                            baseUrl: 'https://support.theguardian.com',
                        },
                    },
                    componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                },
            ],
            locations: [],
            regionTargeting: {
                targetedCountryGroups: [],
                targetedCountryCodes: [],
            },
            contextTargeting: {
                tagIds: [],
                sectionIds: [],
                excludedTagIds: [],
                excludedSectionIds: [],
            },
        };

        it('returns abandoned basket banner when abandoned basket property present and not recently closed', async () => {
            const result = await selectBannerTest({
                targeting: {
                    ...targeting,
                    abandonedBasket: {
                        amount: 5,
                        billingPeriod: 'ANNUAL',
                        region: 'au',
                        product: 'Contribution',
                    },
                },
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('abandonedBasket');
        });

        it('returns null when abandoned basket property present and recently closed', async () => {
            const result = await selectBannerTest({
                targeting: {
                    ...targeting,
                    abandonedBasket: {
                        amount: 5,
                        billingPeriod: 'ANNUAL',
                        region: 'au',
                        product: 'Contribution',
                    },
                    abandonedBasketBannerLastClosedAt: now.toISOString(),
                },
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBe(null);
        });

        it('returns null when abandoned basket property not present', async () => {
            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBe(null);
        });
    });

    describe('frontsOnly targeting', () => {
        const now = new Date('2020-03-31T12:30:00');
        const bannerDeployTimes = getBannerDeployTimesReloader(secondDate);
        const checkAuxiaSuppression = buildCheckAuxiaSuppressionMock();

        const targeting: BannerTargeting = {
            shouldHideReaderRevenue: false,
            isPaidContent: false,
            showSupportMessaging: true,
            mvtId: 3,
            countryCode: 'GB',
            hasOptedOutOfArticleCount: false,
            contentType: 'Network Front',
            isSignedIn: false,
            hasConsented: true,
        };

        const test: BannerTest = {
            channel: 'Banner1',
            name: 'test',
            priority: 1,
            status: 'Live',
            bannerChannel: 'contributions',
            isHardcoded: false,
            userCohort: 'Everyone',
            frontsOnly: true,
            variants: [
                {
                    name: 'variant',
                    template: {
                        designName: 'TEST_DESIGN',
                    },
                    bannerContent: {
                        messageText: 'body',
                        highlightedText: 'highlighted text',
                        cta: {
                            text: 'cta',
                            baseUrl: 'https://support.theguardian.com',
                        },
                    },
                    componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                },
            ],
            locations: [],
            regionTargeting: {
                targetedCountryGroups: [],
                targetedCountryCodes: [],
            },
            contextTargeting: {
                tagIds: [],
                sectionIds: [],
                excludedTagIds: [],
                excludedSectionIds: [],
            },
        };

        it('returns test when frontsOnly is true and contentType is Network Front', async () => {
            const result = await selectBannerTest({
                targeting: { ...targeting, contentType: 'Network Front' },
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('test');
        });

        it('returns null when frontsOnly is true and contentType is Article', async () => {
            const result = await selectBannerTest({
                targeting: { ...targeting, contentType: 'Article' },
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBe(null);
        });

        it('returns test when frontsOnly is undefined and contentType is Article', async () => {
            const testWithoutFrontsOnly = { ...test, frontsOnly: undefined };
            const result = await selectBannerTest({
                targeting: { ...targeting, contentType: 'Article' },
                userDeviceType,
                tests: [testWithoutFrontsOnly],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('test');
        });
    });

    describe('canShowBannerAgain', () => {
        const buildTargeting = (engagementBannerLastClosedAt: string): BannerTargeting => ({
            shouldHideReaderRevenue: false,
            isPaidContent: false,
            showSupportMessaging: true,
            mvtId: 3,
            countryCode: 'AU',
            engagementBannerLastClosedAt,
            hasOptedOutOfArticleCount: false,
            contentType: 'Article',
            isSignedIn: false,
            hasConsented: true,
        });

        const test: BannerTest = {
            channel: 'Banner1',
            name: 'test',
            priority: 1,
            status: 'Live',
            bannerChannel: 'contributions',
            isHardcoded: false,
            userCohort: 'Everyone',
            variants: [],
            locations: [],
            regionTargeting: {
                targetedCountryGroups: [],
                targetedCountryCodes: [],
            },
            contextTargeting: {
                tagIds: [],
                sectionIds: [],
                excludedTagIds: [],
                excludedSectionIds: [],
            },
        };
        const testWithSchedule = {
            ...test,
            deploySchedule: {
                daysBetween: 1,
            },
        };

        const now = new Date('2024-01-04T00:00:00');

        it('returns true if test has a deploySchedule of 1 day and lastClosedAt is more than 1 day ago', () => {
            const lastClosedAt = '2024-01-02T00:00:00';
            const manualDeployTimes = getBannerDeployTimesReloader('2024-01-01T00:00:00'); // manual deploy before lastClosedAt
            expect(
                canShowBannerAgain(
                    buildTargeting(lastClosedAt),
                    testWithSchedule,
                    manualDeployTimes,
                    now,
                ),
            ).toBe(true);
        });

        it('returns false if test has a deploySchedule of 1 day and lastClosedAt is less than 1 day ago', () => {
            const lastClosedAt = '2024-01-03T12:00:00';
            const manualDeployTimes = getBannerDeployTimesReloader('2024-01-01T00:00:00'); // manual deploy before lastClosedAt
            expect(
                canShowBannerAgain(buildTargeting(lastClosedAt), test, manualDeployTimes, now),
            ).toBe(false);
        });

        it('returns true if test has no deploySchedule but manual deploy is since lastClosedAt', () => {
            const lastClosedAt = '2024-01-02T00:00:00';
            const manualDeployTimes = getBannerDeployTimesReloader('2024-01-03T00:00:00'); // manual deploy after lastClosedAt
            expect(
                canShowBannerAgain(buildTargeting(lastClosedAt), test, manualDeployTimes, now),
            ).toBe(true);
        });

        it('returns false if test has no deploySchedule and manual deploy is before lastClosedAt', () => {
            const lastClosedAt = '2024-01-02T00:00:00';
            const manualDeployTimes = getBannerDeployTimesReloader('2024-01-01T00:00:00'); // manual deploy before lastClosedAt
            expect(
                canShowBannerAgain(buildTargeting(lastClosedAt), test, manualDeployTimes, now),
            ).toBe(false);
        });

        it('uses the configured 9am weekdays for readers in the Auxia rollout', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-03T10:00:00'),
                auxiaRolloutMvtId: 0,
            };
            const manualDeployTimes = getBannerDeployTimesReloader(
                '2024-01-01T00:00:00',
                [1, 3, 5],
            );

            expect(
                canShowBannerAgain(
                    variantTargeting,
                    test,
                    manualDeployTimes,
                    now,
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(false);
            expect(
                canShowBannerAgain(
                    variantTargeting,
                    test,
                    manualDeployTimes,
                    new Date('2024-01-05T10:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(true);
        });

        it('keeps a dismissal until the next daily 9am reset', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-04T10:00:00'),
                auxiaRolloutMvtId: 12,
            };
            const manualDeployTimes = getBannerDeployTimesReloader(
                '2024-01-01T00:00:00',
                [0, 1, 2, 3, 4, 5, 6],
            );

            expect(
                canShowBannerAgain(
                    variantTargeting,
                    test,
                    manualDeployTimes,
                    new Date('2024-01-04T11:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(false);
            expect(
                canShowBannerAgain(
                    variantTargeting,
                    test,
                    manualDeployTimes,
                    new Date('2024-01-05T10:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(true);
        });

        it('does not automatically reset readers in the Auxia rollout with no selected weekdays', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-02T10:00:00'),
                auxiaRolloutMvtId: 12,
            };
            const manualDeployTimes = getBannerDeployTimesReloader('2024-01-01T00:00:00', []);

            expect(
                canShowBannerAgain(
                    variantTargeting,
                    test,
                    manualDeployTimes,
                    now,
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(false);
        });

        it('respects the existing switch that disables scheduled resets', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-02T10:00:00'),
                auxiaRolloutMvtId: 12,
            };
            const manualDeployTimes = getBannerDeployTimesReloader(
                '2024-01-01T00:00:00',
                [0, 1, 2, 3, 4, 5, 6],
            );

            expect(
                canShowBannerAgain(variantTargeting, test, manualDeployTimes, now, undefined, true),
            ).toBe(false);
        });

        it('allows a newer Variant-specific manual redeploy to reset an in-rollout dismissal', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-03T10:00:00'),
                auxiaRolloutMvtId: 12,
            };
            const variantRedeploy = getBannerDeployTimesReloader(
                '2024-01-01T00:00:00',
                [],
                new Date('2024-01-04T09:30:00').getTime(),
            );

            expect(
                canShowBannerAgain(
                    variantTargeting,
                    test,
                    variantRedeploy,
                    new Date('2024-01-04T10:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(true);
        });

        it('allows a newer regional Variant redeploy to reset an in-rollout dismissal', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-03T10:00:00'),
                auxiaRolloutMvtId: 12,
            };
            const variantRedeploy = getBannerDeployTimesReloader(
                '2024-01-01T00:00:00',
                [],
                undefined,
                {
                    Australia: {
                        timestamp: new Date('2024-01-04T09:30:00').getTime(),
                        email: 'operator@example.com',
                    },
                },
            );

            expect(
                canShowBannerAgain(
                    variantTargeting,
                    test,
                    variantRedeploy,
                    new Date('2024-01-04T10:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(true);
        });

        it('does not apply a regional Variant redeploy to other regions', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-03T10:00:00'),
                countryCode: 'GB',
                auxiaRolloutMvtId: 12,
            };
            const variantRedeploy = getBannerDeployTimesReloader(
                '2024-01-01T00:00:00',
                [],
                undefined,
                {
                    Australia: {
                        timestamp: new Date('2024-01-04T09:30:00').getTime(),
                        email: 'operator@example.com',
                    },
                },
            );

            expect(
                canShowBannerAgain(
                    variantTargeting,
                    test,
                    variantRedeploy,
                    new Date('2024-01-04T10:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(false);
        });

        it('does not use the shared channel 1 redeploy for an in-rollout dismissal', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-03T10:00:00'),
                auxiaRolloutMvtId: 12,
            };
            const channelOneRedeploy = getBannerDeployTimesReloader('2024-01-04T09:30:00', []);

            expect(
                canShowBannerAgain(
                    variantTargeting,
                    test,
                    channelOneRedeploy,
                    new Date('2024-01-04T10:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(false);
        });

        it('does not use a Variant-specific redeploy for a reader outside the rollout', () => {
            const targeting = {
                ...buildTargeting('2024-01-03T10:00:00'),
                auxiaRolloutMvtId: 12,
            };
            const variantRedeploy = getBannerDeployTimesReloader(
                '2024-01-01T00:00:00',
                [],
                new Date('2024-01-03T10:30:00').getTime(),
            );

            expect(
                canShowBannerAgain(
                    targeting,
                    test,
                    variantRedeploy,
                    new Date('2024-01-03T11:00:00'),
                    defaultDeploySchedule,
                ),
            ).toBe(false);
        });

        it('uses the Variant schedule instead of the per-test interval for readers in the Auxia rollout', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-03T12:00:00'),
                auxiaRolloutMvtId: 12,
            };
            const manualDeployTimes = getBannerDeployTimesReloader('2024-01-01T00:00:00');

            expect(
                canShowBannerAgain(
                    variantTargeting,
                    testWithSchedule,
                    manualDeployTimes,
                    new Date('2024-01-04T10:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(true);
        });

        it('preserves the Banner 2 schedule for readers in the Auxia rollout', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-04T08:30:00'),
                engagementBannerLastClosedAt: undefined,
                subscriptionBannerLastClosedAt: '2024-01-04T08:30:00',
                auxiaRolloutMvtId: 12,
            };
            const bannerTwoTest = { ...test, bannerChannel: 'subscriptions' as const };
            const manualDeployTimes = getBannerDeployTimesReloader('2024-01-01T00:00:00', [4]);

            expect(
                canShowBannerAgain(
                    variantTargeting,
                    bannerTwoTest,
                    manualDeployTimes,
                    new Date('2024-01-04T10:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(false);
            expect(
                canShowBannerAgain(
                    variantTargeting,
                    bannerTwoTest,
                    manualDeployTimes,
                    new Date('2024-01-09T10:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(true);
        });

        it('preserves per-test intervals for marked Banner 2 requests', () => {
            const variantTargeting = {
                ...buildTargeting('2024-01-03T08:00:00'),
                engagementBannerLastClosedAt: undefined,
                subscriptionBannerLastClosedAt: '2024-01-03T08:00:00',
                auxiaRolloutMvtId: 12,
            };
            const bannerTwoTest = {
                ...testWithSchedule,
                bannerChannel: 'subscriptions' as const,
            };
            const manualDeployTimes = getBannerDeployTimesReloader('2024-01-01T00:00:00', [2]);

            expect(
                canShowBannerAgain(
                    variantTargeting,
                    bannerTwoTest,
                    manualDeployTimes,
                    new Date('2024-01-04T10:00:00'),
                    defaultDeploySchedule,
                    true,
                ),
            ).toBe(true);
        });

        it('preserves the existing Banner 1 and Banner 2 channel schedules for unmarked requests', () => {
            const bannerOneTargeting = buildTargeting('2024-01-04T08:00:00');
            const bannerTwoTargeting = {
                ...buildTargeting('2024-01-02T08:00:00'),
                subscriptionBannerLastClosedAt: '2024-01-02T08:00:00',
                engagementBannerLastClosedAt: undefined,
                hasConsented: false,
            };
            const bannerTwoTest = { ...test, bannerChannel: 'subscriptions' as const };
            const manualDeployTimes = getBannerDeployTimesReloader('2024-01-01T00:00:00');

            expect(
                canShowBannerAgain(
                    bannerOneTargeting,
                    test,
                    manualDeployTimes,
                    new Date('2024-01-04T10:00:00'),
                    defaultDeploySchedule,
                ),
            ).toBe(true);
            expect(
                canShowBannerAgain(
                    bannerTwoTargeting,
                    bannerTwoTest,
                    manualDeployTimes,
                    new Date('2024-01-02T10:00:00'),
                    defaultDeploySchedule,
                ),
            ).toBe(true);
        });

        it.each([undefined, 12])(
            'preserves per-test intervals outside the rollout: %s',
            (mvtId) => {
                const targeting = {
                    ...buildTargeting('2024-01-03T12:00:00'),
                    auxiaRolloutMvtId: mvtId,
                };
                const manualDeployTimes = getBannerDeployTimesReloader('2024-01-01T00:00:00');

                expect(
                    canShowBannerAgain(
                        targeting,
                        testWithSchedule,
                        manualDeployTimes,
                        new Date('2024-01-04T10:00:00'),
                        defaultDeploySchedule,
                    ),
                ).toBe(false);
            },
        );
    });

    describe('holdback group targeting', () => {
        const now = new Date('2020-03-31T12:30:00');
        const bannerDeployTimes = getBannerDeployTimesReloader(secondDate);
        const checkAuxiaSuppression = buildCheckAuxiaSuppressionMock();

        const baseTargeting: BannerTargeting = {
            shouldHideReaderRevenue: false,
            isPaidContent: false,
            showSupportMessaging: true,
            mvtId: 3,
            countryCode: 'GB',
            engagementBannerLastClosedAt: firstDate,
            hasOptedOutOfArticleCount: false,
            contentType: 'Article',
            isSignedIn: false,
            hasConsented: true,
        };

        const baseTest: Omit<BannerTest, 'name'> = {
            channel: 'Banner1',
            bannerChannel: 'contributions',
            priority: 1,
            isHardcoded: true,
            userCohort: 'Everyone',
            status: 'Live',
            variants: [
                {
                    name: 'control',
                    template: {
                        designName: 'TEST_DESIGN',
                    },
                    componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                },
            ],
            locations: [],
            regionTargeting: {
                targetedCountryGroups: [],
                targetedCountryCodes: [],
            },
            contextTargeting: {
                tagIds: [],
                sectionIds: [],
                excludedTagIds: [],
                excludedSectionIds: [],
            },
        };

        it('returns null if user is not in holdback group and test is a HOLDBACK test', async () => {
            const holdbackTest: BannerTest = {
                ...baseTest,
                name: 'contribution-HOLDBACK-v1',
            };

            const result = await selectBannerTest({
                targeting: {
                    ...baseTargeting,
                    inHoldbackGroup: false,
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                },
                userDeviceType,
                tests: [holdbackTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result).toBeNull();
        });

        it('returns test if user is in holdback group and test is a HOLDBACK test', async () => {
            const holdbackTest: BannerTest = {
                ...baseTest,
                name: 'contribution-HOLDBACK-v1',
            };

            const result = await selectBannerTest({
                targeting: {
                    ...baseTargeting,
                    inHoldbackGroup: true,
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                },
                userDeviceType,
                tests: [holdbackTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result?.test.name).toBe('contribution-HOLDBACK-v1');
        });

        it('returns null if user is in holdback group and test is NOT a HOLDBACK test', async () => {
            const normalTest: BannerTest = {
                ...baseTest,
                name: 'normal-contribution-test',
            };

            const result = await selectBannerTest({
                targeting: {
                    ...baseTargeting,
                    inHoldbackGroup: true,
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                },
                userDeviceType,
                tests: [normalTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result).toBeNull();
        });

        it('returns test if user is not in holdback group and test is NOT a HOLDBACK test', async () => {
            const normalTest: BannerTest = {
                ...baseTest,
                name: 'normal-contribution-test',
            };

            const result = await selectBannerTest({
                targeting: {
                    ...baseTargeting,
                    inHoldbackGroup: false,
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                },
                userDeviceType,
                tests: [normalTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result?.test.name).toBe('normal-contribution-test');
        });

        it('returns test if user has undefined inHoldbackGroup and test is NOT a HOLDBACK test', async () => {
            const normalTest: BannerTest = {
                ...baseTest,
                name: 'normal-contribution-test',
            };

            const result = await selectBannerTest({
                targeting: {
                    ...baseTargeting,
                    inHoldbackGroup: undefined,
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                },
                userDeviceType,
                tests: [normalTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result?.test.name).toBe('normal-contribution-test');
        });

        it('returns null if user has undefined inHoldbackGroup and test is a HOLDBACK test', async () => {
            const holdbackTest: BannerTest = {
                ...baseTest,
                name: 'contribution-HOLDBACK-v1',
            };

            const result = await selectBannerTest({
                targeting: {
                    ...baseTargeting,
                    inHoldbackGroup: undefined,
                    weeklyArticleHistory: [{ week: 18330, count: 6 }],
                },
                userDeviceType,
                tests: [holdbackTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result).toBeNull();
        });
    });

    describe('Auxia banner suppression', () => {
        afterEach(() => {
            jest.restoreAllMocks();
        });

        const now = new Date('2020-03-31T12:30:00');
        const bannerDeployTimes = getBannerDeployTimesReloader('Mon Jul 06 2020 19:20:10 GMT+0100');

        const baseTargeting: BannerTargeting = {
            shouldHideReaderRevenue: false,
            isPaidContent: false,
            showSupportMessaging: true,
            mvtId: 3,
            countryCode: 'GB',
            hasOptedOutOfArticleCount: false,
            contentType: 'Article',
            isSignedIn: false,
            hasConsented: true,
            weeklyArticleHistory: [{ week: 18330, count: 6 }],
        };

        const test: BannerTest = {
            channel: 'Banner1',
            name: 'test',
            priority: 1,
            status: 'Live',
            bannerChannel: 'contributions',
            isHardcoded: false,
            userCohort: 'Everyone',
            variants: [
                {
                    name: 'variant',
                    template: { designName: 'TEST_DESIGN' },
                    bannerContent: {
                        messageText: 'body',
                        cta: {
                            text: 'cta',
                            baseUrl: 'https://support.theguardian.com',
                        },
                    },
                    componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                },
            ],
            locations: [],
            regionTargeting: {
                targetedCountryGroups: [],
                targetedCountryCodes: [],
            },
            contextTargeting: {
                tagIds: [],
                sectionIds: [],
                excludedTagIds: [],
                excludedSectionIds: [],
            },
        };

        const rolloutScheduleCases: Array<{
            description: string;
            percentage: number;
            targeting?: Partial<BannerTargeting>;
            enabled?: boolean;
            variantDays?: number[];
            now?: string;
            expectBanner: boolean;
            expectAuxiaCall: boolean;
        }> = [
            {
                description: 'uses the variant reset inside the 10% rollout',
                percentage: 10,
                expectBanner: true,
                expectAuxiaCall: true,
            },
            {
                description: 'keeps a dismissal outside the 10% rollout until the default reset',
                percentage: 10,
                targeting: { auxiaRolloutMvtId: 110 },
                expectBanner: false,
                expectAuxiaCall: false,
            },
            {
                description:
                    'uses the default reset outside the rollout even with no variant resets',
                percentage: 10,
                targeting: { auxiaRolloutMvtId: 110 },
                variantDays: [],
                now: '2024-01-07T10:00:00',
                expectBanner: true,
                expectAuxiaCall: false,
            },
            {
                description: 'does not consult Auxia when the variant schedule blocks the banner',
                percentage: 10,
                variantDays: [],
                expectBanner: false,
                expectAuxiaCall: false,
            },
            {
                description: 'uses the default schedule at 0%',
                percentage: 0,
                expectBanner: false,
                expectAuxiaCall: false,
            },
            {
                description: 'uses the default schedule when Auxia banners are disabled',
                percentage: 100,
                enabled: false,
                expectBanner: false,
                expectAuxiaCall: false,
            },
            {
                description: 'uses the default schedule without consent',
                percentage: 100,
                targeting: { hasConsented: false },
                expectBanner: false,
                expectAuxiaCall: false,
            },
            {
                description: 'uses the default schedule without a browser ID',
                percentage: 100,
                targeting: { browserId: undefined },
                expectBanner: false,
                expectAuxiaCall: false,
            },
            {
                description: 'uses the default schedule outside the 50% rollout',
                percentage: 50,
                targeting: { auxiaRolloutMvtId: 150 },
                expectBanner: false,
                expectAuxiaCall: false,
            },
            {
                description: 'uses the default schedule without an MVT ID in a partial rollout',
                percentage: 10,
                targeting: { auxiaRolloutMvtId: undefined },
                expectBanner: false,
                expectAuxiaCall: false,
            },
            {
                description:
                    'uses the default schedule with an invalid MVT ID in a partial rollout',
                percentage: 10,
                targeting: { auxiaRolloutMvtId: 1_000_000 },
                expectBanner: false,
                expectAuxiaCall: false,
            },
            {
                description: 'uses the variant schedule at 100% even without a rollout MVT ID',
                percentage: 100,
                targeting: { auxiaRolloutMvtId: undefined },
                expectBanner: true,
                expectAuxiaCall: true,
            },
        ];

        it.each(rolloutScheduleCases)('$description', async (scenario) => {
            const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ responseId: 'response-id', userTreatments: [] }),
            } as Response);
            const targeting: BannerTargeting = {
                ...baseTargeting,
                browserId: 'browser-id',
                auxiaRolloutMvtId: 109,
                engagementBannerLastClosedAt: '2024-01-04T10:00:00',
                ...scenario.targeting,
            };
            const switches = {
                enableAuxiaForBanners: scenario.enabled ?? true,
                auxiaBannerRolloutPercentage: scenario.percentage,
            } as ChannelSwitches;
            const auxia = new Auxia({
                apiKey: 'test-api-key',
                projectId: 'test-project-id',
                interactionTokenSecret: 'a'.repeat(64),
            });
            const { checkAuxiaSuppression } = auxia.getBannerSuppressedChecker(
                switches,
                targeting.auxiaRolloutMvtId,
            );

            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests: [test],
                bannerDeployTimes: getBannerDeployTimesReloader(
                    '2024-01-01T00:00:00',
                    scenario.variantDays ?? [0, 1, 2, 3, 4, 5, 6],
                ),
                enableHardcodedBannerTests: true,
                enableScheduledDeploys: true,
                banditData,
                getMParticleProfile,
                now: new Date(scenario.now ?? '2024-01-05T10:00:00'),
                checkAuxiaSuppression,
                inAuxiaRollout: isInAuxiaBannerRollout(switches, targeting),
            });

            expect(result?.test.name ?? null).toBe(scenario.expectBanner ? 'test' : null);
            expect(fetchMock).toHaveBeenCalledTimes(scenario.expectAuxiaCall ? 1 : 0);
        });

        it('returns null when auxia suppresses the banner and browserId is present', async () => {
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, browserId: 'browser-id-123' },
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests: true,
                enableScheduledDeploys: true,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression: buildCheckAuxiaSuppressionMock(true),
            });

            expect(result).toBeNull();
        });

        it('returns test when auxia does not suppress the banner and browserId is present', async () => {
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, browserId: 'browser-id-123' },
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests: true,
                enableScheduledDeploys: true,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression: buildCheckAuxiaSuppressionMock(false),
            });

            expect(result?.test.name).toBe('test');
        });

        it('does not call auxia when browserId is not present', async () => {
            const checkAuxiaSuppression = jest.fn().mockResolvedValue(true);

            const result = await selectBannerTest({
                targeting: { ...baseTargeting, browserId: undefined },
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests: true,
                enableScheduledDeploys: true,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(checkAuxiaSuppression).not.toHaveBeenCalled();
            expect(result?.test.name).toBe('test');
        });

        it('calls auxia with the correct attributes', async () => {
            const checkAuxiaSuppression = jest.fn().mockResolvedValue(false);
            const targeting: BannerTargeting = {
                ...baseTargeting,
                browserId: 'browser-id-abc',
                showSupportMessaging: false, // isSupporter = true
                hasConsented: true,
                countryCode: 'US',
                articleCountToday: 3,
                pageId: 'article/page-id',
            };

            await selectBannerTest({
                targeting,
                userDeviceType,
                tests: [test],
                bannerDeployTimes,
                enableHardcodedBannerTests: true,
                enableScheduledDeploys: true,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(checkAuxiaSuppression).toHaveBeenCalledWith('browser-id-abc', {
                isSupporter: true,
                hasConsented: true,
                countryCode: 'US',
                dailyArticleCount: 3,
                articleIdentifier: 'article/page-id',
            });
        });
    });

    describe('2-step banner hardcoded exclusion', () => {
        const now = new Date('2020-03-31T12:30:00');
        const bannerDeployTimes = getBannerDeployTimesReloader(secondDate);

        const twoStepTest: BannerTest = {
            channel: 'Banner1',
            name: '2-step-test',
            priority: 1,
            status: 'Live',
            bannerChannel: 'contributions',
            isHardcoded: false,
            userCohort: 'Everyone',
            variants: [
                {
                    name: 'variant',
                    template: {
                        designName: 'TEST_DESIGN',
                    },
                    bannerContent: {
                        messageText: 'body',
                        highlightedText: 'highlighted text',
                        cta: {
                            text: 'cta',
                            baseUrl: 'https://support.theguardian.com',
                        },
                    },
                    componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                    isCollapsible: true,
                },
            ],
            articlesViewedSettings: {
                minViews: 5,
                periodInWeeks: 52,
            },
            locations: [],
            regionTargeting: {
                targetedCountryGroups: [],
                targetedCountryCodes: [],
            },
            contextTargeting: {
                tagIds: [],
                sectionIds: [],
                excludedTagIds: [],
                excludedSectionIds: [],
            },
        };

        const baseTargeting: BannerTargeting = {
            shouldHideReaderRevenue: false,
            isPaidContent: false,
            showSupportMessaging: true,
            mvtId: 3,
            countryCode: 'US',
            engagementBannerLastClosedAt: firstDate,
            hasOptedOutOfArticleCount: false,
            isSignedIn: false,
            hasConsented: true,
            weeklyArticleHistory: [{ week: 18330, count: 6 }],
        };

        const mobileCta = {
            text: 'Mobile CTA',
            baseUrl: 'https://support.theguardian.com/mobile',
        };
        const secondaryCta = {
            type: SecondaryCtaType.Custom,
            cta: {
                text: 'Secondary CTA',
                baseUrl: 'https://support.theguardian.com/secondary',
            },
        };

        const selectForStepMode = (
            bannerStepMode: 'OneStep' | 'TwoStep' | 'TwoStepIfAllowed',
            contentType: BannerTargeting['contentType'] = 'Article',
        ) =>
            selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'US', contentType },
                userDeviceType: 'iOS',
                tests: [
                    {
                        ...twoStepTest,
                        variants: twoStepTest.variants.map((variant) => ({
                            ...variant,
                            bannerStepMode,
                            bannerContent: {
                                ...variant.bannerContent,
                                secondaryCta,
                            },
                            mobileBannerContent: { cta: mobileCta },
                        })),
                    },
                ],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

        it('uses an explicit one-step mode even when legacy isCollapsible is true', async () => {
            const result = await selectForStepMode('OneStep');

            expect(result?.variant.isCollapsible).toBe(false);
        });

        it.each(['Article', 'LiveBlog', 'Interactive', 'Gallery'] as const)(
            'skips an explicit two-step mode for %s when two-step is not allowed',
            async (contentType) => {
                const result = await selectForStepMode('TwoStep', contentType);

                expect(result).toBeNull();
            },
        );

        it.each(['Article', 'LiveBlog', 'Interactive', 'Gallery'] as const)(
            'converts an adaptive two-step banner to one-step for %s when two-step is not allowed',
            async (contentType) => {
                const result = await selectForStepMode('TwoStepIfAllowed', contentType);

                expect(result?.variant.isCollapsible).toBe(false);
                expect(result?.variant.bannerContent?.cta).toEqual(
                    twoStepTest.variants[0].bannerContent?.cta,
                );
                expect(result?.variant.bannerContent?.secondaryCta).toEqual(secondaryCta);
                expect(result?.variant.mobileBannerContent?.cta).toEqual(mobileCta);
            },
        );

        it('uses two-step for an adaptive banner when two-step is allowed', async () => {
            const adaptiveTest: BannerTest = {
                ...twoStepTest,
                variants: twoStepTest.variants.map((variant) => ({
                    ...variant,
                    bannerStepMode: 'TwoStepIfAllowed',
                })),
            };
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'GB', contentType: 'Article' },
                userDeviceType: 'iOS',
                tests: [adaptiveTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });

            expect(result?.variant.isCollapsible).toBe(true);
        });

        it('skips 2-step test for US mobile on articles', async () => {
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'US', contentType: 'Article' },
                userDeviceType: 'iOS',
                tests: [twoStepTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBeNull();
        });

        it('skips 2-step test for US Android on articles', async () => {
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'US', contentType: 'Article' },
                userDeviceType: 'Android',
                tests: [twoStepTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBeNull();
        });

        it('skips 2-step test for AU mobile on articles', async () => {
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'AU', contentType: 'Article' },
                userDeviceType: 'iOS',
                tests: [twoStepTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBeNull();
        });

        it('skips 2-step test for ROW mobile on articles', async () => {
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'BR', contentType: 'Article' },
                userDeviceType: 'iOS',
                tests: [twoStepTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBeNull();
        });

        it('does not skip 2-step test for non-GB desktop on articles', async () => {
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'US', contentType: 'Article' },
                userDeviceType: 'Desktop',
                tests: [twoStepTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('2-step-test');
        });

        it('does not skip 2-step test for GB mobile on articles', async () => {
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'GB', contentType: 'Article' },
                userDeviceType: 'iOS',
                tests: [twoStepTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('2-step-test');
        });

        it.each(['Network Front', 'Section', 'Tag'])(
            'does not skip 2-step test for non-GB mobile on %s',
            async (contentType) => {
                const result = await selectBannerTest({
                    targeting: { ...baseTargeting, countryCode: 'US', contentType },
                    userDeviceType: 'iOS',
                    tests: [twoStepTest],
                    bannerDeployTimes,
                    enableHardcodedBannerTests,
                    enableScheduledDeploys,
                    banditData,
                    getMParticleProfile,
                    now,
                    forcedTestVariant: undefined,
                    checkAuxiaSuppression,
                });
                expect(result?.test.name).toBe('2-step-test');
            },
        );

        it('does not skip non-2-step tests for non-GB mobile on articles', async () => {
            const nonTwoStepTest: BannerTest = {
                ...twoStepTest,
                name: 'regular-test',
                variants: [
                    {
                        name: 'CONTROL',
                        template: { designName: 'TEST_DESIGN' },
                        bannerContent: {
                            messageText: 'body',
                            highlightedText: 'highlighted text',
                            cta: {
                                text: 'cta',
                                baseUrl: 'https://support.theguardian.com',
                            },
                        },
                        componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                    },
                ],
            };
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'US', contentType: 'Article' },
                userDeviceType: 'iOS',
                tests: [nonTwoStepTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('regular-test');
        });

        it('skips test when any variant has isCollapsible = true', async () => {
            const testWithCollapsibleVariant: BannerTest = {
                ...twoStepTest,
                variants: [
                    {
                        name: 'CONTROL',
                        template: { designName: 'TEST_DESIGN' },
                        bannerContent: {
                            messageText: 'body',
                            highlightedText: 'highlighted text',
                            cta: {
                                text: 'cta',
                                baseUrl: 'https://support.theguardian.com',
                            },
                        },
                        componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                        isCollapsible: true,
                    },
                ],
            };
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'US', contentType: 'Article' },
                userDeviceType: 'iOS',
                tests: [testWithCollapsibleVariant],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result).toBeNull();
        });

        it('falls back to next test when 2-step test is skipped', async () => {
            const fallbackTest: BannerTest = {
                ...twoStepTest,
                name: 'fallback-test',
                priority: 2,
                variants: [
                    {
                        name: 'CONTROL',
                        template: { designName: 'TEST_DESIGN' },
                        bannerContent: {
                            messageText: 'body',
                            highlightedText: 'highlighted text',
                            cta: {
                                text: 'cta',
                                baseUrl: 'https://support.theguardian.com',
                            },
                        },
                        componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                    },
                ],
            };
            const result = await selectBannerTest({
                targeting: { ...baseTargeting, countryCode: 'US', contentType: 'Article' },
                userDeviceType: 'iOS',
                tests: [twoStepTest, fallbackTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('fallback-test');
        });
    });

    describe('forcedTestVariant and previewTestVariant', () => {
        const now = new Date('2020-03-31T12:30:00');
        const bannerDeployTimes = getBannerDeployTimesReloader(secondDate);
        const checkAuxiaSuppression = buildCheckAuxiaSuppressionMock();

        const liveTest: BannerTest = {
            channel: 'Banner1',
            name: 'live-test',
            priority: 1,
            status: 'Live',
            bannerChannel: 'contributions',
            isHardcoded: false,
            userCohort: 'Everyone',
            variants: [
                {
                    name: 'variant',
                    template: { designName: 'TEST_DESIGN' },
                    bannerContent: {
                        messageText: 'body',
                        highlightedText: 'highlighted text',
                        cta: { text: 'cta', baseUrl: 'https://support.theguardian.com' },
                    },
                    componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
                },
            ],
            contextTargeting: {
                tagIds: [],
                sectionIds: [],
                excludedSectionIds: [],
                excludedTagIds: [],
            },
        };

        const draftTest: BannerTest = {
            ...liveTest,
            name: 'draft-test',
            status: 'Draft',
        };

        const archivedTest: BannerTest = {
            ...liveTest,
            name: 'archived-test',
            status: 'Archived',
        };

        const tests = [liveTest, draftTest, archivedTest];

        const targeting: BannerTargeting = {
            shouldHideReaderRevenue: false,
            isPaidContent: false,
            showSupportMessaging: true,
            mvtId: 3,
            countryCode: 'AU',
            engagementBannerLastClosedAt: firstDate,
            hasOptedOutOfArticleCount: false,
            contentType: 'Article',
            isSignedIn: false,
            hasConsented: true,
        };

        it('forcedTestVariant finds a Live test', async () => {
            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests,
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: { testName: 'live-test', variantName: 'variant' },
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('live-test');
        });

        it('forcedTestVariant does not find a Draft test', async () => {
            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests,
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: { testName: 'draft-test', variantName: 'variant' },
                checkAuxiaSuppression,
            });
            expect(result).toBeNull();
        });

        it('previewTestVariant finds a Live test', async () => {
            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests,
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                previewTestVariant: { testName: 'live-test', variantName: 'variant' },
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('live-test');
        });

        it('previewTestVariant bypasses the two-step eligibility check', async () => {
            const adaptiveTest: BannerTest = {
                ...liveTest,
                variants: liveTest.variants.map((variant) => ({
                    ...variant,
                    bannerStepMode: 'TwoStepIfAllowed',
                })),
            };
            const result = await selectBannerTest({
                targeting,
                userDeviceType: 'iOS',
                tests: [adaptiveTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                previewTestVariant: { testName: 'live-test', variantName: 'variant' },
                checkAuxiaSuppression,
            });

            expect(result?.variant.isCollapsible).toBe(true);
        });

        it('previewTestVariant finds a Draft test (bypasses status filter)', async () => {
            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests,
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                previewTestVariant: { testName: 'draft-test', variantName: 'variant' },
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('draft-test');
        });

        it('previewTestVariant finds an Archived test (bypasses status filter)', async () => {
            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests,
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                previewTestVariant: { testName: 'archived-test', variantName: 'variant' },
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('archived-test');
        });

        it('forcedTestVariant takes priority over previewTestVariant', async () => {
            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests,
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: { testName: 'live-test', variantName: 'variant' },
                previewTestVariant: { testName: 'draft-test', variantName: 'variant' },
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('live-test');
        });

        it('falls through to normal selection when neither forced nor preview present', async () => {
            const result = await selectBannerTest({
                targeting,
                userDeviceType,
                tests: [liveTest],
                bannerDeployTimes,
                enableHardcodedBannerTests,
                enableScheduledDeploys,
                banditData,
                getMParticleProfile,
                now,
                forcedTestVariant: undefined,
                previewTestVariant: undefined,
                checkAuxiaSuppression,
            });
            expect(result?.test.name).toBe('live-test');
        });
    });
});

describe('contributionsOnlyCountriesTargeting', () => {
    const now = new Date('2020-03-31T12:30:00');
    const bannerDeployTimes = getBannerDeployTimesReloader('Mon Jul 06 2020 19:20:10 GMT+0100');
    const contributionsOnlyCountries = ['VN', 'TH'];
    const checkAuxiaSuppression = buildCheckAuxiaSuppressionMock();
    const getMParticleProfile = () => Promise.resolve(undefined);

    const baseTargeting: BannerTargeting = {
        shouldHideReaderRevenue: false,
        isPaidContent: false,
        showSupportMessaging: true,
        mvtId: 3,
        countryCode: 'GB',
        engagementBannerLastClosedAt: 'Mon Jun 06 2020 19:20:10 GMT+0100',
        hasOptedOutOfArticleCount: false,
        contentType: 'Article',
        isSignedIn: false,
        hasConsented: true,
        weeklyArticleHistory: [{ week: 18330, count: 6 }],
    };

    const buildTest = (
        contributionsOnlyCountriesTargeting?: 'Include' | 'Exclude',
    ): BannerTest => ({
        channel: 'Banner1',
        name: 'test',
        priority: 1,
        status: 'Live',
        bannerChannel: 'contributions',
        isHardcoded: false,
        userCohort: 'Everyone',
        variants: [
            {
                name: 'variant',
                template: { designName: 'TEST_DESIGN' },
                bannerContent: {
                    messageText: 'body',
                    highlightedText: 'highlighted text',
                    cta: { text: 'cta', baseUrl: 'https://support.theguardian.com' },
                },
                componentType: 'ACQUISITIONS_ENGAGEMENT_BANNER',
            },
        ],
        articlesViewedSettings: { minViews: 5, periodInWeeks: 52 },
        locations: [],
        regionTargeting: {
            targetedCountryGroups: [],
            targetedCountryCodes: [],
            contributionsOnlyCountriesTargeting,
        },
        contextTargeting: {
            tagIds: [],
            sectionIds: [],
            excludedTagIds: [],
            excludedSectionIds: [],
        },
    });

    it('excludes a contributions-only country when mode is Exclude', async () => {
        const result = await selectBannerTest({
            targeting: { ...baseTargeting, countryCode: 'VN' },
            userDeviceType,
            tests: [buildTest('Exclude')],
            bannerDeployTimes,
            enableHardcodedBannerTests: true,
            enableScheduledDeploys: true,
            banditData,
            getMParticleProfile,
            now,
            checkAuxiaSuppression,
            contributionsOnlyCountries,
        });
        expect(result).toBe(null);
    });

    it('shows a non-contributions-only country when mode is Exclude', async () => {
        const result = await selectBannerTest({
            targeting: { ...baseTargeting, countryCode: 'GB' },
            userDeviceType,
            tests: [buildTest('Exclude')],
            bannerDeployTimes,
            enableHardcodedBannerTests: true,
            enableScheduledDeploys: true,
            banditData,
            getMParticleProfile,
            now,
            checkAuxiaSuppression,
            contributionsOnlyCountries,
        });
        expect(result?.test.name).toBe('test');
    });

    it('only shows in contributions-only countries when mode is Include', async () => {
        const test = buildTest('Include');

        const inContributionsCountry = await selectBannerTest({
            targeting: { ...baseTargeting, countryCode: 'VN' },
            userDeviceType,
            tests: [test],
            bannerDeployTimes,
            enableHardcodedBannerTests: true,
            enableScheduledDeploys: true,
            banditData,
            getMParticleProfile,
            now,
            checkAuxiaSuppression,
            contributionsOnlyCountries,
        });
        expect(inContributionsCountry?.test.name).toBe('test');

        const inOtherCountry = await selectBannerTest({
            targeting: { ...baseTargeting, countryCode: 'GB' },
            userDeviceType,
            tests: [test],
            bannerDeployTimes,
            enableHardcodedBannerTests: true,
            enableScheduledDeploys: true,
            banditData,
            getMParticleProfile,
            now,
            checkAuxiaSuppression,
            contributionsOnlyCountries,
        });
        expect(inOtherCountry).toBe(null);
    });

    it('defaults to Exclude when no mode is set (suppresses in contributions-only countries)', async () => {
        const result = await selectBannerTest({
            targeting: { ...baseTargeting, countryCode: 'VN' },
            userDeviceType,
            tests: [buildTest(undefined)],
            bannerDeployTimes,
            enableHardcodedBannerTests: true,
            enableScheduledDeploys: true,
            banditData,
            getMParticleProfile,
            now,
            checkAuxiaSuppression,
            contributionsOnlyCountries,
        });
        expect(result).toBe(null);
    });

    it('shows in non-contributions-only countries when no mode is set (default Exclude)', async () => {
        const result = await selectBannerTest({
            targeting: { ...baseTargeting, countryCode: 'GB' },
            userDeviceType,
            tests: [buildTest(undefined)],
            bannerDeployTimes,
            enableHardcodedBannerTests: true,
            enableScheduledDeploys: true,
            banditData,
            getMParticleProfile,
            now,
            checkAuxiaSuppression,
            contributionsOnlyCountries,
        });
        expect(result?.test.name).toBe('test');
    });
});
