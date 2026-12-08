import { factories } from '../factories';
import {
    audienceMatches,
    consentStatusMatches,
    filterTestsForSensitiveContent,
    matchesMParticleAudience,
    pageContextMatches,
    shouldNotRenderEpic,
    shouldThrottle,
} from './targeting';

describe('shouldNotRenderEpic', () => {
    it('returns true for blacklisted section', () => {
        const data = factories.targeting({ sectionId: 'careers' });
        const got = shouldNotRenderEpic(data);
        expect(got).toBe(true);
    });

    it('returns false for valid data', () => {
        const data = factories.targeting();
        const got = shouldNotRenderEpic(data);
        expect(got).toBe(false);
    });
});

describe('audienceMatches', () => {
    it('returns true for non-supporter if test is for AllNonSupporters', () => {
        const got = audienceMatches(true, 'AllNonSupporters');
        expect(got).toBe(true);
    });
    it('returns false for non-supporter if test is for AllExistingSupporters', () => {
        const got = audienceMatches(true, 'AllExistingSupporters');
        expect(got).toBe(false);
    });

    it('returns false for supporter if test is for AllNonSupporters', () => {
        const got = audienceMatches(false, 'AllNonSupporters');
        expect(got).toBe(false);
    });
    it('returns true for supporter if test is for AllExistingSupporters', () => {
        const got = audienceMatches(false, 'AllExistingSupporters');
        expect(got).toBe(true);
    });
});

describe('shouldThrottle', () => {
    it('returns true if epic was viewed just now', () => {
        const config = {
            maxViewsDays: 90,
            maxViewsCount: 4,
            minDaysBetweenViews: 2,
        };
        const viewLog = [{ date: new Date('2019-06-12T10:23:59').valueOf(), testId: 'A' }];
        const now = new Date('2019-06-12T10:24:00');
        const got = shouldThrottle(viewLog, config, undefined, now);
        expect(got).toBe(true);
    });

    it('returns true if epic was viewed yesterday', () => {
        const config = {
            maxViewsDays: 90,
            maxViewsCount: 4,
            minDaysBetweenViews: 2,
        };
        const viewLog = [{ date: new Date('2019-06-11T10:24:00').valueOf(), testId: 'A' }];
        const now = new Date('2019-06-12T10:24:00');
        const got = shouldThrottle(viewLog, config, undefined, now);
        expect(got).toBe(true);
    });

    it('returns true if epic was viewed nearly 2 days ago', () => {
        const config = {
            maxViewsDays: 90,
            maxViewsCount: 4,
            minDaysBetweenViews: 2,
        };
        const viewLog = [{ date: new Date('2019-06-10T10:24:01').valueOf(), testId: 'A' }];
        const now = new Date('2019-06-12T10:24:00');
        const got = shouldThrottle(viewLog, config, undefined, now);
        expect(got).toBe(true);
    });

    it('returns false if epic was viewed 2 days ago', () => {
        const config = {
            maxViewsDays: 90,
            maxViewsCount: 4,
            minDaysBetweenViews: 2,
        };
        const viewLog = [{ date: new Date('2019-06-10T10:24:00').valueOf(), testId: 'A' }];
        const now = new Date('2019-06-12T10:24:00');
        const got = shouldThrottle(viewLog, config, undefined, now);
        expect(got).toBe(false);
    });

    it('returns false if epic was viewed longer than 2 days ago', () => {
        const config = {
            maxViewsDays: 90,
            maxViewsCount: 4,
            minDaysBetweenViews: 2,
        };
        const viewLog = [{ date: new Date('2019-06-01T10:24:00').valueOf(), testId: 'A' }];
        const now = new Date('2019-06-12T10:24:00');
        const got = shouldThrottle(viewLog, config, undefined, now);
        expect(got).toBe(false);
    });

    it('returns true if epic was viewed just above the max number of times', () => {
        const config = {
            maxViewsDays: 90,
            maxViewsCount: 4,
            minDaysBetweenViews: 5,
        };
        const now = new Date('2019-07-09T10:24:00');
        const viewLog = [
            { date: new Date('2019-06-11T10:24:00').valueOf(), testId: 'A' },
            { date: new Date('2019-06-12T10:24:00').valueOf(), testId: 'B' },
            { date: new Date('2019-06-13T10:24:00').valueOf(), testId: 'A' },
            { date: new Date('2019-06-14T10:24:00').valueOf(), testId: 'A' },
            { date: new Date('2019-06-15T10:24:00').valueOf(), testId: 'A' },
            { date: new Date('2019-06-16T10:24:00').valueOf(), testId: 'A' },
        ];
        const got = shouldThrottle(viewLog, config, 'A', now);
        expect(got).toBe(true);
    });

    it('returns true if epic has reached the max number of views', () => {
        const config = {
            maxViewsDays: 90,
            maxViewsCount: 4,
            minDaysBetweenViews: 5,
        };
        const now = new Date('2019-07-09T10:24:00');
        const viewLog = [
            { date: new Date('2019-06-11T10:24:00').valueOf(), testId: 'A' },
            { date: new Date('2019-06-12T10:24:00').valueOf(), testId: 'B' },
            { date: new Date('2019-06-13T10:24:00').valueOf(), testId: 'A' },
            { date: new Date('2019-06-14T10:24:00').valueOf(), testId: 'A' },
            { date: new Date('2019-06-15T10:24:00').valueOf(), testId: 'A' },
        ];
        const got = shouldThrottle(viewLog, config, 'A', now);
        expect(got).toBe(true);
    });

    it('returns false if epic was viewed too many times even though test was not', () => {
        const config = {
            maxViewsDays: 90,
            maxViewsCount: 4,
            minDaysBetweenViews: 5,
        };
        const viewLog = [
            { date: new Date('2019-06-11T10:24:00').valueOf(), testId: 'A' },
            { date: new Date('2019-07-11T10:24:00').valueOf(), testId: 'B' },
            { date: new Date('2019-07-15T10:24:00').valueOf(), testId: 'A' },
            { date: new Date('2019-07-15T10:24:00').valueOf(), testId: 'B' },
            { date: new Date('2019-08-11T10:24:00').valueOf(), testId: 'A' },
        ];

        const now = new Date('2019-09-01T10:24:00');
        const got = shouldThrottle(viewLog, config, 'A', now);
        expect(got).toBe(false);
    });
});

