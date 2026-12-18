import type { NextFunction, Request, Response } from 'express';

/**
 * Attaches an AbortController to every request that aborts immediately
 * when the client disconnects before the response completes.
 */
export function requestAbortMiddleware(req: Request, res: Response, next: NextFunction): void {
  const controller = new AbortController();
  req.abortController = controller;

  const onDisconnect = () => {
    if (!res.writableEnded && !controller.signal.aborted) {
      controller.abort(new DOMException('Client disconnected', 'AbortError'));
    }
  };

  req.on('aborted', onDisconnect);
  res.on('close', onDisconnect);

  res.on('finish', () => {
    req.off('aborted', onDisconnect);
    res.off('close', onDisconnect);
  });

  next();
}
