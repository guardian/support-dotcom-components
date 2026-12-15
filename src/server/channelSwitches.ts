import { isProd } from './lib/env';
import { fetchS3Data } from './utils/S3';
import type { ValueReloader } from './utils/valueReloader';
import { buildReloader } from './utils/valueReloader';

export interface ChannelSwitches {
    enableEpics: boolean;
    enableBanners: boolean;
    enableHeaders: boolean;
    enableSuperMode: boolean;
    enableHardcodedEpicTests: boolean;
    enableHardcodedBannerTests: boolean;
    enableScheduledBannerDeploys: boolean;
    enableGutterLiveblogs: boolean;
    enableInline1Tests: boolean;
    enableMParticle: boolean;
    enableAuxia: boolean; // for sign-in gates
    enableAuxiaForBanners: boolean;
    // Missing in older S3 documents, which retain the existing full rollout.
    auxiaBannerRolloutPercentage?: number;
    // Gandalf: marketing name for the Guardian-managed sign-in gate journey
    // (100% Guardian-owned rules, no Auxia). When switched on, New Zealand
    // readers run the Gandalf journey; off means it is disabled, which is the
    // rollback path.
    enableGandalfSignInGate?: boolean;
    // Auxia for Epics - optional for now - unused for now
    enableAuxiaForEpics?: boolean;
    auxiaEpicRolloutPercentage?: number;
}

export const getAuxiaBannerRolloutPercentage = (switches: ChannelSwitches): number => {
    if (!switches.enableAuxiaForBanners) {
        return 0;
    }

    const percentage = switches.auxiaBannerRolloutPercentage ?? 100;
    return Number.isInteger(percentage) && percentage >= 0 && percentage <= 100 ? percentage : 0;
};

const getSwitches = (): Promise<ChannelSwitches> =>
    fetchS3Data('support-admin-console', `${isProd ? 'PROD' : 'CODE'}/channel-switches.json`).then(
        JSON.parse,
    );

const buildChannelSwitchesReloader = (): Promise<ValueReloader<ChannelSwitches>> =>
    buildReloader(getSwitches, 60);

export { buildChannelSwitchesReloader };
