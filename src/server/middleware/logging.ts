import { hrtime } from 'node:process';
import type express from 'express';
import { logger } from '../utils/logging';

type LoggingLocals = {
    didRenderEpic?: boolean;
    didRenderBanner?: boolean;
    bannerTargeting?: Record<string, unknown>;
    epicTargeting?: Record<string, unknown>;
    epicSuperMode?: boolean;
    auxiaTreatmentId?: string;
    auxiaTreatmentTrackingId?: string;
    auxiaInteractionType?: string;
    hasAuthorization?: boolean;
    gotMParticleProfile?: boolean;
    mParticleProfileStatus?: string;
    mParticleProfileSource?: string;
    auxiaBannerSuppressionStatus?: string;
    signInGateType?: string;
    inline1Response?: Record<string, unknown>;
};

export const logging = (
    req: express.Request,
    res: express.Response<unknown, LoggingLocals>,
    next: express.NextFunction,
): void => {
    const startTime = hrtime.bigint();

    res.on('finish', () => {
        const endTime = hrtime.bigint();
        const responseTimeNs = endTime - startTime;
        const responseTimeMs = Number(responseTimeNs) / 1_000_000;

        logger.info({
            status: res.statusCode,
            method: req.method,
            path: req.path,
            didRenderEpic: res.locals.didRenderEpic,
            didRenderBanner: res.locals.didRenderBanner,
            bannerTargeting: res.locals.bannerTargeting,
            epicTargeting: res.locals.epicTargeting,
            userAgent: isServerError(res.statusCode) ? req.headers['user-agent'] : undefined,
            epicSuperMode: res.locals.epicSuperMode,
            responseTimeInMs: Math.round(responseTimeMs),
            responseTimeInNs: Math.round(Number(responseTimeNs)),
            auxiaTreatmentId: res.locals.auxiaTreatmentId,
            auxiaTreatmentTrackingId: res.locals.auxiaTreatmentTrackingId,
            auxiaInteractionType: res.locals.auxiaInteractionType,
            hasAuthorization: res.locals.hasAuthorization,
            gotMParticleProfile: res.locals.gotMParticleProfile,
            mParticleProfileStatus: res.locals.mParticleProfileStatus,
            mParticleProfileSource: res.locals.mParticleProfileSource,
            auxiaBannerSuppressionStatus: res.locals.auxiaBannerSuppressionStatus,
            signInGateType: res.locals.signInGateType,
            inline1Response: res.locals.inline1Response,
        });
    });
    next();
};

const isServerError = (statusCode: number) => statusCode >= 500;
