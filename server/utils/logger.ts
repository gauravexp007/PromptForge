import pino, { type Logger } from 'pino';

export function createLogger(level: string): Logger {
  return pino({
    level,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        '*.apiKey',
        '*.GEMINI_API_KEY',
        'GEMINI_API_KEY',
      ],
      censor: '[REDACTED]',
    },
    base: { service: 'promptforge-api' },
  });
}
