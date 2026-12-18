import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { ZodError } from 'zod';
import type { ErrorEnvelope } from '../types/api.ts';
import { AppError, isAbortError } from '../utils/errors.ts';

interface BodyParserError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

export function createErrorHandler(logger: Logger) {
  return function errorHandler(
    err: unknown,
    req: Request,
    res: Response,
    _next: NextFunction
  ): void {
    const requestId = req.requestId ?? 'req_unknown';

    if (res.headersSent) {
      logger.warn({ requestId, err }, 'Error occurred after headers were already sent');
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    // Client disconnected mid-request
    if (isAbortError(err) && req.abortController?.signal.aborted) {
      logger.info({ requestId, path: req.path }, 'Request aborted by client disconnect');
      res.status(499).end();
      return;
    }

    // Known domain / HTTP error
    if (err instanceof AppError) {
      if (err.retryAfterSeconds) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }
      if (err.statusCode >= 500) {
        logger.error({ requestId, code: err.code, statusCode: err.statusCode }, err.message);
      } else {
        logger.warn({ requestId, code: err.code, statusCode: err.statusCode }, err.message);
      }

      const payload: ErrorEnvelope = {
        error: {
          code: err.code,
          message: err.message,
          requestId,
          ...(err.details ? { details: err.details } : {}),
        },
      };
      res.status(err.statusCode).json(payload);
      return;
    }

    // Zod validation errors thrown directly
    if (err instanceof ZodError) {
      const details = err.issues.map((issue) => ({
        path: issue.path.join('.') || 'request',
        message: issue.message,
      }));
      const payload: ErrorEnvelope = {
        error: {
          code: 'VALIDATION_ERROR',
          message: details[0]?.message ?? 'Invalid request input',
          requestId,
          details,
        },
      };
      res.status(400).json(payload);
      return;
    }

    // Express body-parser oversize or malformed JSON errors
    const parserErr = err as BodyParserError | undefined;
    if (parserErr?.type === 'entity.too.large' || parserErr?.status === 413) {
      const payload: ErrorEnvelope = {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request body exceeds the 100kb limit.',
          requestId,
        },
      };
      res.status(413).json(payload);
      return;
    }

    if (err instanceof SyntaxError && parserErr?.status === 400) {
      const payload: ErrorEnvelope = {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Malformed JSON request body.',
          requestId,
        },
      };
      res.status(400).json(payload);
      return;
    }

    // Unexpected internal error (never leak stack trace or secrets)
    logger.error({ requestId, path: req.path, method: req.method }, 'Unhandled internal server error');
    const payload: ErrorEnvelope = {
      error: {
        code: 'INTERNAL',
        message: 'An unexpected internal error occurred.',
        requestId,
      },
    };
    res.status(500).json(payload);
  };
}
