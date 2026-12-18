import { Router, type Request, type Response } from 'express';
import { validate } from '../middleware/validate.ts';
import type { HistoryRepository } from '../repositories/history.repository.ts';
import type { CanvasSuggestService } from '../services/canvasSuggest.service.ts';
import type { InterviewService } from '../services/interview.service.ts';
import type { MultimodalService } from '../services/multimodal.service.ts';
import type { PromptEngineService } from '../services/promptEngine.service.ts';
import {
  AnalyzeIdeaRequestSchema,
  AnalyzeImageRequestSchema,
  ArrangeCanvasRequestSchema,
  GeneratePromptRequestSchema,
  InterviewQuestionsRequestSchema,
  RefinePromptRequestSchema,
  RegeneratePromptRequestSchema,
  ShortenPromptRequestSchema,
  SuggestBlocksRequestSchema,
  TranscribeVoiceRequestSchema,
  type AnalyzeIdeaRequest,
  type AnalyzeImageRequest,
  type ArrangeCanvasRequest,
  type CanvasArchitectureDTO,
  type ErrorCode,
  type GeneratePromptRequest,
  type InterviewQuestionsRequest,
  type ModeKey,
  type RefinePromptRequest,
  type RegeneratePromptRequest,
  type ShortenPromptRequest,
  type SuggestBlocksRequest,
  type TargetKey,
  type TranscribeVoiceRequest,
} from '../types/api.ts';
import { AppError, isAbortError } from '../utils/errors.ts';
import { createSSEStream } from '../utils/sse.ts';

function wantsStream(req: Request, bodyStream?: boolean): boolean {
  if (bodyStream) return true;
  const accept = req.header('accept') ?? '';
  return accept.includes('text/event-stream');
}

function readIdempotencyKey(req: Request): string | undefined {
  const raw = req.header('idempotency-key')?.trim();
  if (!raw) return undefined;
  if (raw.length > 128) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Idempotency-Key header must be 128 characters or fewer.',
    });
  }
  return raw;
}

function mapStreamError(err: unknown): { code: ErrorCode; message: string } {
  if (err instanceof AppError) {
    return { code: err.code, message: err.message };
  }
  return {
    code: 'INTERNAL',
    message: 'An unexpected error interrupted prompt generation.',
  };
}

