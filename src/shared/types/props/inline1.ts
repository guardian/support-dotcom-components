import type { ComponentEvent } from '@guardian/ophan-tracker-js';
import z from 'zod';
import type { Inline1Variant } from '../abTests';
import { hexColourSchema } from './design';
import { ctaSchema, type Tracking, trackingSchema } from './shared';

export interface Inline1Props {
    variant: Inline1Variant;
    tracking: Tracking;
    countryCode?: string;
    submitComponentEvent?: (componentEvent: ComponentEvent) => Promise<void>;
}

const inline1ImageSchema = z.object({
    mobileUrl: z.string().optional(),
    tabletUrl: z.string().optional(),
    desktopUrl: z.string().optional(),
    altText: z.string().optional(),
});

export const inline1SupportMessageSchema = z.object({
    type: z.literal('Inline1SupportMessage'),
    heading: z.string(),
    body: z.string(),
    primaryCta: ctaSchema,
    image: inline1ImageSchema.optional(),
    design: z.object({
        style: z.string(),
        colourTheme: z.string(),
        colours: z.object({
            basic: z.object({
                background: hexColourSchema,
                logo: hexColourSchema,
                bodyText: hexColourSchema,
                headerText: hexColourSchema,
                articleCountText: hexColourSchema,
            }),
            primaryCta: z.object({
                default: z.object({
                    background: hexColourSchema,
                    text: hexColourSchema,
                }),
            }),
        }),
    }),
});

export const inline1PuzzlesMessageSchema = z.object({
    type: z.literal('Inline1PuzzlesMessage'),
});

export const inline1NewsletterMessageSchema = z.object({
    type: z.literal('Inline1NewsletterMessage'),
    newsletterId: z.string(),
    newsletterListId: z.number().int().optional(),
    newsletterName: z.string().optional(),
    frequency: z.string().optional(),
    heading: z.string(),
    body: z.string(),
    imageUrl: z.string().optional(),
});

export const inline1MessageSchema = z.discriminatedUnion('type', [
    inline1SupportMessageSchema,
    inline1PuzzlesMessageSchema,
    inline1NewsletterMessageSchema,
]);

export type Inline1Message = z.infer<typeof inline1MessageSchema>;

export const inline1VariantSchema = z.object({
    name: z.string(),
    uuid: z.uuid(),
    message: inline1MessageSchema,
    bidScore: z.number().nonnegative().optional(),
    budget: z.number().nonnegative().optional(),
});

export const inline1PropsSchema = z.object({
    variant: inline1VariantSchema,
    tracking: trackingSchema,
    countryCode: z.string().optional(),
    submitComponentEvent: z.any(),
});
