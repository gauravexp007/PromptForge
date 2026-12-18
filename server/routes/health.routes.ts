import { Router } from 'express';
import type { HealthResponse } from '../types/api.ts';

export function createHealthRouter(options: {
  version: string;
  provider: 'gemini' | 'mock';
  startedAtMs?: number;
}): Router {
  const router = Router();
  const startedAt = options.startedAtMs ?? Date.now();

  router.get('/', (_req, res) => {
    const payload: HealthResponse = {
      status: 'ok',
      uptime: Math.floor((Date.now() - startedAt) / 1000),
      version: options.version,
      provider: options.provider,
    };
    res.status(200).json(payload);
  });

  return router;
}
