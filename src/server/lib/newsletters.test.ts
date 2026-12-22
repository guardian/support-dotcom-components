import { factories } from '../factories';
import { ValueReloader } from '../utils/valueReloader';
import type { NewsletterData, NewslettersByIdentityName } from './newsletters';
import {
    buildNewslettersReloader,
    fetchNewsletters,
    getConfiguredNewsletterBannerProps,
} from './newsletters';

jest.mock('../utils/valueReloader', () => ({
    ValueReloader: jest.fn(),
}));

describe('getConfiguredNewsletterBannerProps', () => {
    const test = {
        name: 'newsletter-test',
        newsletterBannerData: {
            identityName: 'daily',
            image: {
                desktop: 'https://example.com/desktop',
                mobile: 'https://example.com/mobile',
                tablet: 'https://example.com/tablet',
            },
            altText: 'A picture',
        },
    };
    const newsletters: NewslettersByIdentityName = new Map([
        [
            'daily',
            {
                identityName: 'daily',
                listId: 123,
                name: 'API name',
                frequency: 'Daily',
                signUpDescription: 'API description',
                illustrationCard: 'https://example.com/card',
                illustrationSquare: 'https://example.com/square',
            } as NewsletterData,
        ],
    ]);
    const baseDesign = factories.bannerDesign();
    const design = {
        ...baseDesign,
        visual: {
            kind: 'Newsletter' as const,
            actionColor: baseDesign.colours.basic.background,
        },
        colours: baseDesign.colours,
    };

    it('combines the configured design, image, copy and selected newsletter', () => {
        const result = getConfiguredNewsletterBannerProps(test, newsletters, design, {
            heading: 'Custom title',
            paragraphs: ['First', 'Second'],
        });
        expect(result?.design).toEqual({
            ...design,
            colours: {
                ...design.colours,
                newsletterBanner: { actionColor: baseDesign.colours.basic.background },
            },
            headerImage: {
                desktopUrl: 'https://example.com/desktop',
                mobileUrl: 'https://example.com/mobile',
                tabletUrl: 'https://example.com/tablet',
                altText: 'A picture',
            },
        });
        expect(result).toMatchObject({
            promotedNewsletter: {
                listId: 123,
                identityName: 'daily',
                name: 'Custom title',
                signUpDescription: 'First Second',
            },
        });
        expect(result?.promotedNewsletter).not.toHaveProperty('illustrationCard');
        expect(result?.promotedNewsletter).not.toHaveProperty('illustrationSquare');
    });

    it('falls back to the desktop image when optional settings are absent', () => {
        const result = getConfiguredNewsletterBannerProps(
            {
                ...test,
                newsletterBannerData: {
                    identityName: 'daily',
                    image: {
                        desktop: 'https://example.com/desktop',
                        mobile: 'https://example.com/mobile',
                    },
                },
            },
            newsletters,
            design,
        );
        expect(result?.design.headerImage).toEqual({
            desktopUrl: 'https://example.com/desktop',
            mobileUrl: 'https://example.com/mobile',
            tabletUrl: 'https://example.com/desktop',
            altText: '',
        });
        expect(result?.promotedNewsletter).toMatchObject({
            name: undefined,
            signUpDescription: undefined,
        });
    });

    it('does not use API copy when banner heading and paragraphs are empty', () => {
        const result = getConfiguredNewsletterBannerProps(test, newsletters, design, {
            heading: '',
            paragraphs: [],
        });

        expect(result?.promotedNewsletter.name).toBe('');
        expect(result?.promotedNewsletter.signUpDescription).toBe('');
    });

    it('does not build a banner without its newsletter, design or required images', () => {
        expect(getConfiguredNewsletterBannerProps(test, new Map(), design)).toBeUndefined();
        expect(
            getConfiguredNewsletterBannerProps(
                { newsletterBannerData: undefined },
                newsletters,
                design,
            ),
        ).toBeUndefined();
        expect(getConfiguredNewsletterBannerProps(test, newsletters, undefined)).toBeUndefined();
        expect(getConfiguredNewsletterBannerProps(test, newsletters, baseDesign)).toBeUndefined();
        expect(
            getConfiguredNewsletterBannerProps(
                {
                    ...test,
                    newsletterBannerData: {
                        ...test.newsletterBannerData,
                        image: {
                            desktop: ' ',
                            mobile: 'https://example.com/mobile',
                        },
                    },
                },
                newsletters,
                design,
            ),
        ).toBeUndefined();
    });
});

describe('buildNewslettersReloader', () => {
    it('returns a promise for an empty-cache reloader that fetches in the background', async () => {
        const reloaderPromise = buildNewslettersReloader();

        expect(reloaderPromise).toBeInstanceOf(Promise);
        expect(jest.mocked(ValueReloader)).toHaveBeenCalledWith(
            new Map(),
            fetchNewsletters,
            5 * 60,
        );
        await reloaderPromise;
    });
});
