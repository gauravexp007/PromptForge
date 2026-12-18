import { AppError, extractStatusCode, isAbortError } from './errors.ts';

export interface RetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  signal?: AbortSignal;
  shouldRetry?: (error: unknown) => boolean;
  onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
}

export function isRetryableError(err: unknown): boolean {
  if (isAbortError(err)) return false;

  if (err instanceof AppError) {
    if (err.code === 'VALIDATION_ERROR' || err.code === 'UNAUTHORIZED' || err.code === 'NOT_FOUND') {
      return false;
    }
    return (
      err.code === 'RATE_LIMITED' ||
      err.code === 'UPSTREAM_TIMEOUT' ||
      err.code === 'UPSTREAM_ERROR'
    );
  }

  const status = extractStatusCode(err);
  if (typeof status === 'number') {
    if (status === 429) return true;
    if (status >= 500 && status <= 599) return true;
    if (status >= 400 && status <= 499) return false;
  }

  // Network / socket errors without an HTTP status
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (
      msg.includes('fetch failed') ||
      msg.includes('econnreset') ||
      msg.includes('etimedout') ||
      msg.includes('enotfound') ||
      msg.includes('socket') ||
      msg.includes('network')
    ) {
      return true;
    }
  }

  return false;
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions
): Promise<T> {
  let attempt = 0;

  while (true) {
    if (options.signal?.aborted) {
      throw options.signal.reason ?? new DOMException('Aborted', 'AbortError');
    }

    try {
      return await operation();
    } catch (err) {
      const canRetry = options.shouldRetry ? options.shouldRetry(err) : isRetryableError(err);
      if (options.signal?.aborted || attempt >= options.maxRetries || !canRetry) {
        throw err;
      }
      attempt += 1;
      const exponential = options.baseDelayMs * Math.pow(2, attempt - 1);
      const jitter = Math.floor(Math.random() * Math.min(250, exponential * 0.4));
      const delayMs = exponential + jitter;
      options.onRetry?.(attempt, delayMs, err);
      await sleepWithAbort(delayMs, options.signal);
    }
  }
}
