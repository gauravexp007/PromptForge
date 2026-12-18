import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { loadEnv, type AppEnv } from './config/env.ts';
import {
  createAuthMiddleware,
  FirebaseTokenVerifier,
  type TokenVerifier,
} from './middleware/auth.ts';
import { createErrorHandler } from './middleware/errorHandler.ts';
import { notFoundHandler } from './middleware/notFound.ts';
import { createRateLimiter } from './middleware/rateLimit.ts';
import { requestIdMiddleware } from './middleware/requestId.ts';
import { requestAbortMiddleware } from './middleware/timeout.ts';
import { GeminiProvider } from './providers/gemini.provider.ts';
import type { LLMProvider } from './providers/llm.provider.ts';
import { MockProvider } from './providers/mock.provider.ts';
import {
  PersistentFeedbackRepository,
  type FeedbackRepository,
} from './repositories/feedback.repository.ts';
import {
  InMemoryHistoryRepository,
  type HistoryRepository,
} from './repositories/history.repository.ts';
import {
  InMemorySavedRepository,
  type SavedRepository,
} from './repositories/saved.repository.ts';
import { createFeedbackRouter } from './routes/feedback.routes.ts';
import { createHealthRouter } from './routes/health.routes.ts';
import { createHistoryRouter } from './routes/history.routes.ts';
import { createPromptsRouter } from './routes/prompts.routes.ts';
import { createSavedRouter } from './routes/saved.routes.ts';
import { createTemplatesRouter } from './routes/templates.routes.ts';
import { createTokensRouter } from './routes/tokens.routes.ts';
import { CanvasSuggestService } from './services/canvasSuggest.service.ts';
import { InterviewService } from './services/interview.service.ts';
import { MultimodalService } from './services/multimodal.service.ts';
import { PromptEngineService } from './services/promptEngine.service.ts';
import { TemplateService } from './services/template.service.ts';
import { TokenizerService } from './services/tokenizer.service.ts';
import { createLogger } from './utils/logger.ts';

export interface CreateAppOptions {
  env?: AppEnv;
  provider?: LLMProvider;
  historyRepo?: HistoryRepository;
  savedRepo?: SavedRepository;
  feedbackRepo?: FeedbackRepository;
  tokenVerifier?: TokenVerifier;
  logger?: Logger;
  generateRateLimit?: number;
  generalRateLimit?: number;
  ssePingMs?: number;
  /** When true, unmatched non-API paths also return JSON 404 (standalone API mode). */
  standalone?: boolean;
}

export interface AppInstance {
  app: Express;
  env: AppEnv;
  logger: Logger;
  provider: LLMProvider;
  historyRepo: HistoryRepository;
  savedRepo: SavedRepository;
  feedbackRepo: FeedbackRepository;
  attachErrorHandlers: () => void;
}

export function resolveProvider(env: AppEnv): LLMProvider {
  if (env.LLM_PROVIDER === 'mock') {
    return new MockProvider();
  }

  return new GeminiProvider({
    apiKey: env.GEMINI_API_KEY.trim(),
    model: env.LLM_MODEL,
  });
}

