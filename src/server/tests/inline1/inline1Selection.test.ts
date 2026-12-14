import type { Inline1Targeting, Inline1Test, Inline1Variant } from '../../../shared/types';
import { selectBestTest, selectInline1Test } from './inline1Selection';

const variantDefault: Inline1Variant = {
    name: 'control',
    uuid: 'fd5d98a0-a015-4df9-bc23-20bda68f35dd',
    bidScore: 0,
    message: {
        type: 'Inline1PuzzlesMessage',
    },
};

const testDefault: Inline1Test = {
    channel: 'Inline1',
    name: 'inline1-example',
    priority: 1,
    status: 'Live',
    userCohort: 'AllNonSupporters',
    contextTargeting: {
        tagIds: [],
        sectionIds: [],
        excludedTagIds: [],
        excludedSectionIds: [],
    },
    variants: [variantDefault],
    alwaysAsk: false,
    maxViews: {
        maxViewsCount: 4,
        maxViewsDays: 30,
        minDaysBetweenViews: 0,
    },
    useLocalViewLog: false,
};

const newsletterVariant: Inline1Variant = {
    name: 'newsletter',
    uuid: 'fd5d98a0-a015-4df9-bc23-20bda68f35dd',
    bidScore: 1,
    message: {
        type: 'Inline1NewsletterMessage',
        newsletterId: 'example-newsletter',
        frequency: 'Weekly',
        heading: 'Sign up for our newsletter',
        body: 'Get the latest news.',
    },
};

const targetingDefault: Inline1Targeting = {
    showSupportMessaging: true,
    mvtId: 2,
    countryCode: 'GB',
    isSignedIn: false,
    hasConsented: true,
    hasNewsletterSignup: false,
};

const userDeviceType = 'Desktop';

const getMParticleProfile = () => Promise.resolve(undefined);