describe('pageContextMatches', () => {
    const pageContext = {
        tagIds: ['politics/politics'],
        sectionId: 'politics',
    };
    const pageContextTargeting = {
        tagIds: [],
        sectionIds: [],
        excludedTagIds: [],
        excludedSectionIds: [],
    };

    it('returns true if no context targeting', () => {
        const result = pageContextMatches(pageContext, pageContextTargeting);
        expect(result).toBe(true);
    });

    // Required tags
    it('returns true if page has required tag', () => {
        const result = pageContextMatches(pageContext, {
            ...pageContextTargeting,
            tagIds: ['politics/politics'],
        });
        expect(result).toBe(true);
    });
    it('returns false if page does not have required tag', () => {
        const result = pageContextMatches(pageContext, {
            ...pageContextTargeting,
            tagIds: ['environment/environment'],
        });
        expect(result).toBe(false);
    });

    // Required sections
    it('returns true if page has required section', () => {
        const result = pageContextMatches(pageContext, {
            ...pageContextTargeting,
            sectionIds: ['politics'],
        });
        expect(result).toBe(true);
    });
    it('returns false if page does not have required section', () => {
        const result = pageContextMatches(pageContext, {
            ...pageContextTargeting,
            sectionIds: ['environment'],
        });
        expect(result).toBe(false);
    });

    // Required tags *and* sections
    it('returns true if page has required tag or required section', () => {
        const result = pageContextMatches(pageContext, {
            ...pageContextTargeting,
            tagIds: ['politics/politics'],
            sectionIds: ['environment'],
        });
        expect(result).toBe(true);
    });
    it('returns false if page does not have required tag or required section', () => {
        const result = pageContextMatches(pageContext, {
            ...pageContextTargeting,
            tagIds: ['environment/environment'],
            sectionIds: ['environment'],
        });
        expect(result).toBe(false);
    });

    // Excluded tags
    it('returns false if page has excluded tag', () => {
        const result = pageContextMatches(pageContext, {
            ...pageContextTargeting,
            excludedTagIds: ['politics/politics'],
        });
        expect(result).toBe(false);
    });
    it('returns true if page does not have excluded tag', () => {
        const result = pageContextMatches(pageContext, {
            ...pageContextTargeting,
            excludedTagIds: ['environment/environment'],
        });
        expect(result).toBe(true);
    });
    it('returns false if page has required tag but also excluded tag', () => {
        const result = pageContextMatches(
            { ...pageContext, tagIds: ['politics/politics', 'environment/environment'] },
            {
                ...pageContextTargeting,
                tagIds: ['politics/politics'],
                excludedTagIds: ['environment/environment'],
            },
        );
        expect(result).toBe(false);
    });

    // Excluded sections
    it('returns false if page has excluded section', () => {
        const result = pageContextMatches(pageContext, {
            ...pageContextTargeting,
            excludedSectionIds: ['politics'],
        });
        expect(result).toBe(false);
    });
    it('returns true if page does not have excluded section', () => {
        const result = pageContextMatches(pageContext, {
            ...pageContextTargeting,
            excludedSectionIds: ['environment'],
        });
        expect(result).toBe(true);
    });
});

