import type { Response } from 'express';
import type { ErrorCode, GeneratePromptResponse } from '../types/api.ts';

type FlushableResponse = Response & { flush?: () => void };

export interface SSEStreamWriter {
  sendStart(id: string): void;
  sendDelta(text: string): void;
  sendReset(): void;
  sendDone(payload: GeneratePromptResponse): void;
  sendError(code: ErrorCode, message: string): void;
  close(): void;
  readonly isClosed: boolean;
}

export function createSSEStream(res: Response, pingIntervalMs = 15000): SSEStreamWriter {
  const flushable = res as FlushableResponse;

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  let terminalSent = false;

  const flush = () => {
    flushable.flush?.();
  };

  const writeRaw = (chunk: string) => {
    if (closed || res.writableEnded) return;
    res.write(chunk);
    flush();
  };

  const pingTimer = setInterval(() => {
    if (closed || res.writableEnded) {
      clearInterval(pingTimer);
      return;
    }
    writeRaw(': ping\n\n');
  }, pingIntervalMs);
  pingTimer.unref?.();

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(pingTimer);
  };

  res.on('close', cleanup);

  const sendEvent = (event: string, data: unknown) => {
    if (closed || res.writableEnded) return;
    writeRaw(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  return {
    get isClosed() {
      return closed || res.writableEnded;
    },
    sendStart(id: string) {
      sendEvent('start', { id });
    },
    sendDelta(text: string) {
      if (!text) return;
      sendEvent('delta', { text });
    },
    sendReset() {
      sendEvent('reset', {});
    },
    sendDone(payload: GeneratePromptResponse) {
      if (terminalSent || closed || res.writableEnded) return;
      terminalSent = true;
      sendEvent('done', payload);
      cleanup();
      res.end();
    },
    sendError(code: ErrorCode, message: string) {
      if (terminalSent || closed || res.writableEnded) return;
      terminalSent = true;
      sendEvent('error', { code, message });
      cleanup();
      res.end();
    },
    close() {
      cleanup();
      if (!res.writableEnded) {
        res.end();
      }
    },
  };
}