export function createApp(options: CreateAppOptions = {}): AppInstance {
  const env = options.env ?? loadEnv();
  const logger = options.logger ?? createLogger(env.LOG_LEVEL);
  const provider = options.provider ?? resolveProvider(env);
  const historyRepo = options.historyRepo ?? new InMemoryHistoryRepository();
  const savedRepo = options.savedRepo ?? new InMemorySavedRepository();
  const feedbackRepo = options.feedbackRepo ?? new PersistentFeedbackRepository();
  const tokenVerifier =
    options.tokenVerifier ??
    new FirebaseTokenVerifier({ projectId: env.FIREBASE_PROJECT_ID });
  const tokenizer = new TokenizerService();
  const templateService = new TemplateService();

  const promptEngine = new PromptEngineService({
    provider,
    tokenizer,
    historyRepo,
    feedbackRepo,
    logger,
    timeoutMs: env.LLM_TIMEOUT_MS,
    maxConcurrent: env.MAX_CONCURRENT_LLM,
  });

  const multimodalService = new MultimodalService({
    apiKey: env.GEMINI_API_KEY.trim(),
    providerMode: env.LLM_PROVIDER,
    logger,
  });

  const interviewService = new InterviewService({
    apiKey: env.GEMINI_API_KEY.trim(),
    providerMode: env.LLM_PROVIDER,
    logger,
  });

  const canvasSuggestService = new CanvasSuggestService({
    apiKey: env.GEMINI_API_KEY.trim(),
    providerMode: env.LLM_PROVIDER,
    logger,
  });

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers (CSP & frameguard tuned so Vite preview iframe works cleanly)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      frameguard: false,
    })
  );

  // Strict CORS allowlist on API routes (also permits same-host Cloud Run origins)
  const allowedOrigins = new Set(env.corsOriginList);
  app.use(
    '/api',
    cors((req, callback) => {
      const originHeader = req.headers.origin;
      const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
      let allowOrigin = false;

      if (!origin) {
        allowOrigin = true;
      } else if (allowedOrigins.has(origin)) {
        allowOrigin = true;
      } else if (env.NODE_ENV !== 'production' && origin.startsWith('http://localhost:')) {
        allowOrigin = true;
      } else {
        try {
          const forwardedHost = req.headers['x-forwarded-host'];
          const rawHost = Array.isArray(forwardedHost)
            ? forwardedHost[0]
            : forwardedHost || req.headers.host;
          const reqHost = typeof rawHost === 'string' ? rawHost.split(',')[0].trim() : '';
          if (reqHost && new URL(origin).host === reqHost) {
            allowOrigin = true;
          }
        } catch {
          // Malformed Origin header
        }
      }

      callback(null, {
        origin: allowOrigin,
        methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: [
          'Content-Type',
          'Authorization',
          'Idempotency-Key',
          'X-Request-Id',
          'x-client-id',
        ],
        exposedHeaders: ['X-Request-Id', 'Retry-After', 'X-Server-Time'],
        maxAge: 600,
      });
    })
  );

  app.use('/api', requestIdMiddleware);
  app.use('/api', requestAbortMiddleware);

  // Structured request completion logging + server clock header for accurate client timestamps
  app.use('/api', (req, res, next) => {
    const start = Date.now();
    res.setHeader('X-Server-Time', String(start));
    res.on('finish', () => {
      logger.info(
        {
          requestId: req.requestId,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - start,
        },
        'API request completed'
      );
    });
    next();
  });

  // Scoped JSON body caps for base64 multimodal uploads; all other API routes keep strict 100kb cap
  app.use('/api/v1/prompts/transcribe', express.json({ limit: '12mb' }));
  app.use('/api/v1/prompts/analyze-image', express.json({ limit: '10mb' }));
  app.use('/api', express.json({ limit: '100kb' }));

  // Auth seam (always populates req.user.id)
  app.use('/api/v1', createAuthMiddleware(tokenVerifier));

  // Rate limits: 30/min on prompt generation endpoints, 120/min elsewhere
  const generateLimiter = createRateLimiter({
    limit: options.generateRateLimit ?? env.RATE_LIMIT_PER_MIN,
    message: 'Generation rate limit exceeded. Please wait before submitting again.',
  });
  const generalLimiter = createRateLimiter({
    limit: options.generalRateLimit ?? env.GENERAL_RATE_LIMIT_PER_MIN,
  });

  // Mount API v1 routes
  app.use(
    '/api/v1/health',
    generalLimiter,
    createHealthRouter({
      version: env.APP_VERSION,
      provider: provider.name,
    })
  );
  app.use('/api/v1/tokens', generalLimiter, createTokensRouter(tokenizer));
  app.use('/api/v1/templates', generalLimiter, createTemplatesRouter(templateService));
  app.use(
    '/api/v1/prompts',
    generateLimiter,
    createPromptsRouter({
      promptEngine,
      historyRepo,
      multimodalService,
      interviewService,
      canvasSuggestService,
      ssePingMs: options.ssePingMs,
    })
  );
  app.use(
    '/api/v1/history',
    generalLimiter,
    createHistoryRouter({
      historyRepo,
      tokenizer,
    })
  );
  app.use(
    '/api/v1/saved',
    generalLimiter,
    createSavedRouter({
      savedRepo,
      historyRepo,
    })
  );
  app.use(
    '/api/v1/feedback',
    generalLimiter,
    createFeedbackRouter({
      feedbackRepo,
    })
  );

  // Unmatched /api/* routes always return structured 404 JSON envelope
  app.use('/api', notFoundHandler);

  let errorHandlersAttached = false;
  const attachErrorHandlers = () => {
    if (errorHandlersAttached) return;
    errorHandlersAttached = true;
    if (options.standalone) {
      app.use(notFoundHandler);
    }
    app.use(createErrorHandler(logger));
  };

  if (options.standalone !== false) {
    attachErrorHandlers();
  }

  return {
    app,
    env,
    logger,
    provider,
    historyRepo,
    savedRepo,
    feedbackRepo,
    attachErrorHandlers,
  };
}
