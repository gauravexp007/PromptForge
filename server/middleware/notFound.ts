import type { Request, Response } from 'express';
import type { ErrorEnvelope } from '../types/api.ts';

export function notFoundHandler(req: Request, res: Response): void {
  const payload: ErrorEnvelope = {
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
      requestId: req.requestId,
    },
  };
  res.status(404).json(payload);
}
