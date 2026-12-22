import type { NewsletterData, NewslettersByIdentityName } from './newsletters';
import { matchNewsletterTargeting } from './newsletterTargeting';

jest.mock('../utils/valueReloader', () => ({
    ValueReloader: jest.fn(),
}));

describe('matchNewsletterTargeting', () => {
    const newsletters: NewslettersByIdentityName = new Map([
        ['daily', { identityName: 'daily' } as NewsletterData],
    ]);

    it('matches non-newsletter tests', () => {
        expect(matchNewsletterTargeting({ name: 'banner-test' }, new Map())).toBe(true);
    });

    it('matches only when the configured newsletter is available', () => {
        const test = {
            name: 'newsletter-test',
            newsletterBannerData: {
                identityName: 'daily',
                image: {
                    desktop: 'https://example.com/desktop.jpg',
                    mobile: 'https://example.com/mobile.jpg',
                },
            },
        };
        expect(matchNewsletterTargeting(test, newsletters)).toBe(true);
        expect(matchNewsletterTargeting(test, new Map())).toBe(false);
        expect(
            matchNewsletterTargeting({ ...test, newsletterBannerData: undefined }, newsletters),
        ).toBe(true);
    });

    it('does not infer an identity from a legacy newsletter test name', () => {
        expect(matchNewsletterTargeting({ name: 'NEWSLETTER_LEGACY' }, newsletters)).toBe(false);
    });
});
