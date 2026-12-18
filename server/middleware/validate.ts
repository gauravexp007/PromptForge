import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../utils/errors.ts';

export type RequestSegment = 'body' | 'query' | 'params';

export function validate<T>(schema: ZodType<T>, segment: RequestSegment = 'body') {
  return function validateMiddleware(req: Request, _res: Response, next: NextFunction): void {
    const parsed = schema.safeParse(req[segment]);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        path: issue.path.join('.') || segment,
        message: issue.message,
      }));
      next(
        new AppError({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: details[0]?.message ?? 'Invalid request payload',
          details,
        })
      );
      return;
    }

    if (segment === 'body') {
      req.body = parsed.data;
    } else if (segment === 'query') {
      Object.assign(req.query, parsed.data as Record<string, unknown>);
    } else {
      Object.assign(req.params, parsed.data as Record<string, unknown>);
    }

    next();
  };
}
