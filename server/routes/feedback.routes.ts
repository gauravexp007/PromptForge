import { Router, type Request, type Response } from 'express';
import { validate } from '../middleware/validate.ts';
import type { FeedbackRepository } from '../repositories/feedback.repository.ts';
import {
  SubmitFeedbackRequestSchema,
  type SubmitFeedbackRequest,
} from '../types/api.ts';

export function createFeedbackRouter(options: {
  feedbackRepo: FeedbackRepository;
}): Router {
  const router = Router();
  const { feedbackRepo } = options;

  router.get('/', async (req: Request, res: Response, next) => {
    try {
      const summary = await feedbackRepo.getSummary(req.user.id);
      res.status(200).json(summary);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/',
    validate(SubmitFeedbackRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        const body = req.body as SubmitFeedbackRequest;
        if (body.reaction === null) {
          await feedbackRepo.remove(req.user.id, body.promptId);
        } else {
          await feedbackRepo.upsert(req.user.id, {
            promptId: body.promptId,
            userId: req.user.id,
            reaction: body.reaction,
            reason: body.reason,
            note: body.note,
            target: body.target,
            mode: body.mode,
            idea: body.idea,
            promptSnippet: body.promptSnippet,
            outputTokens: body.outputTokens,
            updatedAt: new Date().toISOString(),
          });
        }
        const summary = await feedbackRepo.getSummary(req.user.id);
        res.status(200).json(summary);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
