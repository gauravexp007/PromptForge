import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { AppError, extractStatusCode, isAbortError } from '../utils/errors.ts';
import type { LLMGenerateRequest, LLMProvider } from './llm.provider.ts';

function mapGeminiError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (isAbortError(err)) {
    return new AppError({
      statusCode: 504,
      code: 'UPSTREAM_TIMEOUT',
      message: 'The prompt generation request timed out or was cancelled.',
      cause: err,
    });
  }

  const status = extractStatusCode(err);
  if (status === 429) {
    return new AppError({
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: 'Gemini API quota or rate limit reached. Please retry shortly or check your API key tier in Settings > Secrets.',
      retryAfterSeconds: 5,
      cause: err,
    });
  }

  const rawMessage = err instanceof Error ? err.message : '';
  if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage)) {
    return new AppError({
      statusCode: 502,
      code: 'UPSTREAM_ERROR',
      message: 'Gemini API key is missing or invalid. Please check GEMINI_API_KEY in Settings > Secrets.',
      cause: err,
    });
  }

  if (status === 408 || status === 504) {
    return new AppError({
      statusCode: 504,
      code: 'UPSTREAM_TIMEOUT',
      message: 'Upstream model timed out before completing the response.',
      cause: err,
    });
  }

  if (status === 503 || /UNAVAILABLE|high demand|overloaded/i.test(rawMessage)) {
    return new AppError({
      statusCode: 503,
      code: 'UPSTREAM_ERROR',
      message: 'Gemini is temporarily experiencing high demand. Please retry in a few seconds.',
      retryAfterSeconds: 3,
      cause: err,
    });
  }

  if (status === 404 || /NOT_FOUND/i.test(rawMessage)) {
    return new AppError({
      statusCode: 502,
      code: 'UPSTREAM_ERROR',
      message: 'Configured Gemini model is unavailable. Please retry.',
      cause: err,
    });
  }

  return new AppError({
    statusCode: 502,
    code: 'UPSTREAM_ERROR',
    message: 'Upstream model failed to generate the prompt.',
    cause: err,
  });
}

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    };

    signal.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    timer.unref?.();
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

const PRIMARY_LITE_MODEL = 'gemini-3.5-flash-lite';
const SECONDARY_FLASH_MODEL = 'gemini-4-hydrogen';
const FIRST_TOKEN_TIMEOUT_MS = 18_000;
const CHUNK_IDLE_TIMEOUT_MS = 22_000;
const RETRY_DELAYS_MS = [350, 900];

export class GeminiProvider implements LLMProvider {
  public readonly name = 'gemini' as const;
  public readonly model: string;
  private readonly ai: GoogleGenAI;

  private readonly apiKey: string;

  constructor(options: { apiKey: string; model: string }) {
    this.model = options.model;
    this.apiKey = options.apiKey;
    this.ai = new GoogleGenAI({
      apiKey: options.apiKey || undefined,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  private assertConfigured(): void {
    const key = this.apiKey || process.env.GEMINI_API_KEY?.trim() || '';
    if (!key || key === 'MY_GEMINI_API_KEY') {
      throw new AppError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message: 'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.',
      });
    }
  }

  private getCandidateModels(): string[] {
    const ordered = [this.model, PRIMARY_LITE_MODEL, SECONDARY_FLASH_MODEL];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const candidate of ordered) {
      if (candidate && !seen.has(candidate)) {
        seen.add(candidate);
        result.push(candidate);
      }
    }
    return result;
  }

