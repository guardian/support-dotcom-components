import type {
    NewsletterApiData,
    NewslettersApiAllNewslettersResponse,
} from '@guardian/newsletter-types';
import type {
    BannerContent,
    BannerTest,
    ConfigurableDesign,
    PromotedNewsletter,
} from '../../shared/types';
import { newsletterBannerVisualSchema } from '../../shared/types';
import { ValueReloader } from '../utils/valueReloader';

export type NewsletterData = NewsletterApiData & {
    illustrationSquare?: string | null;
};

export type NewslettersByIdentityName = Map<string, NewsletterData>;

const newsletterApiUrl = 'https://newsletters.guardianapis.com/api/newsletters';

export const fetchNewsletters = async (): Promise<NewslettersByIdentityName> => {
    const response = await fetch(newsletterApiUrl);
    if (!response.ok) {
        throw new Error(`Failed to fetch newsletters: ${response.status}`);
    }

    const newslettersResponse = (await response.json()) as NewslettersApiAllNewslettersResponse;
    if (!newslettersResponse.ok) {
        throw new Error(newslettersResponse.message ?? 'Newsletter API returned an error');
    }

    const newsletters: NewslettersByIdentityName = new Map();
    newslettersResponse.data.forEach((newsletter) => {
        newsletters.set(newsletter.identityName, newsletter);
    });
    return newsletters;
};

export const buildNewslettersReloader = (): Promise<ValueReloader<NewslettersByIdentityName>> =>
    // Initialise with an empty Map. This means an outage of the newsletters API does not stop SDC from starting, but newsletters messaging will not work
    Promise.resolve(new ValueReloader(new Map(), fetchNewsletters, 5 * 60));

export const isNewsletterBannerTest = (
    test: Pick<BannerTest, 'name' | 'newsletterBannerData'>,
): boolean => test.newsletterBannerData !== undefined || test.name.startsWith('NEWSLETTER_');

export const getNewsletterForTest = (
    test: Pick<BannerTest, 'newsletterBannerData'>,
    newsletters: NewslettersByIdentityName,
): NewsletterData | undefined =>
    test.newsletterBannerData ? newsletters.get(test.newsletterBannerData.identityName) : undefined;

const promotedNewsletter = (
    newsletter: NewsletterData,
    bannerContent?: BannerContent,
): PromotedNewsletter => ({
    listId: newsletter.listId,
    identityName: newsletter.identityName,
    name: bannerContent?.heading,
    status: newsletter.status,
    frequency: newsletter.frequency,
    signUpDescription: bannerContent?.paragraphs?.join(' '),
    illustrationCard: newsletter.illustrationCard,
    illustrationSquare: newsletter.illustrationSquare,
});

export const getConfiguredNewsletterBannerProps = (
    test: Pick<BannerTest, 'newsletterBannerData'>,
    newsletters: NewslettersByIdentityName,
    design: ConfigurableDesign | undefined,
    bannerContent?: BannerContent,
): { design: ConfigurableDesign; promotedNewsletter: PromotedNewsletter } | undefined => {
    const data = test.newsletterBannerData;
    const image = data?.image;
    const newsletter = getNewsletterForTest(test, newsletters);
    const isValidHttpsUrl = (value: string | undefined): value is string => {
        if (!value?.trim()) {
            return false;
        }
        try {
            return new URL(value).protocol === 'https:';
        } catch {
            return false;
        }
    };
    if (
        !design ||
        !newsletter ||
        !data?.identityName.trim() ||
        !isValidHttpsUrl(image?.desktop) ||
        !isValidHttpsUrl(image.mobile) ||
        (image.tablet?.trim() && !isValidHttpsUrl(image.tablet))
    ) {
        return undefined;
    }

    const visual = newsletterBannerVisualSchema.safeParse(design.visual);
    if (!visual.success) {
        return undefined;
    }

    const newsletterColours = Object.fromEntries(
        Object.entries(visual.data).filter(([key, colour]) => key !== 'kind' && colour != null),
    );

    return {
        design: {
            ...design,
            colours: { ...design.colours, newsletterBanner: newsletterColours },
            headerImage: {
                desktopUrl: image.desktop,
                mobileUrl: image.mobile,
                tabletUrl: image.tablet?.trim() ? image.tablet : image.desktop,
                altText: data.altText ?? '',
            },
        },
        promotedNewsletter: promotedNewsletter(newsletter, bannerContent),
    };
};
