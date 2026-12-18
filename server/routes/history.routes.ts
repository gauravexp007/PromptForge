import { Router } from 'express';
import { validate } from '../middleware/validate.ts';
import type { HistoryRepository } from '../repositories/history.repository.ts';
import type { TokenizerService } from '../services/tokenizer.service.ts';
import {
  CreateHistoryRequestSchema,
  HistoryQuerySchema,
  IdParamSchema,
  UpdatePromptMetaRequestSchema,
  type CreateHistoryRequest,
  type HistoryQuery,
  type UpdatePromptMetaRequest,
} from '../types/api.ts';
import { AppError } from '../utils/errors.ts';
import { createId } from '../utils/ids.ts';

export function createHistoryRouter(options: {
  historyRepo: HistoryRepository;
  tokenizer: TokenizerService;
}): Router {
  const router = Router();
  const { historyRepo, tokenizer } = options;

  router.get('/', validate(HistoryQuerySchema, 'query'), async (req, res, next) => {
    try {
      const { limit, cursor } = req.query as unknown as HistoryQuery;
      const result = await historyRepo.list(req.user.id, { limit, cursor });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', validate(CreateHistoryRequestSchema, 'body'), async (req, res, next) => {
    try {
      const body = req.body as CreateHistoryRequest;
      const inputTokens = body.tokens?.input ?? tokenizer.count(body.idea);
      const outputTokens = body.tokens?.output ?? tokenizer.count(body.prompt);
      const savedPercent = body.tokens?.savedPercent ?? 0;

      const created = await historyRepo.create(req.user.id, {
        id: createId('prm'),
        userId: req.user.id,
        idea: body.idea,
        prompt: body.prompt,
        target: body.target,
        mode: body.mode,
        tokens: {
          input: inputTokens,
          output: outputTokens,
          savedPercent,
        },
        model: body.model ?? 'manual',
        latencyMs: body.latencyMs ?? 0,
        createdAt: new Date().toISOString(),
        ...(body.canvasArchitecture ? { canvasArchitecture: body.canvasArchitecture } : {}),
      });

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id/meta',
    validate(IdParamSchema, 'params'),
    validate(UpdatePromptMetaRequestSchema, 'body'),
    async (req, res, next) => {
      try {
        const id = String(req.params.id);
        const body = req.body as UpdatePromptMetaRequest;
        const updated = await historyRepo.updateMeta(req.user.id, id, body);
        if (!updated) {
          throw new AppError({
            statusCode: 404,
            code: 'NOT_FOUND',
            message: `History item "${id}" was not found.`,
          });
        }
        res.status(200).json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete('/:id', validate(IdParamSchema, 'params'), async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const deleted = await historyRepo.delete(req.user.id, id);
      if (!deleted) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: `History item "${id}" was not found.`,
        });
      }
      res.status(200).json({ deleted: true, id });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/', async (req, res, next) => {
    try {
      const cleared = await historyRepo.clear(req.user.id);
      res.status(200).json({ cleared });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
