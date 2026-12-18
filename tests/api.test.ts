import crypto from 'node:crypto';
import http from 'node:http';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app';
import { loadEnv } from '../server/config/env';
import { FirebaseTokenVerifier } from '../server/middleware/auth';
import { postProcessPrompt } from '../server/engine/postProcess';
import type { LLMGenerateRequest, LLMProvider } from '../server/providers/llm.provider';
import { MockProvider } from '../server/providers/mock.provider';
import { TokenizerService } from '../server/services/tokenizer.service';
import { createLogger } from '../server/utils/logger';

function buildTestApp(overrides?: Parameters<typeof createApp>[0]) {
  const env = loadEnv({
    ...process.env,
    NODE_ENV: 'test',
    LLM_PROVIDER: 'mock',
    LOG_LEVEL: 'silent',
    RATE_LIMIT_PER_MIN: '100',
    GENERAL_RATE_LIMIT_PER_MIN: '500',
  });

  return createApp({
    env,
    logger: createLogger('silent'),
    provider: overrides?.provider ?? new MockProvider({ chunkDelayMs: 0 }),
    standalone: true,
    ...overrides,
  });
}

describe('PromptForge API v1', () => {
  describe('Health & Error Envelope', () => {
    it('GET /api/v1/health returns service metadata and X-Request-Id', async () => {
      const { app } = buildTestApp();
      const res = await request(app).get('/api/v1/health').expect(200);

      expect(res.headers['x-request-id']).toMatch(/^req_/);
      expect(res.body).toMatchObject({
        status: 'ok',
        provider: 'mock',
      });
      expect(typeof res.body.uptime).toBe('number');
      expect(typeof res.body.version).toBe('string');
    });

    it('returns uniform VALIDATION_ERROR envelope on invalid generate payload', async () => {
      const { app } = buildTestApp();
      const res = await request(app)
        .post('/api/v1/prompts/generate')
        .send({ idea: '', target: 'invalid-target', mode: 'concise' })
        .expect(400);

      expect(res.headers['x-request-id']).toBeTruthy();
      expect(res.body).toEqual({
        error: {
          code: 'VALIDATION_ERROR',
          message: expect.any(String),
          requestId: res.headers['x-request-id'],
          details: expect.any(Array),
        },
      });
    });

    it('rejects oversize JSON payloads (>100kb) with structured error envelope', async () => {
      const { app } = buildTestApp();
      const huge = 'a'.repeat(110_000);
      const res = await request(app)
        .post('/api/v1/tokens/count')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ text: huge }))
        .expect(413);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.requestId).toBeTruthy();
    });

    it('returns NOT_FOUND envelope on unknown API routes', async () => {
      const { app } = buildTestApp();
      const res = await request(app).get('/api/v1/non-existent').expect(404);

      expect(res.body.error).toMatchObject({
        code: 'NOT_FOUND',
        requestId: res.headers['x-request-id'],
      });
    });

    it('returns UNAUTHORIZED envelope for malformed Authorization header', async () => {
      const { app } = buildTestApp();
      const res = await request(app)
        .get('/api/v1/history')
        .set('Authorization', 'Basic invalid')
        .expect(401);

      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('verifies Firebase RS256 ID tokens and rejects expired or wrong-audience tokens', async () => {
      const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
      });
      const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
      const kid = 'test-key-1';
      const verifier = new FirebaseTokenVerifier({
        projectId: 'promptforge-486ef',
        certs: { [kid]: publicPem },
      });

      const signJwt = (payload: Record<string, unknown>) => {
        const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })).toString(
          'base64url'
        );
        const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
        const sig = crypto
          .sign('RSA-SHA256', Buffer.from(`${header}.${body}`), privateKey)
          .toString('base64url');
        return `${header}.${body}.${sig}`;
      };

      const now = Math.floor(Date.now() / 1000);
      const validToken = signJwt({
        iss: 'https://securetoken.google.com/promptforge-486ef',
        aud: 'promptforge-486ef',
        sub: 'firebase_uid_123',
        iat: now - 10,
        exp: now + 3600,
      });

      const { app } = buildTestApp({ tokenVerifier: verifier });
      await request(app)
        .post('/api/v1/saved')
        .set('Authorization', `Bearer ${validToken}`)
        .send({ title: 'Auth Prompt', prompt: 'Hello authenticated world' })
        .expect(201);

      const savedRes = await request(app)
        .get('/api/v1/saved')
        .set('Authorization', `Bearer ${validToken}`)
        .expect(200);
      expect(savedRes.body.items).toHaveLength(1);
      expect(savedRes.body.items[0].userId).toBe('firebase_uid_123');

      const expiredToken = signJwt({
        iss: 'https://securetoken.google.com/promptforge-486ef',
        aud: 'promptforge-486ef',
        sub: 'firebase_uid_123',
        iat: now - 7200,
        exp: now - 60,
      });
      await request(app)
        .get('/api/v1/saved')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);

      const wrongAudienceToken = signJwt({
        iss: 'https://securetoken.google.com/other-project',
        aud: 'other-project',
        sub: 'firebase_uid_123',
        iat: now - 10,
        exp: now + 3600,
      });
      await request(app)
        .get('/api/v1/saved')
        .set('Authorization', `Bearer ${wrongAudienceToken}`)
        .expect(401);
    });
  });

  describe('Token Count', () => {
    it('POST /api/v1/tokens/count returns fast token counts without LLM calls', async () => {
      const { app } = buildTestApp();
      const started = Date.now();
      const res = await request(app)
        .post('/api/v1/tokens/count')
        .send({ text: 'Build a real-time Kanban board with keyboard shortcuts and drag-and-drop.' })
        .expect(200);

      expect(res.body.tokens).toBeGreaterThan(5);
      expect(Date.now() - started).toBeLessThan(100);

      const emptyRes = await request(app)
        .post('/api/v1/tokens/count')
        .send({ text: '' })
        .expect(200);
      expect(emptyRes.body.tokens).toBe(0);
    });
  });

  describe('Prompt Generation (Non-Stream, SSE Stream, Regenerate, Shorten)', () => {
    it('POST /api/v1/prompts/generate returns optimized prompt and auto-records history', async () => {
      const { app } = buildTestApp();
      const clientId = 'user-gen-1';

      const res = await request(app)
        .post('/api/v1/prompts/generate')
        .set('x-client-id', clientId)
        .send({
          idea: 'Build a minimalist expense tracker with category charts and CSV export',
          target: 'web',
          mode: 'concise',
          stream: false,
        })
        .expect(200);

      expect(res.body).toMatchObject({
        id: expect.stringMatching(/^prm_/),
        prompt: expect.stringContaining('ROLE:'),
        tokens: {
          input: expect.any(Number),
          output: expect.any(Number),
          savedPercent: expect.any(Number),
        },
        meta: {
          target: 'web',
          mode: 'concise',
          model: 'promptforge-mock-v1',
          latencyMs: expect.any(Number),
        },
      });
      expect(res.body.tokens.savedPercent).toBeGreaterThanOrEqual(0);
      expect(res.body.tokens.savedPercent).toBeLessThanOrEqual(95);

      const historyRes = await request(app)
        .get('/api/v1/history')
        .set('x-client-id', clientId)
        .expect(200);
      expect(historyRes.body.items).toHaveLength(1);
      expect(historyRes.body.items[0].id).toBe(res.body.id);
    });

    it('POST /api/v1/prompts/generate streams SSE start, delta, and done events', async () => {
      const { app } = buildTestApp();

      const res = await request(app)
        .post('/api/v1/prompts/generate')
        .set('Accept', 'text/event-stream')
        .send({
          idea: 'Build a PR code review agent with strict JSON findings',
          target: 'agent',
          mode: 'balanced',
          stream: true,
        })
        .expect(200);

      expect(res.headers['content-type']).toContain('text/event-stream');
      expect(res.headers['cache-control']).toContain('no-cache');
      expect(res.headers['x-accel-buffering']).toBe('no');

      const body = res.text;
      expect(body).toContain('event: start\n');
      expect(body).toContain('event: delta\n');
      expect(body).toContain('event: done\n');
      expect(body).not.toContain('event: error\n');

      // Parse done payload
      const doneBlock = body
        .split('\n\n')
        .find((block) => block.startsWith('event: done'));
      expect(doneBlock).toBeTruthy();
      const dataLine = doneBlock!.split('\n').find((l) => l.startsWith('data:'));
      const donePayload = JSON.parse(dataLine!.slice(5).trim());
      expect(donePayload.meta.target).toBe('agent');
      expect(donePayload.prompt).toContain('STACK:');
      expect(donePayload.prompt).toContain('DELIVERABLES:');
    });

    it('preserves DELIVERABLES bullets during post-processing and rejects removed api target', async () => {
      const tokenizer = new TokenizerService();
      const sample = [
        'ROLE: Senior 2D game engineer.',
        'GOAL: Build a 60fps arcade space shooter.',
        'STACK: HTML5 Canvas 2D, TypeScript (strict).',
        'REQUIREMENTS:',
        '- Player ship steering with keyboard and pointer input.',
        '- Wave-based enemy spawning with escalating difficulty.',
        '- Particle effects on asteroid destruction and shield hits.',
        '- Local high score persistence with instant restart.',
        '- Pause overlay with resume and audio mute controls.',
        'CONSTRAINTS:',
        '- Strict TypeScript (strict: true, no any).',
        '- Deterministic fixed timestep (dt = 1 / 60).',
        '- Zero external image or audio assets; use procedural Canvas and Web Audio.',
        'DELIVERABLES',
        '- Modular src/game engine and Canvas renderer.',
        '- Verified build with zero TypeScript errors.',
      ].join('\n');

      const processed = postProcessPrompt(sample, {
        mode: 'concise',
        countTokens: (t) => tokenizer.count(t),
        maxTokensOverride: 150,
      });

      expect(processed).toContain('DELIVERABLES:');
      const afterDeliverables = processed.split('DELIVERABLES:')[1]?.trim() ?? '';
      expect(afterDeliverables.length).toBeGreaterThan(10);

      const { app } = buildTestApp();
      const rejected = await request(app)
        .post('/api/v1/prompts/generate')
        .send({ idea: 'Build a service', target: 'api', mode: 'concise' })
        .expect(400);
      expect(rejected.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('POST /api/v1/prompts/regenerate supports regenerating by history id and by idea', async () => {
      const { app } = buildTestApp();
      const clientId = 'user-regen-1';

      const initial = await request(app)
        .post('/api/v1/prompts/generate')
        .set('x-client-id', clientId)
        .send({
          idea: 'Build a Pomodoro focus timer with session logs',
          target: 'mobile',
          mode: 'concise',
        })
        .expect(200);

      const regenById = await request(app)
        .post('/api/v1/prompts/regenerate')
        .set('x-client-id', clientId)
        .send({ id: initial.body.id, variationSeed: 1 })
        .expect(200);

      expect(regenById.body.id).not.toBe(initial.body.id);
      expect(regenById.body.meta.target).toBe('mobile');

      await request(app)
        .post('/api/v1/prompts/regenerate')
        .set('x-client-id', clientId)
        .send({ id: 'prm_missing_id' })
        .expect(404);
    });

    it('POST /api/v1/prompts/shorten compresses an existing prompt while keeping structure', async () => {
      const { app } = buildTestApp();
      const longPrompt = [
        'ROLE: Principal web application architect and product engineer.',
        'GOAL: Ship a complete, production-ready web app for team sprint planning.',
        'STACK: React 19, TypeScript (strict), Tailwind CSS, Vite.',
        'REQUIREMENTS:',
        '- Architecture: Enforce strict separation between presentation, hooks, and persistence seams.',
        '- Core Workflows: Deliver complete end-to-end flows for creating, editing, and archiving sprints.',
        '- Responsive Layout: Optimize desktop canvas and collapse gracefully to mobile drawers.',
        '- State Matrix: Implement explicit empty, skeleton loading, success, and error recovery states.',
        '- Accessibility: Enforce WCAG AA contrast, focus rings, and keyboard navigation.',
        'CONSTRAINTS: Strict TypeScript, zero placeholders, compositor-only motion.',
        'DELIVERABLES: Modular source tree verified with typecheck and build.',
      ].join('\n');

      const res = await request(app)
        .post('/api/v1/prompts/shorten')
        .send({ prompt: longPrompt, targetReductionPercent: 35 })
        .expect(200);

      expect(res.body.tokens.output).toBeLessThan(res.body.tokens.input);
      expect(res.body.prompt).toContain('ROLE:');
      expect(res.body.prompt).toContain('STACK:');
    });

    it('POST /api/v1/prompts/refine appends follow-up add-on to the same prompt chat', async () => {
      const { app } = buildTestApp();
      const clientId = 'refine-user';

      const initial = await request(app)
        .post('/api/v1/prompts/generate')
        .set('x-client-id', clientId)
        .send({
          idea: 'Build a personal expense tracker web app',
          target: 'web',
          mode: 'balanced',
        })
        .expect(200);

      const refined = await request(app)
        .post('/api/v1/prompts/refine')
        .set('x-client-id', clientId)
        .send({
          id: initial.body.id,
          instruction: 'Add CSV export and recurring bill reminders',
        })
        .expect(200);

      expect(refined.body.id).toBe(initial.body.id);
      expect(refined.body.prompt).toContain('CSV export');

      const historyRes = await request(app)
        .get('/api/v1/history')
        .set('x-client-id', clientId)
        .expect(200);

      expect(historyRes.body.items).toHaveLength(1);
      expect(historyRes.body.items[0].id).toBe(initial.body.id);
      expect(historyRes.body.items[0].turns).toHaveLength(2);
      expect(historyRes.body.items[0].turns[0].instruction).toBe(
        'Build a personal expense tracker web app'
      );
      expect(historyRes.body.items[0].turns[1].instruction).toBe(
        'Add CSV export and recurring bill reminders'
      );
    });

    it('adapts prompt structure dynamically based on website complexity and domain', async () => {
      const { app } = buildTestApp();

      const foodSite = await request(app)
        .post('/api/v1/prompts/generate')
        .send({
          idea: 'write a prompt to create a food website',
          target: 'web',
          mode: 'balanced',
        })
        .expect(200);

      const clothingStore = await request(app)
        .post('/api/v1/prompts/generate')
        .send({
          idea: 'write prompt for a cloths website',
          target: 'web',
          mode: 'balanced',
        })
        .expect(200);

      const complexPlatform = await request(app)
        .post('/api/v1/prompts/generate')
        .send({
          idea: 'Build a multi-tenant SaaS analytics platform with Stripe billing, RBAC admin panel, and real-time webhooks',
          target: 'web',
          mode: 'detailed',
        })
        .expect(200);

      expect(foodSite.body.prompt).toContain('PROJECT BRIEF & STACK:');
      expect(foodSite.body.prompt).toContain('PAGES & SURFACES:');
      expect(foodSite.body.prompt).toContain('ESSENTIAL FEATURES & WORKFLOWS:');

      expect(clothingStore.body.prompt).toContain('e-commerce website');
      expect(clothingStore.body.prompt).toContain('Cart -> Checkout');

      expect(complexPlatform.body.prompt).toContain('CONTEXT & STACK:');
      expect(complexPlatform.body.prompt).toContain('DATA & API CONTRACTS:');
      expect(complexPlatform.body.prompt).toContain('DESIGN, STATES & CONSTRAINTS:');
    });
  });

  describe('Stability: Idempotency, Abort on Disconnect, Rate Limit', () => {
    it('replays cached result on duplicate Idempotency-Key without re-invoking provider', async () => {
      const baseMock = new MockProvider({ chunkDelayMs: 0 });
      const generateSpy = vi.spyOn(baseMock, 'generate');
      const { app } = buildTestApp({ provider: baseMock });

      const key = 'idem-test-001';
      const payload = {
        idea: 'Build a markdown blog previewer with live TOC',
        target: 'web',
        mode: 'concise',
      };

      const first = await request(app)
        .post('/api/v1/prompts/generate')
        .set('x-client-id', 'idem-user')
        .set('Idempotency-Key', key)
        .send(payload)
        .expect(200);

      const second = await request(app)
        .post('/api/v1/prompts/generate')
        .set('x-client-id', 'idem-user')
        .set('Idempotency-Key', key)
        .send(payload)
        .expect(200);

      expect(second.body.id).toBe(first.body.id);
      expect(second.body.prompt).toBe(first.body.prompt);
      expect(generateSpy).toHaveBeenCalledTimes(1);
    });

    it('aborts upstream LLM provider signal immediately when client disconnects', async () => {
      let capturedAborted = false;
      let providerStartedResolve: () => void;
      const providerStarted = new Promise<void>((resolve) => {
        providerStartedResolve = resolve;
      });
      let providerAbortedResolve: () => void;
      const providerAborted = new Promise<void>((resolve) => {
        providerAbortedResolve = resolve;
      });

      const slowProvider: LLMProvider = {
        name: 'mock',
        model: 'slow-mock',
        async generate(_req: LLMGenerateRequest, signal: AbortSignal): Promise<string> {
          providerStartedResolve();
          return new Promise((_resolve, reject) => {
            signal.addEventListener(
              'abort',
              () => {
                capturedAborted = true;
                providerAbortedResolve();
                reject(new DOMException('Aborted', 'AbortError'));
              },
              { once: true }
            );
          });
        },
        async *stream(_req: LLMGenerateRequest, signal: AbortSignal): AsyncIterable<string> {
          providerStartedResolve();
          await new Promise<void>((_resolve, reject) => {
            signal.addEventListener(
              'abort',
              () => {
                capturedAborted = true;
                providerAbortedResolve();
                reject(new DOMException('Aborted', 'AbortError'));
              },
              { once: true }
            );
          });
          yield '';
        },
      };

      const { app } = buildTestApp({ provider: slowProvider });
      const server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;

      const controller = new AbortController();
      const reqPromise = fetch(`http://127.0.0.1:${port}/api/v1/prompts/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idea: 'Build a distributed job scheduler dashboard',
          target: 'web',
          mode: 'concise',
          stream: true,
        }),
        signal: controller.signal,
      }).catch(() => undefined);

      await providerStarted;
      controller.abort();
      await Promise.race([
        providerAborted,
        new Promise((_r, reject) => setTimeout(() => reject(new Error('Abort did not propagate')), 2000)),
      ]);
      await reqPromise;

      expect(capturedAborted).toBe(true);
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it('enforces rate limit with 429, Retry-After header, and RATE_LIMITED envelope', async () => {
      const { app } = buildTestApp({ generateRateLimit: 2 });

      const body = {
        idea: 'Build a tiny unit converter widget',
        target: 'web',
        mode: 'concise',
      };

      await request(app).post('/api/v1/prompts/generate').send(body).expect(200);
      await request(app).post('/api/v1/prompts/generate').send(body).expect(200);

      const limited = await request(app).post('/api/v1/prompts/generate').send(body).expect(429);
      expect(limited.headers['retry-after']).toBeTruthy();
      expect(limited.body.error.code).toBe('RATE_LIMITED');
      expect(limited.body.error.requestId).toBeTruthy();
    });
  });

  describe('Templates, History & Saved Repositories CRUD', () => {
    it('GET /api/v1/templates returns seeded prompt templates', async () => {
      const { app } = buildTestApp();
      const res = await request(app).get('/api/v1/templates').expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThanOrEqual(6);
      expect(res.body[0]).toMatchObject({
        id: expect.any(String),
        title: expect.any(String),
        target: expect.any(String),
        description: expect.any(String),
        idea: expect.any(String),
      });
    });

    it('supports full History CRUD with cursor pagination and user isolation', async () => {
      const { app } = buildTestApp();

      const h1 = await request(app)
        .post('/api/v1/history')
        .set('x-client-id', 'alice')
        .send({ idea: 'First idea', prompt: 'GOAL: First', target: 'web', mode: 'concise' })
        .expect(201);

      const h2 = await request(app)
        .post('/api/v1/history')
        .set('x-client-id', 'alice')
        .send({ idea: 'Second idea', prompt: 'GOAL: Second', target: 'agent', mode: 'balanced' })
        .expect(201);

      // Bob should not see Alice's history
      const bobList = await request(app)
        .get('/api/v1/history')
        .set('x-client-id', 'bob')
        .expect(200);
      expect(bobList.body.items).toHaveLength(0);

      // Cursor pagination for Alice (limit=1)
      const page1 = await request(app)
        .get('/api/v1/history?limit=1')
        .set('x-client-id', 'alice')
        .expect(200);
      expect(page1.body.items).toHaveLength(1);
      expect(page1.body.items[0].id).toBe(h2.body.id);
      expect(page1.body.nextCursor).toBe(h2.body.id);

      const page2 = await request(app)
        .get(`/api/v1/history?limit=1&cursor=${page1.body.nextCursor}`)
        .set('x-client-id', 'alice')
        .expect(200);
      expect(page2.body.items).toHaveLength(1);
      expect(page2.body.items[0].id).toBe(h1.body.id);
      expect(page2.body.nextCursor).toBeNull();

      // Delete one item
      await request(app)
        .delete(`/api/v1/history/${h1.body.id}`)
        .set('x-client-id', 'alice')
        .expect(200);

      // Clear remaining
      const cleared = await request(app)
        .delete('/api/v1/history')
        .set('x-client-id', 'alice')
        .expect(200);
      expect(cleared.body.cleared).toBe(1);
    });

    it('supports full Saved CRUD by promptId and raw prompt', async () => {
      const { app } = buildTestApp();
      const clientId = 'saved-user';

      const generated = await request(app)
        .post('/api/v1/prompts/generate')
        .set('x-client-id', clientId)
        .send({
          idea: 'Build a browser JSON diff tool',
          target: 'web',
          mode: 'concise',
        })
        .expect(200);

      const savedFromHistory = await request(app)
        .post('/api/v1/saved')
        .set('x-client-id', clientId)
        .send({ promptId: generated.body.id })
        .expect(201);

      expect(savedFromHistory.body.promptId).toBe(generated.body.id);
      expect(savedFromHistory.body.prompt).toBe(generated.body.prompt);

      const savedRaw = await request(app)
        .post('/api/v1/saved')
        .set('x-client-id', clientId)
        .send({ prompt: 'GOAL: Custom build prompt', title: 'Custom' })
        .expect(201);

      const listRes = await request(app)
        .get('/api/v1/saved')
        .set('x-client-id', clientId)
        .expect(200);
      expect(listRes.body.items).toHaveLength(2);

      await request(app)
        .delete(`/api/v1/saved/${savedRaw.body.id}`)
        .set('x-client-id', clientId)
        .expect(200);

      const afterDelete = await request(app)
        .get('/api/v1/saved')
        .set('x-client-id', clientId)
        .expect(200);
      expect(afterDelete.body.items).toHaveLength(1);
    });

    it('POST /api/v1/saved preserves custom edited prompt text (gap fixes & variables) alongside promptId', async () => {
      const { app } = buildTestApp();
      const clientId = 'saved-override-user';

      const generated = await request(app)
        .post('/api/v1/prompts/generate')
        .set('x-client-id', clientId)
        .send({ idea: 'Build a habit tracker', target: 'web', mode: 'concise' })
        .expect(200);

      const customized = `${generated.body.prompt}\n\nVARIABLES:\n- Brand & product name: {{brand}}`;
      const saved = await request(app)
        .post('/api/v1/saved')
        .set('x-client-id', clientId)
        .send({
          promptId: generated.body.id,
          prompt: customized,
          title: 'Habit tracker ({{brand}})',
        })
        .expect(201);

      expect(saved.body.promptId).toBe(generated.body.id);
      expect(saved.body.prompt).toBe(customized);
      expect(saved.body.prompt).toContain('{{brand}}');
    });
  });

  describe('Collections, Tags & Pinning', () => {
    it('PATCH /api/v1/history/:id/meta pins chats to top, updates folder/tags, and clears folder with null', async () => {
      const { app } = buildTestApp();
      const clientId = 'org-history-user';

      const first = await request(app)
        .post('/api/v1/history')
        .set('x-client-id', clientId)
        .send({ idea: 'Older chat', prompt: 'GOAL: Older', target: 'web', mode: 'concise' })
        .expect(201);

      const second = await request(app)
        .post('/api/v1/history')
        .set('x-client-id', clientId)
        .send({ idea: 'Newer chat', prompt: 'GOAL: Newer', target: 'saas', mode: 'balanced' })
        .expect(201);

      // Pin the older chat and assign collection + tags
      const patched = await request(app)
        .patch(`/api/v1/history/${first.body.id}/meta`)
        .set('x-client-id', clientId)
        .send({ pinned: true, folder: 'Client Work', tags: ['v2', 'launch', 'v2'] })
        .expect(200);

      expect(patched.body.pinned).toBe(true);
      expect(patched.body.folder).toBe('Client Work');
      expect(patched.body.tags).toContain('launch');

      // List returns pinned item FIRST ahead of newer item
      const listed = await request(app)
        .get('/api/v1/history')
        .set('x-client-id', clientId)
        .expect(200);
      expect(listed.body.items[0].id).toBe(first.body.id);
      expect(listed.body.items[1].id).toBe(second.body.id);

      // Clearing folder with null removes folder
      const clearedFolder = await request(app)
        .patch(`/api/v1/history/${first.body.id}/meta`)
        .set('x-client-id', clientId)
        .send({ folder: null, pinned: false })
        .expect(200);
      expect(clearedFolder.body.folder).toBeUndefined();
      expect(clearedFolder.body.pinned).toBe(false);

      // Unknown id returns 404
      await request(app)
        .patch('/api/v1/history/prm_missing/meta')
        .set('x-client-id', clientId)
        .send({ pinned: true })
        .expect(404);
    });

    it('PATCH /api/v1/saved/:id/meta organizes saved prompts with pinned-first ordering', async () => {
      const { app } = buildTestApp();
      const clientId = 'org-saved-user';

      const s1 = await request(app)
        .post('/api/v1/saved')
        .set('x-client-id', clientId)
        .send({ prompt: 'GOAL: Prompt A', title: 'Prompt A' })
        .expect(201);

      const s2 = await request(app)
        .post('/api/v1/saved')
        .set('x-client-id', clientId)
        .send({ prompt: 'GOAL: Prompt B', title: 'Prompt B' })
        .expect(201);

      const updated = await request(app)
        .patch(`/api/v1/saved/${s1.body.id}/meta`)
        .set('x-client-id', clientId)
        .send({ pinned: true, folder: 'Reusable Templates', tags: ['frontend', 'design'] })
        .expect(200);

      expect(updated.body.pinned).toBe(true);
      expect(updated.body.folder).toBe('Reusable Templates');
      expect(updated.body.tags).toEqual(['frontend', 'design']);

      const listRes = await request(app)
        .get('/api/v1/saved')
        .set('x-client-id', clientId)
        .expect(200);
      expect(listRes.body.items[0].id).toBe(s1.body.id);
      expect(listRes.body.items[1].id).toBe(s2.body.id);
    });
  });

  describe('Multimodal: Voice-to-Prompt & Screenshot-to-Prompt', () => {
    const VALID_AUDIO_B64 = Buffer.from('mock-audio-payload-bytes-1234567890').toString('base64');
    // Minimal 1x1 transparent PNG in base64
    const VALID_PNG_B64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    it('POST /api/v1/prompts/transcribe returns cleaned build prompt and validates MIME/base64', async () => {
      const { app } = buildTestApp();

      const ok = await request(app)
        .post('/api/v1/prompts/transcribe')
        .send({
          audioBase64: VALID_AUDIO_B64,
          mimeType: 'audio/webm',
          target: 'web',
        })
        .expect(200);

      expect(ok.body.transcript.length).toBeGreaterThan(10);
      expect(ok.body.cleanedIdea.length).toBeGreaterThan(10);
      expect(ok.body.suggestedTarget).toBe('web');

      // Also accepts audio/x-m4a
      await request(app)
        .post('/api/v1/prompts/transcribe')
        .send({
          audioBase64: VALID_AUDIO_B64,
          mimeType: 'audio/x-m4a',
        })
        .expect(200);

      // Rejects unsupported MIME type
      const badMime = await request(app)
        .post('/api/v1/prompts/transcribe')
        .send({
          audioBase64: VALID_AUDIO_B64,
          mimeType: 'application/octet-stream',
        })
        .expect(400);
      expect(badMime.body.error.code).toBe('VALIDATION_ERROR');

      // Rejects invalid base64
      const badB64 = await request(app)
        .post('/api/v1/prompts/transcribe')
        .send({
          audioBase64: '!!!not-valid-base64!!!',
          mimeType: 'audio/webm',
        })
        .expect(400);
      expect(badB64.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('POST /api/v1/prompts/analyze-image analyzes screenshot/wireframe and blocks unsafe MIME types', async () => {
      const { app } = buildTestApp();

      const ok = await request(app)
        .post('/api/v1/prompts/analyze-image')
        .send({
          imageBase64: VALID_PNG_B64,
          mimeType: 'image/png',
          notes: 'Focus on dark mode dashboard layout',
          target: 'saas',
          mode: 'balanced',
        })
        .expect(200);

      expect(ok.body.title).toBeTruthy();
      expect(ok.body.structuredIdea.length).toBeGreaterThan(20);
      expect(ok.body.structuredIdea).toContain('GOAL:');
      expect(ok.body.structuredIdea).toContain('LAYOUT & SECTIONS:');
      expect(ok.body.structuredIdea).toContain('VISUAL SYSTEM:');
      expect(ok.body.layoutHierarchy).toBeTruthy();
      expect(ok.body.visualSystem).toBeTruthy();
      expect(Array.isArray(ok.body.components)).toBe(true);
      expect(ok.body.components.length).toBeGreaterThan(0);

      // Rejects SVG (XSS risk) and invalid base64
      const svgRejected = await request(app)
        .post('/api/v1/prompts/analyze-image')
        .send({
          imageBase64: VALID_PNG_B64,
          mimeType: 'image/svg+xml',
        })
        .expect(400);
      expect(svgRejected.body.error.code).toBe('VALIDATION_ERROR');

      const badB64 = await request(app)
        .post('/api/v1/prompts/analyze-image')
        .send({
          imageBase64: 'not*base64*at*all',
          mimeType: 'image/png',
        })
        .expect(400);
      expect(badB64.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Feedback API', () => {
    it('POST and GET /api/v1/feedback record prompt reactions and reasons', async () => {
      const { app } = buildTestApp();
      const clientId = 'feedback-user';

      const created = await request(app)
        .post('/api/v1/feedback')
        .set('x-client-id', clientId)
        .send({
          promptId: 'prm_test_1',
          reaction: 'dislike',
          reason: 'too_verbose',
          target: 'web',
          mode: 'concise',
          outputTokens: 320,
        })
        .expect(200);

      expect(created.body.stats.dislikes).toBe(1);
      expect(created.body.stats.likes).toBe(0);
      expect(created.body.entries.prm_test_1).toEqual({
        reaction: 'dislike',
        reason: 'too_verbose',
      });

      const summary = await request(app)
        .get('/api/v1/feedback')
        .set('x-client-id', clientId)
        .expect(200);

      expect(summary.body.stats.dislikes).toBe(1);
      expect(summary.body.stats.learnedRules.length).toBeGreaterThan(0);
    });
  });

  describe('Guided Q&A Interview API', () => {
    it('POST /api/v1/prompts/interview-questions returns exactly 5 tailored questions covering radio, multi, and text types without repeating previous wording', async () => {
      const { app } = buildTestApp();

      const first = await request(app)
        .post('/api/v1/prompts/interview-questions')
        .send({
          idea: 'Build an artisan coffee roastery store with subscriptions and tasting notes',
          target: 'web',
          mode: 'balanced',
          sessionSeed: 1,
        })
        .expect(200);

      expect(first.body.summary).toBeTruthy();
      expect(first.body.brief).toMatchObject({
        title: expect.any(String),
        domain: expect.any(String),
        overview: expect.any(String),
      });
      expect(Array.isArray(first.body.brief.highlights)).toBe(true);
      expect(first.body.brief.highlights.length).toBeGreaterThanOrEqual(2);
      expect(Array.isArray(first.body.questions)).toBe(true);
      expect(first.body.questions).toHaveLength(5);

      const types = new Set(first.body.questions.map((q: { type: string }) => q.type));
      expect(types.has('radio')).toBe(true);
      expect(types.has('multi')).toBe(true);
      expect(types.has('text')).toBe(true);

      const firstTexts: string[] = first.body.questions.map((q: { question: string }) => q.question);
      expect(new Set(firstTexts).size).toBe(5);

      // Re-requesting with previousQuestions avoids repeating earlier question phrasing
      const second = await request(app)
        .post('/api/v1/prompts/interview-questions')
        .send({
          idea: 'Build an artisan coffee roastery store with subscriptions and tasting notes',
          target: 'web',
          mode: 'balanced',
          previousQuestions: firstTexts,
          sessionSeed: 2,
        })
        .expect(200);

      expect(second.body.questions).toHaveLength(5);
      const secondTexts: string[] = second.body.questions.map((q: { question: string }) => q.question);
      const overlap = secondTexts.filter((q) => firstTexts.includes(q));
      expect(overlap.length).toBeLessThan(firstTexts.length);

      // Validation rejects empty ideas
      const invalid = await request(app)
        .post('/api/v1/prompts/interview-questions')
        .send({ idea: '   ', target: 'web' })
        .expect(400);
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Visual Canvas Block Suggestions API', () => {
    it('POST /api/v1/prompts/suggest-blocks recommends valid catalog blocks and starter connections for a project brief', async () => {
      const { app } = buildTestApp();
      const catalog = [
        { id: 'navbar', name: 'Navbar', category: 'navigation' },
        { id: 'hero-section', name: 'Hero Section', category: 'hero' },
        { id: 'search', name: 'Search Bar', category: 'discovery' },
        { id: 'facet-filters', name: 'Faceted Filters', category: 'discovery' },
        { id: 'product-catalog', name: 'Product Catalog', category: 'commerce' },
        { id: 'cart-drawer', name: 'Slide-Over Cart', category: 'commerce' },
        { id: 'checkout-flow', name: 'Checkout Flow', category: 'commerce' },
        { id: 'footer', name: 'Footer', category: 'navigation' },
        { id: 'dark-mode', name: 'Dark Mode', category: 'system' },
      ];

      const res = await request(app)
        .post('/api/v1/prompts/suggest-blocks')
        .send({
          idea: 'Build a specialty coffee roastery ecommerce store with cart, checkout, dark mode, and footer',
          target: 'web',
          availableBlocks: catalog,
        })
        .expect(200);

      expect(res.body.summary).toBeTruthy();
      expect(Array.isArray(res.body.recommendedBlockIds)).toBe(true);
      expect(res.body.recommendedBlockIds.length).toBeGreaterThanOrEqual(3);
      const validIds = new Set(catalog.map((b) => b.id));
      for (const id of res.body.recommendedBlockIds) {
        expect(validIds.has(id)).toBe(true);
      }
      expect(Array.isArray(res.body.suggestedConnections)).toBe(true);
      expect(res.body.suggestedConnections.length).toBeGreaterThan(0);

      // Every recommended block MUST participate in at least one connection (zero orphans)
      const connectedSuggestedIds = new Set<string>();
      for (const edge of res.body.suggestedConnections) {
        connectedSuggestedIds.add(edge.from);
        connectedSuggestedIds.add(edge.to);
      }
      for (const id of res.body.recommendedBlockIds) {
        expect(connectedSuggestedIds.has(id)).toBe(true);
      }

      // Validation rejects empty brief or empty catalog
      await request(app)
        .post('/api/v1/prompts/suggest-blocks')
        .send({ idea: '', availableBlocks: catalog })
        .expect(400);
      await request(app)
        .post('/api/v1/prompts/suggest-blocks')
        .send({ idea: 'Valid brief', availableBlocks: [] })
        .expect(400);
    });

    it('POST /api/v1/prompts/arrange-canvas arranges placed blocks into workflow stages and connects every block (including footer and dark mode)', async () => {
      const { app } = buildTestApp();
      const placedNodes = [
        { instanceId: 'n_nav', blockId: 'navbar', name: 'Navbar', category: 'navigation' },
        { instanceId: 'n_hero', blockId: 'hero-section', name: 'Hero Section', category: 'hero' },
        { instanceId: 'n_search', blockId: 'search', name: 'Search Bar', category: 'discovery' },
        { instanceId: 'n_cart', blockId: 'cart-drawer', name: 'Slide-Over Cart', category: 'commerce' },
        { instanceId: 'n_footer', blockId: 'footer', name: 'Footer', category: 'navigation' },
        { instanceId: 'n_dark', blockId: 'dark-mode', name: 'Dark Mode', category: 'system' },
      ];

      const res = await request(app)
        .post('/api/v1/prompts/arrange-canvas')
        .send({
          idea: 'Food website with visual menu discovery, dark mode, footer, and online ordering',
          target: 'web',
          nodes: placedNodes,
        })
        .expect(200);

      expect(res.body.summary).toBeTruthy();
      expect(res.body.stages).toHaveLength(placedNodes.length);
      const validIds = new Set(placedNodes.map((n) => n.instanceId));
      for (const s of res.body.stages) {
        expect(validIds.has(s.instanceId)).toBe(true);
        expect(s.stage).toBeGreaterThanOrEqual(0);
        expect(s.stage).toBeLessThanOrEqual(3);
      }
      expect(Array.isArray(res.body.connections)).toBe(true);
      expect(res.body.connections.length).toBeGreaterThan(0);

      // Every single placed node (including footer & dark-mode) MUST have degree >= 1
      const connectedNodeIds = new Set<string>();
      for (const c of res.body.connections) {
        expect(validIds.has(c.fromInstanceId)).toBe(true);
        expect(validIds.has(c.toInstanceId)).toBe(true);
        expect(c.fromInstanceId).not.toBe(c.toInstanceId);
        expect(c.label).toBeTruthy();
        connectedNodeIds.add(c.fromInstanceId);
        connectedNodeIds.add(c.toInstanceId);
      }
      for (const n of placedNodes) {
        expect(connectedNodeIds.has(n.instanceId)).toBe(true);
      }

      // Rejects empty nodes array
      await request(app)
        .post('/api/v1/prompts/arrange-canvas')
        .send({ idea: 'Food website', target: 'web', nodes: [] })
        .expect(400);
    });
  });

  describe('Stream Resilience & Canvas Architecture Persistence', () => {
    it('recovers transparently when upstream provider drops mid-stream after emitting partial chunks', async () => {
      const recoveredPrompt = [
        'ROLE: Senior full-stack web architect.',
        'GOAL: Build a modular visual architecture web app with resilient streaming.',
        'STACK: React 19, TypeScript, Tailwind CSS, Express.',
        'REQUIREMENTS:',
        '- Interactive dot-grid canvas with drag/click feature blocks.',
        '- Directional connectors linking user and data flows.',
        'DELIVERABLES:',
        '- Verified TypeScript build and unit tests.',
      ].join('\n');

      const generateSpy = vi.fn(async (_req: LLMGenerateRequest) => recoveredPrompt);

      const flakyStreamProvider: LLMProvider = {
        name: 'mock',
        model: 'flaky-stream-test-v1',
        generate: generateSpy,
        async *stream(_req: LLMGenerateRequest, _signal: AbortSignal) {
          yield 'ROLE: Partial chunk before drop ';
          throw new Error('socket hang up / ECONNRESET mid-stream');
        },
      };

      const { app } = buildTestApp({ provider: flakyStreamProvider });

      const res = await request(app)
        .post('/api/v1/prompts/generate')
        .set('Accept', 'text/event-stream')
        .send({
          idea: 'Build a visual architecture builder for web apps',
          target: 'web',
          mode: 'concise',
          stream: true,
        })
        .expect(200);

      expect(generateSpy).toHaveBeenCalledTimes(1);
      expect(res.text).toContain('event: start\n');
      expect(res.text).toContain('event: reset\n');
      expect(res.text).toContain('event: done\n');
      expect(res.text).not.toContain('event: error\n');
      expect(res.text).not.toContain('Stream interrupted by upstream provider');

      const doneBlock = res.text
        .split('\n\n')
        .find((block) => block.startsWith('event: done'));
      expect(doneBlock).toBeTruthy();
      const dataLine = doneBlock!.split('\n').find((l) => l.startsWith('data:'));
      const donePayload = JSON.parse(dataLine!.slice(5).trim());
      expect(donePayload.prompt).toContain('ROLE:');
      expect(donePayload.prompt).toContain('DELIVERABLES:');
    });

    it('persists canvasArchitecture on generate, exposes it in history, and preserves it on regenerate by id', async () => {
      const { app } = buildTestApp();
      const clientId = 'user-canvas-arch-1';

      const architecture = {
        nodes: [
          { instanceId: 'node_navbar_1', blockId: 'navbar', x: 80, y: 64, note: 'Sticky glass header' },
          { instanceId: 'node_hero_1', blockId: 'hero-section', x: 400, y: 64 },
          { instanceId: 'node_cart_1', blockId: 'cart-drawer', x: 720, y: 120 },
        ],
        edges: [
          {
            id: 'edge_1',
            fromNodeId: 'node_navbar_1',
            toNodeId: 'node_hero_1',
            label: 'navigates to',
          },
          {
            id: 'edge_2',
            fromNodeId: 'node_hero_1',
            toNodeId: 'node_cart_1',
            label: 'triggers',
          },
        ],
      };

      const genRes = await request(app)
        .post('/api/v1/prompts/generate')
        .set('x-client-id', clientId)
        .send({
          idea: 'Build a luxury tea atelier storefront with slide-over cart',
          target: 'ecommerce',
          mode: 'balanced',
          stream: false,
          canvasArchitecture: architecture,
        })
        .expect(200);

      expect(genRes.body.canvasArchitecture).toEqual(architecture);

      const historyRes = await request(app)
        .get('/api/v1/history')
        .set('x-client-id', clientId)
        .expect(200);

      expect(historyRes.body.items).toHaveLength(1);
      expect(historyRes.body.items[0].canvasArchitecture).toEqual(architecture);

      // Regenerating by history ID preserves the original blocks architecture
      const regenRes = await request(app)
        .post('/api/v1/prompts/regenerate')
        .set('x-client-id', clientId)
        .send({ id: genRes.body.id, variationSeed: 42, stream: false })
        .expect(200);

      expect(regenRes.body.canvasArchitecture).toEqual(architecture);
    });
  });

  describe('Canvas Idea Validity Analysis & Context-Matched Block Suggestions', () => {
    it('POST /api/v1/prompts/analyze-idea accepts coherent project ideas and rejects gibberish or non-project text', async () => {
      const { app } = buildTestApp();

      // Valid coherent website idea
      const validRes = await request(app)
        .post('/api/v1/prompts/analyze-idea')
        .send({
          idea: 'Build a boutique coffee store with subscriptions, search filters, and dark mode',
          target: 'web',
        })
        .expect(200);

      expect(validRes.body.isValid).toBe(true);
      expect(validRes.body.detectedDomain).toBeTruthy();
      expect(validRes.body.suggestedTarget).toBe('ecommerce');
      expect(Array.isArray(validRes.body.detectedFeatures)).toBe(true);
      expect(validRes.body.detectedFeatures.length).toBeGreaterThan(0);

      // Keyboard mash / gibberish rejected
      const gibberishRes = await request(app)
        .post('/api/v1/prompts/analyze-idea')
        .send({ idea: 'asdfghjkl qwertyuiop zxcvbnm' })
        .expect(200);

      expect(gibberishRes.body.isValid).toBe(false);
      expect(gibberishRes.body.reason).toBeTruthy();
      expect(gibberishRes.body.suggestion).toBeTruthy();

      // Repeated characters rejected
      const spamRes = await request(app)
        .post('/api/v1/prompts/analyze-idea')
        .send({ idea: 'aaaaaaaaaaaa bbbbbbbbbb' })
        .expect(200);

      expect(spamRes.body.isValid).toBe(false);

      // Casual small talk / non-project input rejected
      const chatterRes = await request(app)
        .post('/api/v1/prompts/analyze-idea')
        .send({ idea: 'hello how are you doing today' })
        .expect(200);

      expect(chatterRes.body.isValid).toBe(false);
      expect(chatterRes.body.reason).toBeTruthy();
    });

    it('POST /api/v1/prompts/suggest-blocks rejects gibberish/non-project input and prioritizes explicitly requested features', async () => {
      const { app } = buildTestApp();
      const catalog = [
        { id: 'navbar', name: 'Navbar', category: 'navigation' },
        { id: 'sidebar', name: 'Sidebar Navigation', category: 'navigation' },
        { id: 'hero-section', name: 'Hero Section', category: 'hero' },
        { id: 'authentication', name: 'Authentication', category: 'auth' },
        { id: 'booking-calendar', name: 'Booking Calendar', category: 'commerce' },
        { id: 'dark-mode', name: 'Dark Mode', category: 'system' },
        { id: 'analytics-charts', name: 'Analytics Charts', category: 'content' },
        { id: 'search', name: 'Search', category: 'discovery' },
        { id: 'testimonials', name: 'Testimonials', category: 'content' },
      ];

      // Gibberish rejected with 400 VALIDATION_ERROR
      const badRes = await request(app)
        .post('/api/v1/prompts/suggest-blocks')
        .send({ idea: 'asdfghjkl qwerty', availableBlocks: catalog })
        .expect(400);
      expect(badRes.body.error.code).toBe('VALIDATION_ERROR');

      // Non-project chatter rejected with 400 VALIDATION_ERROR
      const nonProjectRes = await request(app)
        .post('/api/v1/prompts/suggest-blocks')
        .send({ idea: 'hello how are you doing today', availableBlocks: catalog })
        .expect(400);
      expect(nonProjectRes.body.error.code).toBe('VALIDATION_ERROR');

      // Explicit demands in valid brief are matched directly in recommendedBlockIds
      const tailoredRes = await request(app)
        .post('/api/v1/prompts/suggest-blocks')
        .send({
          idea: 'Build a clinic appointment booking website with user login authentication, booking calendar, and dark mode',
          target: 'web',
          availableBlocks: catalog,
        })
        .expect(200);

      expect(tailoredRes.body.recommendedBlockIds).toContain('authentication');
      expect(tailoredRes.body.recommendedBlockIds).toContain('booking-calendar');
      expect(tailoredRes.body.recommendedBlockIds).toContain('dark-mode');

      // Conversational short briefs like "write prompt for food website" must succeed immediately
      const foodAnalyze = await request(app)
        .post('/api/v1/prompts/analyze-idea')
        .send({ idea: 'write prompt for food website', target: 'web' })
        .expect(200);
      expect(foodAnalyze.body.isValid).toBe(true);

      const foodSuggest = await request(app)
        .post('/api/v1/prompts/suggest-blocks')
        .send({
          idea: 'write prompt for food website',
          target: 'web',
          availableBlocks: [
            ...catalog,
            { id: 'facet-filters', name: 'Facet Filters', category: 'discovery' },
            { id: 'product-catalog', name: 'Product Catalog', category: 'commerce' },
            { id: 'cart-drawer', name: 'Cart Drawer', category: 'commerce' },
            { id: 'footer', name: 'Footer', category: 'navigation' },
          ],
        })
        .expect(200);
      expect(foodSuggest.body.recommendedBlockIds.length).toBeGreaterThanOrEqual(4);
      expect(foodSuggest.body.recommendedBlockIds).toContain('navbar');
      expect(foodSuggest.body.recommendedBlockIds).toContain('hero-section');
    });
  });
});