describe('consentStatusMatches', () => {
    it('checks user consent when a test targets HasConsented', () => {
        expect(consentStatusMatches(true, 'HasConsented')).toBe(true);
        expect(consentStatusMatches(false, 'HasConsented')).toBe(false);
    });

    it('checks user consent when a test targets HasNotConsented', () => {
        expect(consentStatusMatches(true, 'HasNotConsented')).toBe(false);
        expect(consentStatusMatches(false, 'HasNotConsented')).toBe(true);
    });

    it('checks user consent when a test targets All', () => {
        expect(consentStatusMatches(true, 'All')).toBe(true);
        expect(consentStatusMatches(false, 'All')).toBe(true);
    });

    it('checks user consent when a test does not target by consent status', () => {
        expect(consentStatusMatches(true, undefined)).toBe(true);
        expect(consentStatusMatches(false, undefined)).toBe(true);
    });
});

describe('matchesMParticleAudience', () => {
    it('should return true if test does not have mParticleAudience', async () => {
        const getMParticleProfile = jest.fn(() => Promise.resolve(undefined));
        const result = await matchesMParticleAudience(getMParticleProfile, undefined);

        expect(result).toBe(true);
        expect(getMParticleProfile).not.toHaveBeenCalled();
    });

    it('should return true if test has mParticleAudience and user is in the target audience', async () => {
        const getMParticleProfile = () =>
            Promise.resolve({
                user_attributes: {},
                audience_memberships: [{ audience_id: 99999, audience_name: 'test audience' }],
            });
        const result = await matchesMParticleAudience(getMParticleProfile, 99999);
        expect(result).toBe(true);
    });

    it('should return false if test has mParticleAudience but user is not in the target audience', async () => {
        const getMParticleProfile = () =>
            Promise.resolve({
                user_attributes: {},
                audience_memberships: [{ audience_id: 12345, audience_name: 'different audience' }],
            });
        const result = await matchesMParticleAudience(getMParticleProfile, 99999);
        expect(result).toBe(false);
    });

    it('should return false if test has mParticleAudience but mParticleProfile is undefined', async () => {
        const getMParticleProfile = () => Promise.resolve(undefined);
        const result = await matchesMParticleAudience(getMParticleProfile, 99999);
        expect(result).toBe(false);
    });

    it('should return false if test has mParticleAudience but audience_memberships is empty', async () => {
        const getMParticleProfile = () =>
            Promise.resolve({
                user_attributes: {},
                audience_memberships: [],
            });
        const result = await matchesMParticleAudience(getMParticleProfile, 99999);
        expect(result).toBe(false);
    });

    it('should return false if the user is in the excluded audience', async () => {
        const getMParticleProfile = () =>
            Promise.resolve({
                user_attributes: {},
                audience_memberships: [{ audience_id: 99999, audience_name: 'excluded audience' }],
            });
        const result = await matchesMParticleAudience(getMParticleProfile, undefined, 99999);

        expect(result).toBe(false);
    });

    it('should return true if the user is not in the excluded audience', async () => {
        const getMParticleProfile = () =>
            Promise.resolve({
                user_attributes: {},
                audience_memberships: [{ audience_id: 12345, audience_name: 'other audience' }],
            });
        const result = await matchesMParticleAudience(getMParticleProfile, undefined, 99999);

        expect(result).toBe(true);
    });

    it('should return true if only the exclusion audience is configured and the profile is undefined', async () => {
        const getMParticleProfile = () => Promise.resolve(undefined);
        const result = await matchesMParticleAudience(getMParticleProfile, undefined, 99999);

        expect(result).toBe(true);
    });

    it('should require inclusion membership and exclusion non-membership when both audiences are configured', async () => {
        const getMParticleProfile = () =>
            Promise.resolve({
                user_attributes: {},
                audience_memberships: [
                    { audience_id: 99999, audience_name: 'included audience' },
                    { audience_id: 88888, audience_name: 'excluded audience' },
                ],
            });
        const result = await matchesMParticleAudience(getMParticleProfile, 99999, 88888);

        expect(result).toBe(false);
    });

    it('should allow a member of the inclusion audience who is not in the exclusion audience', async () => {
        const getMParticleProfile = () =>
            Promise.resolve({
                user_attributes: {},
                audience_memberships: [{ audience_id: 99999, audience_name: 'included audience' }],
            });
        const result = await matchesMParticleAudience(getMParticleProfile, 99999, 88888);

        expect(result).toBe(true);
    });

    it('should reject a profile outside the inclusion audience when both audiences are configured', async () => {
        const getMParticleProfile = () =>
            Promise.resolve({
                user_attributes: {},
                audience_memberships: [{ audience_id: 77777, audience_name: 'other audience' }],
            });
        const result = await matchesMParticleAudience(getMParticleProfile, 99999, 88888);

        expect(result).toBe(false);
    });

    it('should never match when inclusion and exclusion IDs are equal', async () => {
        const getMParticleProfile = () =>
            Promise.resolve({
                user_attributes: {},
                audience_memberships: [{ audience_id: 99999, audience_name: 'same audience' }],
            });
        const result = await matchesMParticleAudience(getMParticleProfile, 99999, 99999);

        expect(result).toBe(false);
    });
});