export function createPromptsRouter(options: {
  promptEngine: PromptEngineService;
  historyRepo: HistoryRepository;
  multimodalService?: MultimodalService;
  interviewService?: InterviewService;
  canvasSuggestService?: CanvasSuggestService;
  ssePingMs?: number;
}): Router {
  const router = Router();
  const {
    promptEngine,
    historyRepo,
    multimodalService,
    interviewService,
    canvasSuggestService,
    ssePingMs = 15_000,
  } = options;

  router.post(
    '/generate',
    validate(GeneratePromptRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        const body = req.body as GeneratePromptRequest;
        const idempotencyKey = readIdempotencyKey(req);
        const input = {
          userId: req.user.id,
          idea: body.idea,
          target: body.target,
          mode: body.mode,
          contextSummary: body.contextSummary,
          canvasArchitecture: body.canvasArchitecture,
          idempotencyKey,
          signal: req.abortController.signal,
        };

        if (!wantsStream(req, body.stream)) {
          const result = await promptEngine.generate(input);
          res.status(200).json(result);
          return;
        }

        const sse = createSSEStream(res, ssePingMs);
        try {
          const result = await promptEngine.generateStream(input, {
            onStart: (id) => sse.sendStart(id),
            onDelta: (text) => sse.sendDelta(text),
            onReset: () => sse.sendReset(),
          });
          sse.sendDone(result);
        } catch (err) {
          if (isAbortError(err) && req.abortController.signal.aborted) {
            sse.close();
            return;
          }
          const mapped = mapStreamError(err);
          sse.sendError(mapped.code, mapped.message);
        }
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/regenerate',
    validate(RegeneratePromptRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        const body = req.body as RegeneratePromptRequest;
        let idea: string;
        let target: TargetKey;
        let mode: ModeKey;
        let contextSummary: string | undefined;
        let canvasArchitecture: CanvasArchitectureDTO | undefined;

        if ('id' in body) {
          const original = await historyRepo.getById(req.user.id, body.id);
          if (!original) {
            throw new AppError({
              statusCode: 404,
              code: 'NOT_FOUND',
              message: `History prompt "${body.id}" was not found.`,
            });
          }
          idea = original.idea;
          target = original.target;
          mode = original.mode;
          canvasArchitecture = original.canvasArchitecture;
        } else {
          idea = body.idea;
          target = body.target;
          mode = body.mode;
          contextSummary = body.contextSummary;
          canvasArchitecture = body.canvasArchitecture;
        }

        const variationSeed = body.variationSeed ?? Math.floor(Math.random() * 100_000) + 1;
        const input = {
          userId: req.user.id,
          idea,
          target,
          mode,
          contextSummary,
          canvasArchitecture,
          variationSeed,
          signal: req.abortController.signal,
        };

        if (!wantsStream(req, body.stream)) {
          const result = await promptEngine.generate(input);
          res.status(200).json(result);
          return;
        }

        const sse = createSSEStream(res, ssePingMs);
        try {
          const result = await promptEngine.generateStream(input, {
            onStart: (id) => sse.sendStart(id),
            onDelta: (text) => sse.sendDelta(text),
            onReset: () => sse.sendReset(),
          });
          sse.sendDone(result);
        } catch (err) {
          if (isAbortError(err) && req.abortController.signal.aborted) {
            sse.close();
            return;
          }
          const mapped = mapStreamError(err);
          sse.sendError(mapped.code, mapped.message);
        }
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/shorten',
    validate(ShortenPromptRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        const body = req.body as ShortenPromptRequest;
        const input = {
          userId: req.user.id,
          prompt: body.prompt,
          targetReductionPercent: body.targetReductionPercent,
          target: body.target,
          mode: body.mode,
          signal: req.abortController.signal,
        };

        if (!wantsStream(req, body.stream)) {
          const result = await promptEngine.shorten(input);
          res.status(200).json(result);
          return;
        }

        const sse = createSSEStream(res, ssePingMs);
        try {
          const result = await promptEngine.shortenStream(input, {
            onStart: (id) => sse.sendStart(id),
            onDelta: (text) => sse.sendDelta(text),
            onReset: () => sse.sendReset(),
          });
          sse.sendDone(result);
        } catch (err) {
          if (isAbortError(err) && req.abortController.signal.aborted) {
            sse.close();
            return;
          }
          const mapped = mapStreamError(err);
          sse.sendError(mapped.code, mapped.message);
        }
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/refine',
    validate(RefinePromptRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        const body = req.body as RefinePromptRequest;
        const existing = await historyRepo.getById(req.user.id, body.id);

        if (!existing && !body.currentPrompt) {
          throw new AppError({
            statusCode: 404,
            code: 'NOT_FOUND',
            message: `Prompt "${body.id}" was not found.`,
          });
        }

        const input = {
          userId: req.user.id,
          promptId: body.id,
          idea: existing?.idea ?? body.idea ?? 'Prompt refinement',
          currentPrompt: existing?.prompt ?? body.currentPrompt ?? '',
          instruction: body.instruction,
          target: body.target ?? existing?.target ?? 'web',
          mode: body.mode ?? existing?.mode ?? 'balanced',
          signal: req.abortController.signal,
        };

        if (!wantsStream(req, body.stream)) {
          const result = await promptEngine.refine(input);
          res.status(200).json(result);
          return;
        }

        const sse = createSSEStream(res, ssePingMs);
        try {
          const result = await promptEngine.refineStream(input, {
            onStart: (id) => sse.sendStart(id),
            onDelta: (text) => sse.sendDelta(text),
            onReset: () => sse.sendReset(),
          });
          sse.sendDone(result);
        } catch (err) {
          if (isAbortError(err) && req.abortController.signal.aborted) {
            sse.close();
            return;
          }
          const mapped = mapStreamError(err);
          sse.sendError(mapped.code, mapped.message);
        }
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/transcribe',
    validate(TranscribeVoiceRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        if (!multimodalService) {
          throw new AppError({
            statusCode: 503,
            code: 'UPSTREAM_ERROR',
            message: 'Voice transcription service is unavailable.',
          });
        }
        const body = req.body as TranscribeVoiceRequest;
        const result = await multimodalService.transcribeVoice({
          ...body,
          signal: req.abortController.signal,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/analyze-image',
    validate(AnalyzeImageRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        if (!multimodalService) {
          throw new AppError({
            statusCode: 503,
            code: 'UPSTREAM_ERROR',
            message: 'Screenshot analysis service is unavailable.',
          });
        }
        const body = req.body as AnalyzeImageRequest;
        const result = await multimodalService.analyzeImage({
          ...body,
          signal: req.abortController.signal,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/interview-questions',
    validate(InterviewQuestionsRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        if (!interviewService) {
          throw new AppError({
            statusCode: 503,
            code: 'UPSTREAM_ERROR',
            message: 'Discovery question service is unavailable.',
          });
        }
        const body = req.body as InterviewQuestionsRequest;
        const result = await interviewService.generateQuestions({
          ...body,
          signal: req.abortController.signal,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/analyze-idea',
    validate(AnalyzeIdeaRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        if (!canvasSuggestService) {
          throw new AppError({
            statusCode: 503,
            code: 'UPSTREAM_ERROR',
            message: 'Idea analysis service is unavailable.',
          });
        }
        const body = req.body as AnalyzeIdeaRequest;
        const result = await canvasSuggestService.analyzeIdea({
          ...body,
          signal: req.abortController.signal,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/suggest-blocks',
    validate(SuggestBlocksRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        if (!canvasSuggestService) {
          throw new AppError({
            statusCode: 503,
            code: 'UPSTREAM_ERROR',
            message: 'Block suggestion service is unavailable.',
          });
        }
        const body = req.body as SuggestBlocksRequest;
        const result = await canvasSuggestService.suggestBlocks({
          ...body,
          signal: req.abortController.signal,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/arrange-canvas',
    validate(ArrangeCanvasRequestSchema, 'body'),
    async (req: Request, res: Response, next) => {
      try {
        if (!canvasSuggestService) {
          throw new AppError({
            statusCode: 503,
            code: 'UPSTREAM_ERROR',
            message: 'Canvas arrangement service is unavailable.',
          });
        }
        const body = req.body as ArrangeCanvasRequest;
        const result = await canvasSuggestService.arrangeCanvas({
          ...body,
          signal: req.abortController.signal,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