describe('selectBestTest', () => {
    it('should select the matching test and variant', async () => {
        const got = await selectBestTest(
            targetingDefault,
            [testDefault],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toEqual({
            test: testDefault,
            variant: variantDefault,
        });
    });

    it('should select the first matching test', async () => {
        const tests = [
            { ...testDefault, name: 'draft-test', status: 'Draft' as const },
            { ...testDefault, name: 'first-live-test' },
            { ...testDefault, name: 'second-live-test' },
        ];

        const got = await selectBestTest(
            targetingDefault,
            tests,
            userDeviceType,
            getMParticleProfile,
        );

        expect(got?.test.name).toBe('first-live-test');
    });

    it('should return null when there are no tests', async () => {
        const got = await selectBestTest(targetingDefault, [], userDeviceType, getMParticleProfile);

        expect(got).toBeNull();
    });

    it('should return null when the test is not live', async () => {
        const test = { ...testDefault, status: 'Draft' as const };

        const got = await selectBestTest(
            targetingDefault,
            [test],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toBeNull();
    });

    it('should return null when the audience does not match', async () => {
        const test = { ...testDefault, userCohort: 'AllExistingSupporters' as const };

        const got = await selectBestTest(
            targetingDefault,
            [test],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toBeNull();
    });

    it('should return null when the country is not targeted', async () => {
        const test: Inline1Test = {
            ...testDefault,
            regionTargeting: {
                targetedCountryGroups: [],
                targetedCountryCodes: ['US'],
            },
        };

        const got = await selectBestTest(
            targetingDefault,
            [test],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toBeNull();
    });

    it('should return null when contributions-only targeting excludes the country', async () => {
        const test: Inline1Test = {
            ...testDefault,
            regionTargeting: {
                targetedCountryGroups: [],
                contributionsOnlyCountriesTargeting: 'Exclude',
            },
        };
        const targeting = { ...targetingDefault, countryCode: 'VN' };

        const got = await selectBestTest(targeting, [test], userDeviceType, getMParticleProfile, [
            'VN',
        ]);

        expect(got).toBeNull();
    });

    it('should select a test in a contributions-only country when targeting mode is Include', async () => {
        const test: Inline1Test = {
            ...testDefault,
            regionTargeting: {
                targetedCountryGroups: [],
                contributionsOnlyCountriesTargeting: 'Include',
            },
        };
        const targeting = { ...targetingDefault, countryCode: 'VN' };

        const got = await selectBestTest(targeting, [test], userDeviceType, getMParticleProfile, [
            'VN',
        ]);

        expect(got?.test).toBe(test);
    });

    it('should return null when article history does not meet the test settings', async () => {
        const test = {
            ...testDefault,
            articlesViewedSettings: {
                minViews: 1,
                periodInWeeks: 52,
            },
        };

        const got = await selectBestTest(
            targetingDefault,
            [test],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toBeNull();
    });

    it('returns test if enough article views', async () => {
        const now = new Date('2020-03-31T12:30:00');
        const test = {
            ...testDefault,
            articlesViewedSettings: {
                minViews: 5,
                periodInWeeks: 52,
            },
        };
        const targeting = Object.assign(targetingDefault, {
            weeklyArticleHistory: [{ week: 18330, count: 6 }],
        });

        const got = await selectBestTest(
            targeting,
            [test],
            userDeviceType,
            getMParticleProfile,
            [],
            now,
        );

        expect(got?.test).toBe(test);
    });

    it('should return null when the device type does not match', async () => {
        const test = { ...testDefault, deviceType: 'iOS' as const };

        const got = await selectBestTest(
            targetingDefault,
            [test],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toBeNull();
    });

    it('should return null when the signed-in status does not match', async () => {
        const test = { ...testDefault, signedInStatus: 'SignedIn' as const };

        const got = await selectBestTest(
            targetingDefault,
            [test],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toBeNull();
    });

    it('should exclude newsletter messages when the page has a newsletter signup', async () => {
        const targeting = { ...targetingDefault, hasNewsletterSignup: true };
        const test = { ...testDefault, variants: [newsletterVariant] };

        const got = await selectBestTest(targeting, [test], userDeviceType, getMParticleProfile);

        expect(got).toBeNull();
    });

    it('should select newsletter messages when the page has no newsletter signup', async () => {
        const test = { ...testDefault, variants: [newsletterVariant] };

        const got = await selectBestTest(
            targetingDefault,
            [test],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toEqual({ test, variant: newsletterVariant });
    });

    it('should select puzzles messages when the page has a newsletter signup', async () => {
        const targeting = { ...targetingDefault, hasNewsletterSignup: true };

        const got = await selectBestTest(
            targeting,
            [testDefault],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toEqual({ test: testDefault, variant: variantDefault });
    });

    it('should select support messages when the page has a newsletter signup', async () => {
        const targeting = { ...targetingDefault, hasNewsletterSignup: true };
        const variant: Inline1Variant = {
            name: 'support',
            uuid: 'fd5d98a0-a015-4df9-bc23-20bda68f35dd',
            bidScore: 1,
            message: {
                type: 'Inline1SupportMessage',
                heading: 'Support the Guardian',
                body: 'Support independent journalism.',
                primaryCta: { baseUrl: 'https://support.theguardian.com', text: 'Support us' },
                design: {
                    style: 'business-as-usual',
                    colourTheme: 'support-default',
                    colours: {
                        basic: {
                            background: {
                                r: 'F1',
                                g: 'F8',
                                b: 'FC',
                                kind: 'hex' as const,
                            },
                            bodyText: {
                                r: '00',
                                g: '00',
                                b: '00',
                                kind: 'hex' as const,
                            },
                            headerText: {
                                r: '05',
                                g: '29',
                                b: '62',
                                kind: 'hex' as const,
                            },
                            articleCountText: {
                                r: '00',
                                g: '00',
                                b: '00',
                                kind: 'hex' as const,
                            },
                            logo: {
                                r: '00',
                                g: '00',
                                b: '00',
                                kind: 'hex' as const,
                            },
                        },
                        primaryCta: {
                            default: {
                                text: {
                                    r: '05',
                                    g: '29',
                                    b: '62',
                                    kind: 'hex' as const,
                                },
                                background: {
                                    r: 'FF',
                                    g: 'E5',
                                    b: '00',
                                    kind: 'hex' as const,
                                },
                            },
                        },
                    },
                },
            },
        };
        const test = { ...testDefault, variants: [variant] };

        const got = await selectBestTest(targeting, [test], userDeviceType, getMParticleProfile);

        expect(got).toEqual({ test, variant });
    });

    it('should try the next test after excluding a newsletter message', async () => {
        const targeting = { ...targetingDefault, hasNewsletterSignup: true };
        const newsletterTest = { ...testDefault, variants: [newsletterVariant] };

        const got = await selectBestTest(
            targeting,
            [newsletterTest, testDefault],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toEqual({ test: testDefault, variant: variantDefault });
    });

    it('should return null when the page context does not match', async () => {
        const test: Inline1Test = {
            ...testDefault,
            contextTargeting: {
                tagIds: ['politics/politics'],
                sectionIds: [],
                excludedTagIds: [],
                excludedSectionIds: [],
            },
        };

        const got = await selectBestTest(
            targetingDefault,
            [test],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toBeNull();
    });

    it('should return null when the consent status does not match', async () => {
        const test = { ...testDefault, consentStatus: 'HasNotConsented' as const };

        const got = await selectBestTest(
            targetingDefault,
            [test],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toBeNull();
    });
});

describe('mParticle audience targeting', () => {
    const testWithoutAudience = { ...testDefault };
    const testWithAudience = {
        ...testDefault,
        mParticleAudience: 100,
        mParticleExcludeAudience: 500,
    };

    it('returns test if no audience targeting is set on test', async () => {
        const got = await selectBestTest(
            targetingDefault,
            [testWithoutAudience],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got?.test).toBe(testWithoutAudience);
    });

    it('returns null if test has audience targeting but user profile is missing', async () => {
        const got = await selectBestTest(
            targetingDefault,
            [testWithAudience],
            userDeviceType,
            getMParticleProfile,
        );

        expect(got).toBeNull();
    });

    it('returns null if the targeted audience and the user profile do not match', async () => {
        const nonMatchingProfile = () =>
            Promise.resolve({
                audience_memberships: [{ audience_id: 700, audience_name: 'nonmatching_audience' }],
            });

        const got = await selectBestTest(
            targetingDefault,
            [testWithAudience],
            userDeviceType,
            nonMatchingProfile,
        );

        expect(got).toBeNull();
    });

    it('returns test if the audience and the user profile match', async () => {
        const matchingProfile = () =>
            Promise.resolve({
                audience_memberships: [{ audience_id: 100, audience_name: 'matching_audience' }],
            });

        const got = await selectBestTest(
            targetingDefault,
            [testWithAudience],
            userDeviceType,
            matchingProfile,
        );

        expect(got?.test).toBe(testWithAudience);
    });

    it('returns null if the user is part of an excluded audience', async () => {
        const excludedAudienceProfile = () =>
            Promise.resolve({
                audience_memberships: [
                    { audience_id: 100, audience_name: 'matching_audience' },
                    { audience_id: 500, audience_name: 'excluded_audience' },
                ],
            });

        const got = await selectBestTest(
            targetingDefault,
            [testWithAudience],
            userDeviceType,
            excludedAudienceProfile,
        );

        expect(got).toBeNull();
    });
});

describe('selectInline1Test preview', () => {
    it('selects the requested variant from a non-live test without applying targeting', async () => {
        const draftTest: Inline1Test = {
            ...testDefault,
            name: 'draft-test',
            status: 'Draft',
            userCohort: 'AllExistingSupporters',
            variants: [variantDefault],
        };

        const got = await selectInline1Test(
            targetingDefault,
            [draftTest],
            userDeviceType,
            getMParticleProfile,
            [],
            { testName: 'DRAFT-TEST', variantName: 'CONTROL' },
        );

        expect(got).toEqual({ test: draftTest, variant: variantDefault });
    });

    it('returns null when the requested test or variant does not exist', async () => {
        const got = await selectInline1Test(
            targetingDefault,
            [testDefault],
            userDeviceType,
            getMParticleProfile,
            [],
            { testName: 'missing-test', variantName: 'missing-variant' },
        );

        expect(got).toBeNull();
    });
});

describe('withinMaxViews check', () => {
    const exampleViewLog = [
        {
            date: new Date('2026-11-12T16:45:00').valueOf(),
            testId: 'inline1-example',
        },
        {
            date: new Date('2026-11-10T16:45:00').valueOf(),
            testId: 'inline1-example',
        },
        {
            date: new Date('2026-11-10T16:45:00').valueOf(),
            testId: 'inline1-example',
        },
        {
            date: new Date('2026-11-09T16:45:00').valueOf(),
            testId: 'another-test',
        },
    ];
    const now = new Date('2026-11-13T10:10:00');
    const targeting = { ...targetingDefault, viewLog: exampleViewLog };

    it('should return null when the views are above the limit', async () => {
        const got = await selectBestTest(
            targeting,
            [testDefault],
            userDeviceType,
            getMParticleProfile,
            [],
            now,
        );

        expect(got).toBeNull();
    });

    it('should return the test if localViewLog is true and views are below the limit', async () => {
        const test = { ...testDefault, useLocalViewLog: true };

        const got = await selectBestTest(
            targeting,
            [test],
            userDeviceType,
            getMParticleProfile,
            [],
            now,
        );

        expect(got?.test).toBe(test);
    });

    it('should return the test if alwaysAsk is true', async () => {
        const test = { ...testDefault, alwaysAsk: true };

        const got = await selectBestTest(
            targeting,
            [test],
            userDeviceType,
            getMParticleProfile,
            [],
            now,
        );

        expect(got?.test).toBe(test);
    });

    it('should return the test if the views are below the limit', async () => {
        const test = {
            ...testDefault,
            maxViews: {
                maxViewsCount: 6,
                maxViewsDays: 30,
                minDaysBetweenViews: 0,
            },
        };

        const got = await selectBestTest(
            targeting,
            [test],
            userDeviceType,
            getMParticleProfile,
            [],
            now,
        );

        expect(got?.test).toBe(test);
    });
});
