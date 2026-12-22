import { bannerTestFromToolSchema } from '../../../shared/types/abTests/banner';
import { readerRevenueRegionFromCountryCode } from './bannerSelection';

const bannerTestConfig = {
    channel: 'Banner1',
    name: 'test-banner',
    status: 'Draft',
    priority: 0,
    userCohort: 'Everyone',
    contextTargeting: { tagIds: [], sectionIds: [], excludedTagIds: [], excludedSectionIds: [] },
    variants: [],
};

describe('bannerTestFromToolSchema mParticle exclusion audience', () => {
    it('accepts a numeric exclusion audience ID', () => {
        const parsed = bannerTestFromToolSchema.parse({
            ...bannerTestConfig,
            mParticleExcludeAudience: 123,
        });

        expect(parsed.mParticleExcludeAudience).toBe(123);
    });

    it('accepts an absent exclusion audience ID', () => {
        const parsed = bannerTestFromToolSchema.parse(bannerTestConfig);

        expect(parsed).not.toHaveProperty('mParticleExcludeAudience');
    });

    it('accepts a null exclusion audience ID', () => {
        const parsed = bannerTestFromToolSchema.parse({
            ...bannerTestConfig,
            mParticleExcludeAudience: null,
        });

        expect(parsed.mParticleExcludeAudience).toBeNull();
    });
});

describe('newsletter banner configuration', () => {
    it('preserves RRCP newsletter settings', () => {
        const newsletterBannerData = {
            identityName: 'daily',
            image: {
                desktop: 'https://example.com/desktop.jpg',
                mobile: 'https://example.com/mobile.jpg',
                tablet: 'https://example.com/tablet.jpg',
            },
            altText: 'Image description',
        };
        expect(
            bannerTestFromToolSchema.parse({
                ...bannerTestConfig,
                newsletterBannerData,
            }),
        ).toMatchObject({ newsletterBannerData });
    });
});

describe('readerRevenueRegionFromCountryCode', () => {
    it('should return a region', () => {
        const unitedKingdom = readerRevenueRegionFromCountryCode('GB');
        expect(unitedKingdom).toBe('UnitedKingdom');

        const germany = readerRevenueRegionFromCountryCode('DE');
        expect(germany).toBe('EuropeanUnion');

        const australia = readerRevenueRegionFromCountryCode('AU');
        expect(australia).toBe('Australia');

        const fiji = readerRevenueRegionFromCountryCode('FJ');
        expect(fiji).toBe('RestOfWorld');

        const usa = readerRevenueRegionFromCountryCode('US');
        expect(usa).toBe('UnitedStates');
    });
});
