import type { ErrorCode } from '../types/api.ts';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: Record<string, unknown> | Array<{ path: string; message: string }>;
  public readonly retryAfterSeconds?: number;

  constructor(options: {
    statusCode: number;
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown> | Array<{ path: string; message: string }>;
    retryAfterSeconds?: number;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = 'AppError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { name?: string; code?: string };
  return record.name === 'AbortError' || record.code === 'ABORT_ERR';
}

export function extractStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as { status?: number; statusCode?: number; code?: number };
  if (typeof record.status === 'number') return record.status;
  if (typeof record.statusCode === 'number') return record.statusCode;
  if (typeof record.code === 'number') return record.code;
  return undefined;
}