  private buildConfig(model: string, req: LLMGenerateRequest, signal: AbortSignal) {
    const isFlashLite = model.includes('flash-lite');
    const isGemini4 = model.startsWith('gemini-4-');

    return {
      systemInstruction: req.systemInstruction,
      abortSignal: signal,
      ...(req.variationSeed !== undefined ? { seed: req.variationSeed } : {}),
      ...(isFlashLite
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } }
        : isGemini4
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
    };
  }

  private isAuthError(err: unknown): boolean {
    const status = extractStatusCode(err);
    const rawMessage = err instanceof Error ? err.message : '';
    return status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage);
  }

  private isRetryableError(err: unknown, parentSignal: AbortSignal): boolean {
    if (parentSignal.aborted || this.isAuthError(err)) {
      return false;
    }
    const status = extractStatusCode(err);
    const rawMessage = err instanceof Error ? err.message : '';
    return (
      isAbortError(err) ||
      status === 404 ||
      status === 408 ||
      status === 429 ||
      status === 500 ||
      status === 502 ||
      status === 503 ||
      status === 504 ||
      /UNAVAILABLE|DEADLINE_EXCEEDED|INTERNAL|RESOURCE_EXHAUSTED|NOT_FOUND|ECONNRESET|ETIMEDOUT|UND_ERR|fetch failed|socket|terminated|network|premature close|closed/i.test(
        rawMessage
      )
    );
  }

  private createScopedController(parentSignal: AbortSignal, timeoutMs: number): {
    controller: AbortController;
    cancelTimeout: () => void;
    cleanup: () => void;
  } {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      timer = null;
      controller.abort(new DOMException('Model first-token timeout', 'AbortError'));
    }, timeoutMs);
    timer.unref?.();

    const onParentAbort = () => {
      controller.abort(parentSignal.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    if (parentSignal.aborted) {
      onParentAbort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }

    const cancelTimeout = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    return {
      controller,
      cancelTimeout,
      cleanup: () => {
        cancelTimeout();
        parentSignal.removeEventListener('abort', onParentAbort);
      },
    };
  }

  private async generateWithModel(
    model: string,
    req: LLMGenerateRequest,
    signal: AbortSignal
  ): Promise<string> {
    const response = await raceWithAbort(
      this.ai.models.generateContent({
        model,
        contents: req.userPrompt,
        config: this.buildConfig(model, req, signal),
      }),
      signal
    );

    const text = (response.text ?? '').trim();
    if (!text) {
      throw new AppError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message: 'Upstream model returned an empty response.',
      });
    }
    return text;
  }

  private async *streamWithModel(
    model: string,
    req: LLMGenerateRequest,
    signal: AbortSignal
  ): AsyncIterable<string> {
    const responseStream = await raceWithAbort(
      this.ai.models.generateContentStream({
        model,
        contents: req.userPrompt,
        config: this.buildConfig(model, req, signal),
      }),
      signal
    );

    const iterator = responseStream[Symbol.asyncIterator]();
    while (true) {
      let chunkTimer: ReturnType<typeof setTimeout> | null = null;
      const idlePromise = new Promise<never>((_, reject) => {
        chunkTimer = setTimeout(() => {
          reject(new DOMException('Upstream stream chunk idle timeout', 'AbortError'));
        }, CHUNK_IDLE_TIMEOUT_MS);
        chunkTimer.unref?.();
      });

      try {
        const next = await Promise.race([raceWithAbort(iterator.next(), signal), idlePromise]);
        if (next.done) break;
        const text = next.value?.text ?? '';
        if (text) {
          yield text;
        }
      } finally {
        if (chunkTimer !== null) {
          clearTimeout(chunkTimer);
        }
      }
    }
  }

  async generate(req: LLMGenerateRequest, signal: AbortSignal): Promise<string> {
    this.assertConfigured();
    const candidates = this.getCandidateModels();
    let lastError: unknown;

    try {
      for (let mIdx = 0; mIdx < candidates.length; mIdx += 1) {
        const candidateModel = candidates[mIdx];
        const isLastModel = mIdx === candidates.length - 1;
        const maxAttempts = isLastModel ? 1 : 2;

        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
          const scoped = isLastModel
            ? null
            : this.createScopedController(signal, FIRST_TOKEN_TIMEOUT_MS);
          const attemptSignal = scoped ? scoped.controller.signal : signal;

          try {
            const text = await this.generateWithModel(candidateModel, req, attemptSignal);
            scoped?.cleanup();
            return text;
          } catch (err) {
            scoped?.cleanup();
            lastError = err;

            if (!this.isRetryableError(err, signal)) {
              throw err;
            }

            const status = extractStatusCode(err);
            // Immediately move to next model on 404 or timeout instead of retrying the same model
            if (status === 404 || isAbortError(err)) {
              break;
            }

            if (attempt + 1 < maxAttempts) {
              const delay = RETRY_DELAYS_MS[attempt] ?? 700;
              await sleepWithAbort(delay, signal);
            }
          }
        }
      }

      throw lastError ?? new Error('No Gemini model succeeded');
    } catch (err) {
      throw mapGeminiError(err);
    }
  }

  async *stream(req: LLMGenerateRequest, signal: AbortSignal): AsyncIterable<string> {
    this.assertConfigured();
    const candidates = this.getCandidateModels();
    let lastError: unknown;

    try {
      for (let mIdx = 0; mIdx < candidates.length; mIdx += 1) {
        const candidateModel = candidates[mIdx];
        const isLastModel = mIdx === candidates.length - 1;
        const maxAttempts = isLastModel ? 1 : 2;

        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
          let emittedAny = false;
          const scoped = isLastModel
            ? null
            : this.createScopedController(signal, FIRST_TOKEN_TIMEOUT_MS);
          const attemptSignal = scoped ? scoped.controller.signal : signal;

          try {
            for await (const chunk of this.streamWithModel(candidateModel, req, attemptSignal)) {
              if (!emittedAny) {
                emittedAny = true;
                scoped?.cancelTimeout();
              }
              yield chunk;
            }
            scoped?.cleanup();
            return;
          } catch (err) {
            scoped?.cleanup();
            lastError = err;

            if (emittedAny || !this.isRetryableError(err, signal)) {
              throw err;
            }

            const status = extractStatusCode(err);
            if (status === 404 || isAbortError(err)) {
              break;
            }

            if (attempt + 1 < maxAttempts) {
              const delay = RETRY_DELAYS_MS[attempt] ?? 700;
              await sleepWithAbort(delay, signal);
            }
          }
        }
      }

      throw lastError ?? new Error('No Gemini model succeeded');
    } catch (err) {
      throw mapGeminiError(err);
    }
  }
}

