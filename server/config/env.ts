import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:3000'),
  LLM_PROVIDER: z.enum(['gemini', 'mock']).default('gemini'),
  GEMINI_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(180000).default(90000),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(10000).default(30),
  GENERAL_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(20000).default(120),
  MAX_CONCURRENT_LLM: z.coerce.number().int().min(1).max(500).default(10),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  APP_URL: z.string().optional().default(''),
  APP_VERSION: z.string().default('1.0.0'),
  FIREBASE_PROJECT_ID: z.string().min(1).default('promptforge-486ef'),
});

export type AppEnv = z.infer<typeof EnvSchema> & {
  corsOriginList: string[];
};

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  const data = parsed.data;
  const corsOriginList = data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (data.APP_URL) {
    try {
      const appOrigin = new URL(data.APP_URL).origin;
      if (!corsOriginList.includes(appOrigin)) {
        corsOriginList.push(appOrigin);
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }

  return {
    ...data,
    corsOriginList,
  };
}
