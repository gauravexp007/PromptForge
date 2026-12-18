import type { Logger } from 'pino';
import { classifyPromptBlueprint } from '../engine/complexity.ts';
import { getAdaptiveTokenBudget } from '../engine/modes.ts';
import { postProcessPrompt } from '../engine/postProcess.ts';
import {
  ENGINE_SYSTEM_PROMPT,
  REFINE_SYSTEM_PROMPT,
  SHORTEN_SYSTEM_PROMPT,
} from '../engine/systemPrompt.ts';
import { getTargetPreset } from '../engine/targets.ts';
import type { LLMGenerateRequest, LLMProvider } from '../providers/llm.provider.ts';
import type { FeedbackRepository } from '../repositories/feedback.repository.ts';
import type { HistoryRepository } from '../repositories/history.repository.ts';
import type {
  CanvasArchitectureDTO,
  GeneratePromptResponse,
  ModeKey,
  TargetKey,
} from '../types/api.ts';
import { AppError, isAbortError } from '../utils/errors.ts';
import { createId } from '../utils/ids.ts';
import { withRetry } from '../utils/retry.ts';
import type { TokenizerService } from './tokenizer.service.ts';

interface IdempotencyEntry {
  response: GeneratePromptResponse;
  expiresAt: number;
}

export interface GenerateInput {
  userId: string;
  idea: string;
  target: TargetKey;
  mode: ModeKey;
  contextSummary?: string;
  canvasArchitecture?: CanvasArchitectureDTO;
  variationSeed?: number;
  idempotencyKey?: string;
  signal: AbortSignal;
}

export interface ShortenInput {
  userId: string;
  prompt: string;
  targetReductionPercent: number;
  target: TargetKey;
  mode: ModeKey;
  signal: AbortSignal;
}

export interface RefineInput {
  userId: string;
  promptId: string;
  idea: string;
  currentPrompt: string;
  instruction: string;
  target: TargetKey;
  mode: ModeKey;
  signal: AbortSignal;
}

export interface PromptEngineConfig {
  provider: LLMProvider;
  tokenizer: TokenizerService;
  historyRepo: HistoryRepository;
  feedbackRepo?: FeedbackRepository;
  logger: Logger;
  timeoutMs: number;
  maxConcurrent: number;
  idempotencyTtlMs?: number;
  maxIdempotencyEntries?: number;
}

export class PromptEngineService {
  private readonly provider: LLMProvider;
  private readonly tokenizer: TokenizerService;
  private readonly historyRepo: HistoryRepository;
  private readonly feedbackRepo?: FeedbackRepository;
  private readonly logger: Logger;
  private readonly timeoutMs: number;
  private readonly maxConcurrent: number;
  private readonly idempotencyTtlMs: number;
  private readonly maxIdempotencyEntries: number;

  private inFlight = 0;
  private readonly idempotencyCache = new Map<string, IdempotencyEntry>();

  constructor(config: PromptEngineConfig) {
    this.provider = config.provider;
    this.tokenizer = config.tokenizer;
    this.historyRepo = config.historyRepo;
    this.feedbackRepo = config.feedbackRepo;
    this.logger = config.logger;
    this.timeoutMs = config.timeoutMs;
    this.maxConcurrent = config.maxConcurrent;
    this.idempotencyTtlMs = config.idempotencyTtlMs ?? 60_000;
    this.maxIdempotencyEntries = config.maxIdempotencyEntries ?? 500;
  }

  public get providerName(): 'gemini' | 'mock' {
    return this.provider.name;
  }

