import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import type { Request, Response } from 'express';
import type { ErrorEnvelope } from '../types/api.ts';

export function createRateLimiter(options: {
  windowMs?: number;
  limit: number;
  message?: string;
}): RateLimitRequestHandler {
  const windowMs = options.windowMs ?? 60_000;

  return rateLimit({
    windowMs,
    limit: options.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req: Request, res: Response) => {
      const retryAfterSeconds = Math.max(1, Math.ceil(windowMs / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      const payload: ErrorEnvelope = {
        error: {
          code: 'RATE_LIMITED',
          message:
            options.message ??
            'Too many requests. Please wait a moment before trying again.',
          requestId: req.requestId,
        },
      };
      res.status(429).json(payload);
    },
  });
}
