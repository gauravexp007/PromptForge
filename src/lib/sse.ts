import type { SSEEvent } from '../../server/types/api';
import { syncServerClockFromResponse } from '../utils/time';
import {
  ApiError,
  buildAuthApiHeaders,
  createClientRequestId,
  parseErrorResponse,
} from './api';

export interface StreamSSEOptions {
  body: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function parseRawEventBlock(block: string): SSEEvent | null {
  let eventName = '';
  const dataLines: string[] = [];

  for (const rawLine of block.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith(':')) {
      // Ignore empty lines and SSE keep-alive comments (e.g. ": ping")
      continue;
    }
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (!eventName || dataLines.length === 0) return null;

  try {
    const parsed = JSON.parse(dataLines.join('\n')) as unknown;
    switch (eventName) {
      case 'start':
        return { event: 'start', data: parsed as Extract<SSEEvent, { event: 'start' }>['data'] };
      case 'delta':
        return { event: 'delta', data: parsed as Extract<SSEEvent, { event: 'delta' }>['data'] };
      case 'reset':
        return { event: 'reset', data: {} };
      case 'done':
        return { event: 'done', data: parsed as Extract<SSEEvent, { event: 'done' }>['data'] };
      case 'error':
        return { event: 'error', data: parsed as Extract<SSEEvent, { event: 'error' }>['data'] };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

export async function* streamSSE(
  url: string,
  options: StreamSSEOptions
): AsyncGenerator<SSEEvent, void, void> {
  const headers = await buildAuthApiHeaders({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    ...options.headers,
  });

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError({
      status: 0,
      code: 'UPSTREAM_ERROR',
      message: 'Unable to reach PromptForge streaming endpoint.',
      requestId: createClientRequestId(),
    });
  }

  syncServerClockFromResponse(response);

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (!response.body) {
    throw new ApiError({
      status: 502,
      code: 'UPSTREAM_ERROR',
      message: 'Streaming response body was empty.',
      requestId: response.headers.get('X-Request-Id') ?? createClientRequestId(),
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      if (options.signal?.aborted) {
        await reader.cancel();
        throw new DOMException('Aborted', 'AbortError');
      }

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Normalize CRLF to LF before splitting SSE blocks
      buffer = buffer.replace(/\r\n/g, '\n');

      let separatorIndex = buffer.indexOf('\n\n');
      while (separatorIndex !== -1) {
        const block = buffer.slice(0, separatorIndex);
        buffer = buffer.slice(separatorIndex + 2);

        const parsedEvent = parseRawEventBlock(block);
        if (parsedEvent) {
          yield parsedEvent;
        }
        separatorIndex = buffer.indexOf('\n\n');
      }
    }

    // Flush any remaining complete trailing block
    const remainder = buffer.trim();
    if (remainder) {
      const parsedEvent = parseRawEventBlock(remainder);
      if (parsedEvent) {
        yield parsedEvent;
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Already released
    }
  }
}