  private getCachedIdempotent(cacheKey: string): GeneratePromptResponse | null {
    const entry = this.idempotencyCache.get(cacheKey);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.idempotencyCache.delete(cacheKey);
      return null;
    }
    // Refresh LRU order
    this.idempotencyCache.delete(cacheKey);
    this.idempotencyCache.set(cacheKey, entry);
    return entry.response;
  }

  private setCachedIdempotent(cacheKey: string, response: GeneratePromptResponse): void {
    if (this.idempotencyCache.size >= this.maxIdempotencyEntries) {
      const oldestKey = this.idempotencyCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.idempotencyCache.delete(oldestKey);
      }
    }
    this.idempotencyCache.set(cacheKey, {
      response,
      expiresAt: Date.now() + this.idempotencyTtlMs,
    });
  }

  private acquireSlot(): void {
    if (this.inFlight >= this.maxConcurrent) {
      throw new AppError({
        statusCode: 429,
        code: 'RATE_LIMITED',
        message: 'Too many concurrent prompt generations in flight. Please retry shortly.',
        retryAfterSeconds: 5,
      });
    }
    this.inFlight += 1;
  }

  private releaseSlot(): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
  }

  private createMergedAbortController(clientSignal: AbortSignal): {
    controller: AbortController;
    didTimeout: () => boolean;
    cleanup: () => void;
  } {
    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new DOMException('LLM request timed out', 'AbortError'));
    }, this.timeoutMs);
    timer.unref?.();

    const onClientAbort = () => {
      controller.abort(clientSignal.reason ?? new DOMException('Client disconnected', 'AbortError'));
    };

    if (clientSignal.aborted) {
      onClientAbort();
    } else {
      clientSignal.addEventListener('abort', onClientAbort, { once: true });
    }

    return {
      controller,
      didTimeout: () => timedOut,
      cleanup: () => {
        clearTimeout(timer);
        clientSignal.removeEventListener('abort', onClientAbort);
      },
    };
  }

  private async loadFeedbackDirective(
    userId: string,
    target: TargetKey
  ): Promise<{ directive: string; preferTighter: boolean; preferMoreComplete: boolean }> {
    if (!this.feedbackRepo) {
      return { directive: '', preferTighter: false, preferMoreComplete: false };
    }
    try {
      const profile = await this.feedbackRepo.buildPreferenceProfile(userId, target);
      return {
        directive: profile.directive,
        preferTighter: profile.preferTighter,
        preferMoreComplete: profile.preferMoreComplete,
      };
    } catch (err) {
      this.logger.warn({ err, userId }, 'Failed to load user feedback training profile');
      return { directive: '', preferTighter: false, preferMoreComplete: false };
    }
  }

  private buildGenerateRequest(input: {
    idea: string;
    target: TargetKey;
    mode: ModeKey;
    contextSummary?: string;
    variationSeed?: number;
    feedbackDirective?: string;
    preferTighter?: boolean;
    preferMoreComplete?: boolean;
    operation: 'generate' | 'regenerate';
  }): { llmReq: LLMGenerateRequest; hardCeiling: number } {
    const targetPreset = getTargetPreset(input.target);
    const blueprint = classifyPromptBlueprint(input.idea, input.target, input.variationSeed);
    const ideaWordCount = input.idea.trim().split(/\s+/).filter(Boolean).length;
    const budget = getAdaptiveTokenBudget(input.mode, blueprint.complexity, ideaWordCount);

    const adjustedCeiling = input.preferTighter
      ? Math.max(260, Math.round(budget.hardCeiling * 0.85))
      : input.preferMoreComplete
        ? Math.round(budget.hardCeiling * 1.12)
        : budget.hardCeiling;

    const systemInstruction = [
      ENGINE_SYSTEM_PROMPT,
      '',
      `SELECTED TARGET: ${targetPreset.label.toUpperCase()}`,
      targetPreset.focusDirective,
      `TARGET KEY MODULES: ${targetPreset.keyModules.join(' | ')}.`,
      targetPreset.efficiencyRules,
      `DEFAULT STACK: ${targetPreset.defaultStack}.`,
      '',
      blueprint.structureDirective,
      budget.directive,
      input.feedbackDirective ? `\n${input.feedbackDirective}` : '',
      input.variationSeed !== undefined
        ? `VARIATION SEED: ${input.variationSeed} (use a fresh phrasing angle and layout details while preserving complete whole-product build precision).`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const userPrompt = [
      `USER IDEA:\n${input.idea}`,
      input.contextSummary ? `\nATTACHED CONTEXT:\n${input.contextSummary}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    return {
      hardCeiling: adjustedCeiling,
      llmReq: {
        systemInstruction,
        userPrompt,
        target: input.target,
        mode: input.mode,
        operation: input.operation,
        variationSeed: input.variationSeed,
        rawIdea: input.idea,
      },
    };
  }

  private buildShortenRequest(input: ShortenInput): LLMGenerateRequest {
    const currentTokens = this.tokenizer.count(input.prompt);
    const targetTokens = Math.max(
      40,
      Math.round(currentTokens * (1 - input.targetReductionPercent / 100))
    );

    const systemInstruction = [
      SHORTEN_SYSTEM_PROMPT,
      `TARGET REDUCTION: ~${input.targetReductionPercent}% (aim for <= ${targetTokens} tokens).`,
      'Preserve every critical build requirement, target architecture, stack choice, and constraint.',
    ].join('\n');

    return {
      systemInstruction,
      userPrompt: `EXISTING PROMPT:\n${input.prompt}`,
      target: input.target,
      mode: input.mode,
      operation: 'shorten',
      targetReductionPercent: input.targetReductionPercent,
      rawIdea: input.prompt,
    };
  }

  private buildRefineRequest(
    input: RefineInput,
    feedbackDirective = ''
  ): { llmReq: LLMGenerateRequest; hardCeiling: number } {
    const targetPreset = getTargetPreset(input.target);
    const combinedIdea = `${input.idea}\n${input.instruction}`;
    const blueprint = classifyPromptBlueprint(combinedIdea, input.target);
    const ideaWordCount = combinedIdea.trim().split(/\s+/).filter(Boolean).length;
    const budget = getAdaptiveTokenBudget(input.mode, blueprint.complexity, ideaWordCount);

    const systemInstruction = [
      REFINE_SYSTEM_PROMPT,
      '',
      'Preserve the existing section format and heading style of CURRENT PROMPT while cleanly incorporating the follow-up add-on across all affected sections.',
      `SELECTED TARGET: ${targetPreset.label.toUpperCase()}`,
      budget.directive,
      targetPreset.focusDirective,
      targetPreset.efficiencyRules,
      `DEFAULT STACK: ${targetPreset.defaultStack}.`,
      feedbackDirective ? `\n${feedbackDirective}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const userPrompt = [
      `ORIGINAL IDEA:\n${input.idea}`,
      `\nCURRENT PROMPT:\n${input.currentPrompt}`,
      `\nUSER FOLLOW-UP / ADD-ON:\n${input.instruction}`,
    ].join('\n');

    return {
      hardCeiling: Math.max(budget.hardCeiling, this.tokenizer.count(input.currentPrompt) + 450),
      llmReq: {
        systemInstruction,
        userPrompt,
        target: input.target,
        mode: input.mode,
        operation: 'refine',
        rawIdea: input.currentPrompt,
        followUpInstruction: input.instruction,
      },
    };
  }

  private computeSavingsPercent(
    idea: string,
    outputTokens: number,
    mode: ModeKey,
    promptText = ''
  ): number {
    if (outputTokens <= 0) return 0;

    // Estimate how many tokens an equivalent verbose conversational whole-website spec would take
    // compared to our keyword-compressed telegraphic engineering notation ("|", "->", Key: val).
    const lines = promptText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const headerLines = lines.filter((l) =>
      /^[A-Z][A-Za-z0-9 &/—–,-]{2,54}:/.test(l)
    ).length;
    const bulletLines = lines.filter((l) => /^([-*]|\d+\.)\s+/.test(l)).length;
    const pipeDelimiters = (promptText.match(/\|/g) ?? []).length;
    const flowArrows = (promptText.match(/->|→/g) ?? []).length;
    const compactTuples = (promptText.match(/[A-Za-z0-9_-]+\([^)]{3,60}\)/g) ?? []).length;
    const ideaTokens = Math.max(4, this.tokenizer.count(idea));

    const prosePerHeader = mode === 'concise' ? 20 : mode === 'balanced' ? 16 : 13;
    const prosePerBullet = mode === 'concise' ? 12 : mode === 'balanced' ? 9.5 : 7.5;
    const keywordCompressionSavings =
      pipeDelimiters * 4.2 + flowArrows * 5.5 + compactTuples * 4.8;
    const baseIntroWrapper = mode === 'concise' ? 62 : mode === 'balanced' ? 74 : 84;

    const structuralOverhead =
      lines.length > 0
        ? baseIntroWrapper +
          headerLines * prosePerHeader +
          bulletLines * prosePerBullet +
          keywordCompressionSavings +
          ideaTokens * 0.45
        : baseIntroWrapper + ideaTokens * 1.15;

    const modeMultiplier = mode === 'concise' ? 1.28 : mode === 'balanced' ? 1.18 : 1.12;
    const verboseEquivalentTokens = outputTokens * modeMultiplier + structuralOverhead;

    const rawPct = ((verboseEquivalentTokens - outputTokens) / verboseEquivalentTokens) * 100;
    const clamped = Math.max(12.5, Math.min(82.5, rawPct));
    return Math.round(clamped * 10) / 10;
  }

  private computeShortenSavingsPercent(sourceTokens: number, outputTokens: number): number {
    if (sourceTokens <= 0) return 0;
    const rawPct = ((sourceTokens - outputTokens) / sourceTokens) * 100;
    const clamped = Math.max(0, Math.min(95, rawPct));
    return Math.round(clamped * 10) / 10;
  }

  private async recordHistory(
    userId: string,
    idea: string,
    response: GeneratePromptResponse
  ): Promise<void> {
    try {
      await this.historyRepo.create(userId, {
        id: response.id,
        userId,
        idea,
        prompt: response.prompt,
        target: response.meta.target,
        mode: response.meta.mode,
        tokens: response.tokens,
        model: response.meta.model,
        latencyMs: response.meta.latencyMs,
        createdAt: new Date().toISOString(),
        ...(response.canvasArchitecture
          ? { canvasArchitecture: response.canvasArchitecture }
          : {}),
      });
    } catch (err) {
      this.logger.warn({ err, userId, promptId: response.id }, 'Failed to record history entry');
    }
  }

  /**
   * Streams from the upstream provider and guarantees transparent recovery if the
   * upstream SSE/chunked stream drops before or mid-response. Unless the client
   * explicitly disconnected or timed out, falls back automatically to non-streaming
   * `provider.generate` (which retries across models) and resets partial chunks cleanly.
   */
  private async streamWithRecovery(
    llmReq: LLMGenerateRequest,
    options: {
      clientSignal: AbortSignal;
      controller: AbortController;
      callbacks: {
        onDelta: (text: string) => void;
        onReset?: () => void;
      };
      contextLabel: string;
    }
  ): Promise<string> {
    const { clientSignal, controller, callbacks, contextLabel } = options;
    let accumulated = '';
    let emittedAny = false;

    try {
      const streamOutput = await withRetry(
        async () => {
          accumulated = '';
          emittedAny = false;
          for await (const chunk of this.provider.stream(llmReq, controller.signal)) {
            if (controller.signal.aborted) {
              throw controller.signal.reason ?? new DOMException('Aborted', 'AbortError');
            }
            accumulated += chunk;
            emittedAny = true;
            callbacks.onDelta(chunk);
          }
          if (!accumulated.trim()) {
            throw new AppError({
              statusCode: 502,
              code: 'UPSTREAM_ERROR',
              message: 'Upstream stream finished with an empty response.',
            });
          }
          return accumulated;
        },
        {
          maxRetries: 1,
          baseDelayMs: 250,
          signal: controller.signal,
          shouldRetry: (err) => {
            if (emittedAny || clientSignal.aborted || controller.signal.aborted) {
              return false;
            }
            if (err instanceof AppError && (err.code === 'VALIDATION_ERROR' || err.code === 'UNAUTHORIZED')) {
              return false;
            }
            return true;
          },
          onRetry: (attempt, delayMs, err) => {
            this.logger.warn({ attempt, delayMs, err, contextLabel }, 'Retrying LLM stream connection');
          },
        }
      );

      return streamOutput;
    } catch (streamErr) {
      // Never recover if the user explicitly cancelled the request
      if (clientSignal.aborted) {
        throw streamErr;
      }

      this.logger.warn(
        { err: streamErr, emittedAny, accumulatedChars: accumulated.length, contextLabel },
        'Upstream stream interrupted; recovering automatically via resilient fallback generation'
      );

      // Give fallback its own fresh safety window if the stream controller was aborted by an upstream timeout
      const fallbackController = new AbortController();
      const onClientAbort = () => {
        fallbackController.abort(
          clientSignal.reason ?? new DOMException('Client disconnected', 'AbortError')
        );
      };
      clientSignal.addEventListener('abort', onClientAbort, { once: true });
      const fallbackTimer = setTimeout(() => {
        fallbackController.abort(new DOMException('Fallback generation timed out', 'AbortError'));
      }, Math.min(this.timeoutMs, 45_000));
      fallbackTimer.unref?.();

      try {
        const recovered = await withRetry(
          () => this.provider.generate(llmReq, fallbackController.signal),
          {
            maxRetries: 2,
            baseDelayMs: 300,
            signal: fallbackController.signal,
            onRetry: (attempt, delayMs, err) => {
              this.logger.warn(
                { attempt, delayMs, err, contextLabel },
                'Retrying fallback non-stream generation'
              );
            },
          }
        );

        if (emittedAny) {
          callbacks.onReset?.();
        }
        callbacks.onDelta(recovered);
        return recovered;
      } catch (fallbackErr) {
        // Last-resort safeguard: if we already streamed a substantial usable prompt before EOF drop, preserve it
        if (accumulated.trim().length >= 180) {
          this.logger.warn(
            { err: fallbackErr, accumulatedChars: accumulated.length, contextLabel },
            'Fallback failed after substantial streamed output; finalizing accumulated prompt'
          );
          return accumulated;
        }
        throw fallbackErr;
      } finally {
        clearTimeout(fallbackTimer);
        clientSignal.removeEventListener('abort', onClientAbort);
      }
    }
  }

  public async generate(input: GenerateInput): Promise<GeneratePromptResponse> {
    const cacheKey = input.idempotencyKey ? `${input.userId}:${input.idempotencyKey}` : null;
    if (cacheKey) {
      const cached = this.getCachedIdempotent(cacheKey);
      if (cached) {
        return cached;
      }
    }

    const startedAt = Date.now();
    this.acquireSlot();
    const { controller, didTimeout, cleanup } = this.createMergedAbortController(input.signal);

    try {
      const feedback = await this.loadFeedbackDirective(input.userId, input.target);
      const { llmReq, hardCeiling } = this.buildGenerateRequest({
        idea: input.idea,
        target: input.target,
        mode: input.mode,
        contextSummary: input.contextSummary,
        variationSeed: input.variationSeed,
        feedbackDirective: feedback.directive,
        preferTighter: feedback.preferTighter,
        preferMoreComplete: feedback.preferMoreComplete,
        operation: input.variationSeed !== undefined ? 'regenerate' : 'generate',
      });

      const rawOutput = await withRetry(() => this.provider.generate(llmReq, controller.signal), {
        maxRetries: 2,
        baseDelayMs: 250,
        signal: controller.signal,
        onRetry: (attempt, delayMs, err) => {
          this.logger.warn({ attempt, delayMs, err }, 'Retrying LLM generation call');
        },
      });

      const prompt = postProcessPrompt(rawOutput, {
        mode: input.mode,
        countTokens: (t) => this.tokenizer.count(t),
        maxTokensOverride: hardCeiling,
      });

      const inputTokens = this.tokenizer.count(input.idea);
      const outputTokens = this.tokenizer.count(prompt);
      const savedPercent = this.computeSavingsPercent(input.idea, outputTokens, input.mode, prompt);

      const response: GeneratePromptResponse = {
        id: createId('prm'),
        prompt,
        tokens: {
          input: inputTokens,
          output: outputTokens,
          savedPercent,
        },
        meta: {
          target: input.target,
          mode: input.mode,
          model: this.provider.model,
          latencyMs: Math.max(1, Date.now() - startedAt),
        },
        ...(input.canvasArchitecture ? { canvasArchitecture: input.canvasArchitecture } : {}),
      };

      if (cacheKey) {
        this.setCachedIdempotent(cacheKey, response);
      }

      await this.recordHistory(input.userId, input.idea, response);
      return response;
    } catch (err) {
      if (didTimeout()) {
        throw new AppError({
          statusCode: 504,
          code: 'UPSTREAM_TIMEOUT',
          message: 'Prompt generation timed out before completing.',
          cause: err,
        });
      }
      if (isAbortError(err)) {
        throw err;
      }
      if (err instanceof AppError) {
        throw err;
      }
      throw new AppError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message: 'Prompt generation failed due to an upstream provider error.',
        cause: err,
      });
    } finally {
      cleanup();
      this.releaseSlot();
    }
  }

  public async generateStream(
    input: GenerateInput,
    callbacks: {
      onStart: (id: string) => void;
      onDelta: (text: string) => void;
      onReset?: () => void;
    }
  ): Promise<GeneratePromptResponse> {
    const cacheKey = input.idempotencyKey ? `${input.userId}:${input.idempotencyKey}` : null;
    if (cacheKey) {
      const cached = this.getCachedIdempotent(cacheKey);
      if (cached) {
        callbacks.onStart(cached.id);
        callbacks.onDelta(cached.prompt);
        return cached;
      }
    }

    const startedAt = Date.now();
    const id = createId('prm');
    this.acquireSlot();
    const { controller, didTimeout, cleanup } = this.createMergedAbortController(input.signal);

    try {
      const feedback = await this.loadFeedbackDirective(input.userId, input.target);
      const { llmReq, hardCeiling } = this.buildGenerateRequest({
        idea: input.idea,
        target: input.target,
        mode: input.mode,
        contextSummary: input.contextSummary,
        variationSeed: input.variationSeed,
        feedbackDirective: feedback.directive,
        preferTighter: feedback.preferTighter,
        preferMoreComplete: feedback.preferMoreComplete,
        operation: input.variationSeed !== undefined ? 'regenerate' : 'generate',
      });

      callbacks.onStart(id);

      const rawOutput = await this.streamWithRecovery(llmReq, {
        clientSignal: input.signal,
        controller,
        callbacks,
        contextLabel: 'generate',
      });

      const prompt = postProcessPrompt(rawOutput, {
        mode: input.mode,
        countTokens: (t) => this.tokenizer.count(t),
        maxTokensOverride: hardCeiling,
      });

      const inputTokens = this.tokenizer.count(input.idea);
      const outputTokens = this.tokenizer.count(prompt);
      const savedPercent = this.computeSavingsPercent(input.idea, outputTokens, input.mode, prompt);

      const response: GeneratePromptResponse = {
        id,
        prompt,
        tokens: {
          input: inputTokens,
          output: outputTokens,
          savedPercent,
        },
        meta: {
          target: input.target,
          mode: input.mode,
          model: this.provider.model,
          latencyMs: Math.max(1, Date.now() - startedAt),
        },
        ...(input.canvasArchitecture ? { canvasArchitecture: input.canvasArchitecture } : {}),
      };

      if (cacheKey) {
        this.setCachedIdempotent(cacheKey, response);
      }

      await this.recordHistory(input.userId, input.idea, response);
      return response;
    } catch (err) {
      if (didTimeout()) {
        throw new AppError({
          statusCode: 504,
          code: 'UPSTREAM_TIMEOUT',
          message: 'Streaming prompt generation timed out.',
          cause: err,
        });
      }
      if (isAbortError(err)) {
        throw err;
      }
      if (err instanceof AppError) {
        throw err;
      }
      throw new AppError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message: 'Streaming prompt generation failed.',
        cause: err,
      });
    } finally {
      cleanup();
      this.releaseSlot();
    }
  }

  public async shorten(input: ShortenInput): Promise<GeneratePromptResponse> {
    const startedAt = Date.now();
    this.acquireSlot();
    const { controller, didTimeout, cleanup } = this.createMergedAbortController(input.signal);

    try {
      const sourceTokens = this.tokenizer.count(input.prompt);
      const maxTokensTarget = Math.max(
        32,
        Math.round(sourceTokens * (1 - input.targetReductionPercent / 100))
      );

      const llmReq = this.buildShortenRequest(input);
      const rawOutput = await withRetry(() => this.provider.generate(llmReq, controller.signal), {
        maxRetries: 2,
        baseDelayMs: 250,
        signal: controller.signal,
      });

      const prompt = postProcessPrompt(rawOutput, {
        mode: input.mode,
        countTokens: (t) => this.tokenizer.count(t),
        maxTokensOverride: Math.max(maxTokensTarget + 24, 48),
      });

      const outputTokens = this.tokenizer.count(prompt);
      const savedPercent = this.computeShortenSavingsPercent(sourceTokens, outputTokens);

      const response: GeneratePromptResponse = {
        id: createId('prm'),
        prompt,
        tokens: {
          input: sourceTokens,
          output: outputTokens,
          savedPercent,
        },
        meta: {
          target: input.target,
          mode: input.mode,
          model: this.provider.model,
          latencyMs: Math.max(1, Date.now() - startedAt),
        },
      };

      await this.recordHistory(input.userId, input.prompt.slice(0, 4000), response);
      return response;
    } catch (err) {
      if (didTimeout()) {
        throw new AppError({
          statusCode: 504,
          code: 'UPSTREAM_TIMEOUT',
          message: 'Shorten request timed out.',
          cause: err,
        });
      }
      if (isAbortError(err)) throw err;
      if (err instanceof AppError) throw err;
      throw new AppError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message: 'Failed to shorten prompt.',
        cause: err,
      });
    } finally {
      cleanup();
      this.releaseSlot();
    }
  }

  public async shortenStream(
    input: ShortenInput,
    callbacks: {
      onStart: (id: string) => void;
      onDelta: (text: string) => void;
      onReset?: () => void;
    }
  ): Promise<GeneratePromptResponse> {
    const startedAt = Date.now();
    const id = createId('prm');
    this.acquireSlot();
    const { controller, didTimeout, cleanup } = this.createMergedAbortController(input.signal);

    try {
      const sourceTokens = this.tokenizer.count(input.prompt);
      const maxTokensTarget = Math.max(
        32,
        Math.round(sourceTokens * (1 - input.targetReductionPercent / 100))
      );

      const llmReq = this.buildShortenRequest(input);
      callbacks.onStart(id);

      const rawOutput = await this.streamWithRecovery(llmReq, {
        clientSignal: input.signal,
        controller,
        callbacks,
        contextLabel: 'shorten',
      });

      const prompt = postProcessPrompt(rawOutput, {
        mode: input.mode,
        countTokens: (t) => this.tokenizer.count(t),
        maxTokensOverride: Math.max(maxTokensTarget + 24, 48),
      });

      const outputTokens = this.tokenizer.count(prompt);
      const savedPercent = this.computeShortenSavingsPercent(sourceTokens, outputTokens);

      const response: GeneratePromptResponse = {
        id,
        prompt,
        tokens: {
          input: sourceTokens,
          output: outputTokens,
          savedPercent,
        },
        meta: {
          target: input.target,
          mode: input.mode,
          model: this.provider.model,
          latencyMs: Math.max(1, Date.now() - startedAt),
        },
      };

      await this.recordHistory(input.userId, input.prompt.slice(0, 4000), response);
      return response;
    } catch (err) {
      if (didTimeout()) {
        throw new AppError({
          statusCode: 504,
          code: 'UPSTREAM_TIMEOUT',
          message: 'Streaming shorten request timed out.',
          cause: err,
        });
      }
      if (isAbortError(err)) throw err;
      if (err instanceof AppError) throw err;
      throw new AppError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message: 'Failed to shorten prompt.',
        cause: err,
      });
    } finally {
      cleanup();
      this.releaseSlot();
    }
  }

  private async recordRefinementTurn(
    input: RefineInput,
    response: GeneratePromptResponse
  ): Promise<void> {
    try {
      const turn = {
        id: createId('trn'),
        instruction: input.instruction,
        prompt: response.prompt,
        tokens: response.tokens,
        model: response.meta.model,
        latencyMs: response.meta.latencyMs,
        createdAt: new Date().toISOString(),
      };
      const updated = await this.historyRepo.appendTurn(input.userId, input.promptId, turn);
      if (!updated) {
        // Fallback if the prompt wasn't in memory (e.g. opened from a standalone saved item)
        await this.historyRepo.create(input.userId, {
          id: input.promptId,
          userId: input.userId,
          idea: input.idea,
          prompt: response.prompt,
          target: response.meta.target,
          mode: response.meta.mode,
          tokens: response.tokens,
          model: response.meta.model,
          latencyMs: response.meta.latencyMs,
          createdAt: new Date().toISOString(),
          turns: [
            {
              id: `${input.promptId}_t1`,
              instruction: input.idea,
              prompt: input.currentPrompt,
              tokens: {
                input: this.tokenizer.count(input.idea),
                output: this.tokenizer.count(input.currentPrompt),
                savedPercent: this.computeSavingsPercent(
                  input.idea,
                  this.tokenizer.count(input.currentPrompt),
                  input.mode,
                  input.currentPrompt
                ),
              },
              model: response.meta.model,
              latencyMs: 0,
              createdAt: new Date().toISOString(),
            },
            turn,
          ],
        });
      }
    } catch (err) {
      this.logger.warn(
        { err, userId: input.userId, promptId: input.promptId },
        'Failed to record refinement turn'
      );
    }
  }

  public async refine(input: RefineInput): Promise<GeneratePromptResponse> {
    const startedAt = Date.now();
    this.acquireSlot();
    const { controller, didTimeout, cleanup } = this.createMergedAbortController(input.signal);

    try {
      const feedback = await this.loadFeedbackDirective(input.userId, input.target);
      const { llmReq, hardCeiling } = this.buildRefineRequest(input, feedback.directive);
      const rawOutput = await withRetry(() => this.provider.generate(llmReq, controller.signal), {
        maxRetries: 2,
        baseDelayMs: 250,
        signal: controller.signal,
        onRetry: (attempt, delayMs, err) => {
          this.logger.warn({ attempt, delayMs, err }, 'Retrying LLM refine call');
        },
      });

      const prompt = postProcessPrompt(rawOutput, {
        mode: input.mode,
        countTokens: (t) => this.tokenizer.count(t),
        maxTokensOverride: hardCeiling,
      });

      const combinedIdea = `${input.idea}\n${input.instruction}`;
      const inputTokens = this.tokenizer.count(input.instruction);
      const outputTokens = this.tokenizer.count(prompt);
      const savedPercent = this.computeSavingsPercent(combinedIdea, outputTokens, input.mode, prompt);

      const response: GeneratePromptResponse = {
        id: input.promptId,
        prompt,
        tokens: {
          input: inputTokens,
          output: outputTokens,
          savedPercent,
        },
        meta: {
          target: input.target,
          mode: input.mode,
          model: this.provider.model,
          latencyMs: Math.max(1, Date.now() - startedAt),
        },
      };

      await this.recordRefinementTurn(input, response);
      return response;
    } catch (err) {
      if (didTimeout()) {
        throw new AppError({
          statusCode: 504,
          code: 'UPSTREAM_TIMEOUT',
          message: 'Follow-up update timed out before completing.',
          cause: err,
        });
      }
      if (isAbortError(err)) throw err;
      if (err instanceof AppError) throw err;
      throw new AppError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message: 'Failed to update prompt with follow-up add-on.',
        cause: err,
      });
    } finally {
      cleanup();
      this.releaseSlot();
    }
  }

  public async refineStream(
    input: RefineInput,
    callbacks: {
      onStart: (id: string) => void;
      onDelta: (text: string) => void;
      onReset?: () => void;
    }
  ): Promise<GeneratePromptResponse> {
    const startedAt = Date.now();
    this.acquireSlot();
    const { controller, didTimeout, cleanup } = this.createMergedAbortController(input.signal);

    try {
      const feedback = await this.loadFeedbackDirective(input.userId, input.target);
      const { llmReq, hardCeiling } = this.buildRefineRequest(input, feedback.directive);
      callbacks.onStart(input.promptId);

      const rawOutput = await this.streamWithRecovery(llmReq, {
        clientSignal: input.signal,
        controller,
        callbacks,
        contextLabel: 'refine',
      });

      const prompt = postProcessPrompt(rawOutput, {
        mode: input.mode,
        countTokens: (t) => this.tokenizer.count(t),
        maxTokensOverride: hardCeiling,
      });

      const combinedIdea = `${input.idea}\n${input.instruction}`;
      const inputTokens = this.tokenizer.count(input.instruction);
      const outputTokens = this.tokenizer.count(prompt);
      const savedPercent = this.computeSavingsPercent(combinedIdea, outputTokens, input.mode, prompt);

      const response: GeneratePromptResponse = {
        id: input.promptId,
        prompt,
        tokens: {
          input: inputTokens,
          output: outputTokens,
          savedPercent,
        },
        meta: {
          target: input.target,
          mode: input.mode,
          model: this.provider.model,
          latencyMs: Math.max(1, Date.now() - startedAt),
        },
      };

      await this.recordRefinementTurn(input, response);
      return response;
    } catch (err) {
      if (didTimeout()) {
        throw new AppError({
          statusCode: 504,
          code: 'UPSTREAM_TIMEOUT',
          message: 'Streaming follow-up update timed out.',
          cause: err,
        });
      }
      if (isAbortError(err)) throw err;
      if (err instanceof AppError) throw err;
      throw new AppError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message: 'Streaming follow-up update failed.',
        cause: err,
      });
    } finally {
      cleanup();
      this.releaseSlot();
    }
  }
}
