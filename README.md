# PromptForge

PromptForge turns rough build ideas into compact, structured, token-efficient prompts for AI coding agents. It ships with a React + Vite + TypeScript UI and a layered Express + TypeScript backend designed with clean swappable seams for Firebase Auth and Firestore.

## Architecture

```text
server.ts                           # Unified full-stack server (Express + Vite on port 3000)
server/
  server.ts                         # Standalone API server (port 8080, 10s SIGTERM/SIGINT drain)
  app.ts                            # Testable Express app factory
  config/env.ts                     # Zod-validated environment config (fails fast on boot)
  routes/                           # Thin route handlers: validate -> service -> respond
    health.routes.ts
    prompts.routes.ts
    tokens.routes.ts
    templates.routes.ts
    history.routes.ts
    saved.routes.ts
  services/
    promptEngine.service.ts         # Orchestration, SSE, retries, timeout, concurrency, idempotency
    tokenizer.service.ts            # Fast js-tiktoken (cl100k_base) with chars/4 fallback
    template.service.ts             # Curated build templates
  engine/
    systemPrompt.ts                 # ENGINE_SYSTEM_PROMPT placeholder (replace with final prompt)
    postProcess.ts                  # Strips fluff/markdown, dedupes lines, enforces token budgets
    modes.ts                        # concise | balanced | detailed budgets & rules
    targets.ts                      # web | mobile | api | game | agent presets
  providers/
    llm.provider.ts                 # Swappable LLMProvider interface
    gemini.provider.ts              # @google/genai provider (GEMINI_API_KEY)
    mock.provider.ts                # Deterministic mock provider (LLM_PROVIDER=mock or missing dev key)
  repositories/                     # Persistence seams (bounded LRU in-memory stores)
    history.repository.ts           # HistoryRepository interface + InMemoryHistoryRepository
    saved.repository.ts             # SavedRepository interface + InMemorySavedRepository
  middleware/
    requestId.ts, auth.ts, validate.ts, rateLimit.ts, timeout.ts, notFound.ts, errorHandler.ts
  types/
    api.ts                          # Shared DTO types + Zod schemas (reused by frontend)
    express.d.ts
  utils/
    errors.ts, ids.ts, logger.ts, retry.ts, sse.ts
src/
  lib/api.ts                        # Typed fetch wrapper (X-Request-Id, x-client-id, ApiError)
  lib/sse.ts                        # POST-capable fetch SSE stream reader
  hooks/                            # useGeneratePrompt, useTokenCount, useHistory, useSaved, useTemplates
  components/                       # PromptForge UI components
tests/
  api.test.ts                       # Vitest + Supertest integration suite
```

## Quick Start

1. Copy `.env.example` to `.env` (works immediately with `LLM_PROVIDER=mock`, or set `GEMINI_API_KEY` for live Gemini generation).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the unified full-stack app (Express API + Vite frontend on port 3000):
   ```bash
   LLM_PROVIDER=mock npm run dev
   ```
   Or run the API and Vite dev servers separately (with Vite `/api` proxy -> `http://localhost:8080`):
   ```bash
   # Terminal 1
   LLM_PROVIDER=mock npm run dev:api

   # Terminal 2
   npm run dev:client
   ```
4. Run tests, typecheck, and production build:
   ```bash
   npm test
   npm run lint
   npm run build
   ```

## API Reference (`/api/v1`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Service status, uptime, version, and active provider (`gemini` \| `mock`) |
| `POST` | `/api/v1/tokens/count` | Fast token count (`{ text }` -> `{ tokens }`) via `js-tiktoken` |
| `POST` | `/api/v1/prompts/generate` | Generate optimized prompt (JSON or SSE stream via `stream: true` / `Accept: text/event-stream`). Supports `Idempotency-Key` header |
| `POST` | `/api/v1/prompts/regenerate` | Regenerate from history `{ id }` or `{ idea, target, mode, variationSeed? }` (JSON or SSE) |
| `POST` | `/api/v1/prompts/shorten` | Compress an existing prompt by `targetReductionPercent` (default 30%) while preserving build requirements |
| `GET` | `/api/v1/templates` | List seeded build prompt templates |
| `GET` | `/api/v1/history?limit&cursor` | Cursor-paginated history for the current user |
| `POST` | `/api/v1/history` | Manually append a history record |
| `DELETE` | `/api/v1/history/:id` | Delete a single history record |
| `DELETE` | `/api/v1/history` | Clear all history for the current user |
| `GET` | `/api/v1/saved` | List saved prompts for the current user |
| `POST` | `/api/v1/saved` | Bookmark a prompt by `{ promptId }` or `{ prompt, title? }` |
| `DELETE` | `/api/v1/saved/:id` | Remove a saved prompt |

All error responses return a uniform envelope with matching HTTP status codes and `X-Request-Id` header:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Idea is required",
    "requestId": "req_a1b2c3d4e5f6g7h8"
  }
}
```

## Firebase Migration Guide

Persistence and authentication are intentionally isolated behind interfaces keyed by `req.user.id` so Firebase can be dropped in without touching routes, services, engine logic, or UI components.

### Files to Replace / Implement
1. **`server/repositories/history.repository.ts`**
   - Implement `FirestoreHistoryRepository implements HistoryRepository` targeting `users/{userId}/history/{id}`.
   - Pass the new repository instance into `createApp({ historyRepo })`.
2. **`server/repositories/saved.repository.ts`**
   - Implement `FirestoreSavedRepository implements SavedRepository` targeting `users/{userId}/saved/{id}`.
   - Pass the new repository instance into `createApp({ savedRepo })`.
3. **`server/middleware/auth.ts`**
   - Implement `FirebaseTokenVerifier implements TokenVerifier` calling `firebase-admin`'s `getAuth().verifyIdToken(token)` and returning `{ uid: decoded.uid }`.
   - Pass `tokenVerifier` into `createApp({ tokenVerifier })` (and remove the anonymous `x-client-id` fallback once login is required).
4. **`server/engine/systemPrompt.ts`**
   - Replace the placeholder `ENGINE_SYSTEM_PROMPT` string with your final production system prompt.

### Files That Stay Unchanged
- All routes (`server/routes/*.ts`) — they only read `req.user.id` and call services/repositories.
- Core prompt orchestration (`server/services/promptEngine.service.ts`, `tokenizer.service.ts`, `template.service.ts`).
- Prompt engine rules (`server/engine/modes.ts`, `targets.ts`, `postProcess.ts`).
- LLM providers (`server/providers/*.ts`), middleware (`requestId`, `validate`, `rateLimit`, `timeout`, `errorHandler`), and shared DTOs (`server/types/api.ts`).
- Frontend API client, SSE reader, hooks, and UI components (`src/lib/*`, `src/hooks/*`, `src/components/*`). Simply pass the Firebase ID token in `Authorization: Bearer <token>` inside `src/lib/api.ts`.