describe('filterTestsForSensitiveContent', () => {
    interface TestItem {
        name: string;
        id: number;
    }

    const tests: TestItem[] = [
        { name: 'FALLBACK_test', id: 1 },
        { name: 'regular_test', id: 2 },
        { name: 'another_FALLBACK', id: 3 },
        { name: 'normal_test', id: 4 },
    ];

    it('should return all tests when isSensitive is undefined', () => {
        const result = filterTestsForSensitiveContent(tests, undefined);
        expect(result).toEqual(tests);
    });

    it('should return all tests when isSensitive is false', () => {
        const result = filterTestsForSensitiveContent(tests, false);
        expect(result).toEqual(tests);
    });

    it('should return only FALLBACK tests when isSensitive is true', () => {
        const result = filterTestsForSensitiveContent(tests, true);
        expect(result).toEqual([
            { name: 'FALLBACK_test', id: 1 },
            { name: 'another_FALLBACK', id: 3 },
        ]);
    });

    it('should return empty array when no FALLBACK tests and isSensitive is true', () => {
        const noFallbackTests: TestItem[] = [
            { name: 'regular_test', id: 1 },
            { name: 'another_test', id: 2 },
        ];
        const result = filterTestsForSensitiveContent(noFallbackTests, true);
        expect(result).toEqual([]);
    });
});
