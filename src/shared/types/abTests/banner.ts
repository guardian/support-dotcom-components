import type { OphanComponentType, OphanProduct } from '@guardian/libs';
import { z } from 'zod';
import { countryGroupIdSchema, targetedRegionsSchema } from '../../lib';
import type { BannerChannel, ConfigurableDesign } from '../props';
import { bannerContentSchema, separateArticleCountSchema, tickerSettingsSchema } from '../props';
import { choiceCardsSettings } from '../props/choiceCards';
import type { BannerTargeting } from '../targeting';
import {
    articlesViewedSettingsSchema,
    pageContextTargetingSchema,
    testSchema,
    userCohortSchema,
} from './shared';
import type { TargetingAbTest } from './shared';
import type { PurchaseInfoTest } from './shared';

/**
 * The `template` field decides which React component to use for a banner.
 * This field has type `BannerUi`, which is a union of `BannerDesignName` and `BannerTemplate`.
 *
 * If the type is `BannerDesignName` then the `DesignableBanner` component is used and a `designName` must be provided.
 *
 * If the type is `BannerTemplate` then it must be the name of one of a fixed set of "templates". Currently only the `SignInPromptBanner` exists.
 *
 * Note - support-admin-console (the RRCP) only allows `BannerDesignName`, but here in SDC we do support other banner components.
 */

export enum BannerTemplate {
    SignInPromptBanner = 'SignInPromptBanner',
}

export interface BannerDesignName {
    designName: string;
}

type BannerUi = BannerTemplate | BannerDesignName;

const bannerStepModeSchema = z.enum(['OneStep', 'TwoStep', 'TwoStepIfAllowed']);

export function uiIsDesign(ui: BannerUi): ui is BannerDesignName {
    return typeof ui === 'object' && 'designName' in ui;
}

export const bannerVariantFromToolSchema = z.object({
    name: z.string(),
    tickerSettings: tickerSettingsSchema.optional(),
    template: z.union([z.nativeEnum(BannerTemplate), z.object({ designName: z.string() })]),
    bannerContent: bannerContentSchema.optional(),
    mobileBannerContent: bannerContentSchema.optional(),
    separateArticleCount: z.boolean().optional(),
    separateArticleCountSettings: separateArticleCountSchema.optional(),
    choiceCardsSettings: choiceCardsSettings.nullish(),
    promoCodes: z.array(z.string()).nullish(),
    isCollapsible: z.boolean().nullish(),
    bannerStepMode: bannerStepModeSchema.nullish(),
});

export type BannerVariantFromTool = z.infer<typeof bannerVariantFromToolSchema>;

export interface BannerVariant extends BannerVariantFromTool {
    componentType: OphanComponentType;
    products?: OphanProduct[];
}

export type CanRun = (targeting: BannerTargeting) => boolean;

export type BannerTestGenerator = () => Promise<BannerTest[]>;

// The result of selecting a test+variant for a user
export interface BannerTestSelection {
    test: BannerTest;
    variant: BannerVariant;
    moduleName: string;
    targetingAbTest?: TargetingAbTest;
}

export interface BannerTest extends BannerTestFromTool {
    bannerChannel: BannerChannel;
    isHardcoded: boolean;
    canRun?: CanRun;
    purchaseInfo?: PurchaseInfoTest;
    variants: BannerVariant[];
}

export const bannerTestFromToolSchema = testSchema.extend({
    userCohort: userCohortSchema,
    locations: z.array(countryGroupIdSchema).optional(), //deprecated
    regionTargeting: targetedRegionsSchema.optional(),
    contextTargeting: pageContextTargetingSchema,
    variants: z.array(bannerVariantFromToolSchema),
    articlesViewedSettings: articlesViewedSettingsSchema.optional(),
    deploySchedule: z
        .object({
            daysBetween: z.number(),
        })
        .optional(),
    frontsOnly: z.boolean().optional(),
    mParticleExcludeAudience: z.number().nullish(),
    mParticleTemplates: z.array(z.string()).optional(),
    newsletterBannerData: z
        .object({
            identityName: z.string(),
            image: z.object({
                desktop: z.string(),
                mobile: z.string(),
                tablet: z.string().optional(),
            }),
            altText: z.string().optional(),
        })
        .optional(),
});

export type BannerTestFromTool = z.infer<typeof bannerTestFromToolSchema>;

export type BannerDesignFromTool = { name: string } & ConfigurableDesign;
