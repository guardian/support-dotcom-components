import type { NewsletterApiData } from '@guardian/newsletter-types';
import type { ComponentEvent } from '@guardian/ophan-tracker-js';
import { z } from 'zod';
import type { Channel } from '../abTests';
import type { AbandonedBasket } from '../targeting';
import type { ChoiceCardsSettings } from './choiceCards';
import { choiceCardsSettings } from './choiceCards';
import type { ConfigurableDesign } from './design';
import { configurableDesignSchema } from './design';
import type {
    ArticleCounts,
    Cta,
    SecondaryCta,
    SeparateArticleCount,
    TickerSettings,
    Tracking,
} from './shared';
import {
    articleCountsSchema,
    ctaSchema,
    secondaryCtaSchema,
    tickerSettingsSchema,
    trackingSchema,
} from './shared';

export const bannerChannelSchema = z.enum([
    'contributions',
    'subscriptions',
    'signIn',
    'abandonedBasket',
]);

export type BannerChannel = z.infer<typeof bannerChannelSchema>;

export const channelFromBannerChannel = (bannerChannel: BannerChannel): Channel =>
    bannerChannel === 'contributions' ? 'Banner1' : 'Banner2';

export interface BannerContent {
    heading?: string;
    messageText?: string;
    paragraphs?: string[];
    mobileMessageText?: string; // deprecated - use mobileBannerContent instead
    highlightedText?: string;
    cta?: Cta;
    secondaryCta?: SecondaryCta;
}

export interface PromotedNewsletter {
    listId: NewsletterApiData['listId'];
    identityName: NewsletterApiData['identityName'];
    name?: NewsletterApiData['name'];
    status?: NewsletterApiData['status'];
    frequency: NewsletterApiData['frequency'];
    signUpDescription?: NewsletterApiData['signUpDescription'];
    illustrationCard?: NewsletterApiData['illustrationCard'] | null;
    illustrationSquare?: string | null;
}

export const bannerContentSchema = z.object({
    heading: z.string().optional(),
    messageText: z.string().optional(),
    paragraphs: z.array(z.string()).optional(),
    mobileMessageText: z.string().optional(),
    highlightedText: z.string().optional(),
    cta: ctaSchema.optional(),
    secondaryCta: secondaryCtaSchema.optional(),
});

export interface BannerProps {
    tracking: Tracking;
    // bannerChannel is distinct from the channel defined by RRCP
    bannerChannel: BannerChannel;
    content?: BannerContent;
    mobileContent?: BannerContent;
    countryCode?: string;
    tickerSettings?: TickerSettings;
    articleCounts: ArticleCounts;
    hasOptedOutOfArticleCount?: boolean;
    separateArticleCount?: boolean;
    separateArticleCountSettings?: SeparateArticleCount;
    choiceCardsSettings?: ChoiceCardsSettings;
    design?: ConfigurableDesign;
    abandonedBasket?: AbandonedBasket;
    promoCodes?: string[];
    isCollapsible?: boolean;
    promotedNewsletter?: PromotedNewsletter;
    // provided by the client
    submitComponentEvent?: (componentEvent: ComponentEvent) => Promise<void>;
    fetchEmail?: () => Promise<string | null>;
    contributionsServiceUrl?: string;
    mParticleTemplates?: string[];
}

export const bannerSchema = z.object({
    tracking: trackingSchema,
    bannerChannel: bannerChannelSchema,
    content: bannerContentSchema.nullish(),
    mobileContent: bannerContentSchema.nullish(),
    countryCode: z.string().nullish(),
    tickerSettings: tickerSettingsSchema.nullish(),
    submitComponentEvent: z.any(),
    articleCounts: articleCountsSchema,
    hasOptedOutOfArticleCount: z.boolean().nullish(),
    fetchEmail: z.any().nullish(),
    separateArticleCount: z.boolean().nullish(),
    design: configurableDesignSchema.nullish(),
    choiceCardsSettings: choiceCardsSettings.nullish(),
    promoCodes: z.array(z.string()).nullish(),
    isCollapsible: z.boolean().nullish(),
    promotedNewsletter: z
        .object({
            listId: z.number(),
            identityName: z.string(),
            name: z.string().optional(),
            status: z.enum(['paused', 'cancelled', 'live', 'pending']).optional(),
            frequency: z.string(),
            signUpDescription: z.string().optional(),
            illustrationCard: z.string().nullish(),
            illustrationSquare: z.string().nullish(),
        })
        .nullish(),
    contributionsServiceUrl: z.string().nullish(),
});
