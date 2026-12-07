import { getErrorMessage } from '@guardian/libs';
import type express from 'express';
import { logger } from '../utils/logging';

export const errorHandling = (
    error: Error,
    req: express.Request<unknown, unknown, unknown>,
    res: express.Response,
    // Error handling middleware in Express needs to take 4 arguments in the handler
    // for it to run when `next()` function is called in the route handler

    // next is required here but incompatible with the linting rule.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- next is required for express middleware
    next: express.NextFunction,
): void => {
    const message = getErrorMessage(error);
    const statusCode = (error as Error & { type?: string }).type === 'entity.too.large' ? 413 : 500;

    res.status(statusCode).send();

    logger.error({
        message,
        statusCode,
        stack: error.stack,
        body: req.body,
        path: req.path,
    });
};
