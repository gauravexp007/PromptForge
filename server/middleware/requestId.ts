import type { NextFunction, Request, Response } from 'express';
import { createRequestId } from '../utils/ids.ts';

const SAFE_REQUEST_ID = /^[a-zA-Z0-9._-]{1,64}$/;

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id')?.trim();
  const id = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : createRequestId();

  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
