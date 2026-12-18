import { Router } from 'express';
import { validate } from '../middleware/validate.ts';
import type { HistoryRepository } from '../repositories/history.repository.ts';
import type { SavedRepository } from '../repositories/saved.repository.ts';
import {
  CreateSavedRequestSchema,
  IdParamSchema,
  UpdatePromptMetaRequestSchema,
  type CreateSavedRequest,
  type SavedListResponse,
  type UpdatePromptMetaRequest,
} from '../types/api.ts';
import { AppError } from '../utils/errors.ts';
import { createId } from '../utils/ids.ts';

function deriveTitle(raw: string): string {
  const firstLine = raw
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean);
  if (!firstLine) return 'Saved prompt';
  const stripped = firstLine.replace(/^(ROLE|GOAL|TASK|BUILD):\s*/i, '').trim();
  return stripped.length > 72 ? `${stripped.slice(0, 69)}...` : stripped;
}

export function createSavedRouter(options: {
  savedRepo: SavedRepository;
  historyRepo: HistoryRepository;
}): Router {
  const router = Router();
  const { savedRepo, historyRepo } = options;

  router.get('/', async (req, res, next) => {
    try {
      const items = await savedRepo.list(req.user.id);
      const payload: SavedListResponse = { items };
      res.status(200).json(payload);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', validate(CreateSavedRequestSchema, 'body'), async (req, res, next) => {
    try {
      const body = req.body as CreateSavedRequest;
      let resolvedPrompt = body.prompt;
      let resolvedTitle = body.title;
      let resolvedTarget = body.target;
      let resolvedMode = body.mode;
      let resolvedTokens: { input: number; output: number; savedPercent: number } | undefined;
      let resolvedPinned = body.pinned;
      let resolvedFolder = body.folder;
      let resolvedTags = body.tags;

      if (body.promptId) {
        const fromHistory = await historyRepo.getById(req.user.id, body.promptId);
        if (fromHistory) {
          resolvedPrompt = resolvedPrompt ?? fromHistory.prompt;
          resolvedTitle = resolvedTitle ?? deriveTitle(fromHistory.idea);
          resolvedTarget = resolvedTarget ?? fromHistory.target;
          resolvedMode = resolvedMode ?? fromHistory.mode;
          resolvedTokens = fromHistory.tokens;
          resolvedPinned = resolvedPinned ?? fromHistory.pinned;
          resolvedFolder = resolvedFolder ?? fromHistory.folder;
          resolvedTags = resolvedTags ?? fromHistory.tags;
        } else if (!resolvedPrompt) {
          throw new AppError({
            statusCode: 404,
            code: 'NOT_FOUND',
            message: `Prompt "${body.promptId}" was not found in history.`,
          });
        }
      }

      if (!resolvedPrompt) {
        throw new AppError({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Prompt content is required.',
        });
      }

      const created = await savedRepo.create(req.user.id, {
        id: createId('sav'),
        userId: req.user.id,
        promptId: body.promptId,
        title: resolvedTitle ?? deriveTitle(resolvedPrompt),
        prompt: resolvedPrompt,
        target: resolvedTarget,
        mode: resolvedMode,
        tokens: resolvedTokens,
        pinned: resolvedPinned,
        folder: resolvedFolder,
        tags: resolvedTags,
        createdAt: new Date().toISOString(),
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
        const updated = await savedRepo.updateMeta(req.user.id, id, body);
        if (!updated) {
          throw new AppError({
            statusCode: 404,
            code: 'NOT_FOUND',
            message: `Saved prompt "${id}" was not found.`,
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
      const deleted = await savedRepo.delete(req.user.id, id);
      if (!deleted) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: `Saved prompt "${id}" was not found.`,
        });
      }
      res.status(200).json({ deleted: true, id });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
