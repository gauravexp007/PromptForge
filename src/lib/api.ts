import type {
  AnalyzeIdeaRequest,
  AnalyzeIdeaResponse,
  AnalyzeImageRequest,
  AnalyzeImageResponse,
  ArrangeCanvasRequest,
  ArrangeCanvasResponse,
  CreateHistoryRequest,
  CreateSavedRequest,
  ErrorCode,
  ErrorEnvelope,
  FeedbackSummaryResponse,
  GeneratePromptRequest,
  GeneratePromptResponse,
  HealthResponse,
  HistoryItemDTO,
  HistoryListResponse,
  InterviewQuestionsRequest,
  InterviewQuestionsResponse,
  RefinePromptRequest,
  RegeneratePromptRequest,
  SavedItemDTO,
  SavedListResponse,
  ShortenPromptRequest,
  SubmitFeedbackRequest,
  SuggestBlocksRequest,
  SuggestBlocksResponse,
  TemplateDTO,
  TokenCountResponse,
  TranscribeVoiceRequest,
  TranscribeVoiceResponse,
  UpdatePromptMetaRequest,
} from '../../server/types/api';
import { syncServerClockFromResponse } from '../utils/time';
import { getFirebaseIdToken } from './firebase';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
const API_V1 = `${API_BASE}/api/v1`;

// Stable anonymous client partition id (NOT an auth credential)
let cachedClientId: string | null = null;

export function getClientId(): string {
  if (cachedClientId) return cachedClientId;
  try {
    const existing = window.sessionStorage.getItem('pf_anon_client_id');
    if (existing && /^[a-zA-Z0-9_-]{1,64}$/.test(existing)) {
      cachedClientId = existing;
      return existing;
    }
    const generated = `cli_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    window.sessionStorage.setItem('pf_anon_client_id', generated);
    cachedClientId = generated;
    return generated;
  } catch {
    cachedClientId = `cli_${Math.random().toString(36).slice(2, 12)}`;
    return cachedClientId;
  }
}

export function createClientRequestId(): string {
  try {
    return `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  } catch {
    return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: ErrorCode;
  public readonly requestId: string;
  public readonly details?: ErrorEnvelope['error']['details'];
  public readonly retryAfterSeconds?: number;

  constructor(params: {
    status: number;
    code: ErrorCode;
    message: string;
    requestId: string;
    details?: ErrorEnvelope['error']['details'];
    retryAfterSeconds?: number;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
    this.retryAfterSeconds = params.retryAfterSeconds;
  }
}

export function buildApiHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    'X-Request-Id': createClientRequestId(),
    'x-client-id': getClientId(),
    ...extra,
  };
}

export async function buildAuthApiHeaders(
  extra?: Record<string, string>
): Promise<Record<string, string>> {
  const token = await getFirebaseIdToken();
  return buildApiHeaders({
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  });
}

export async function parseErrorResponse(res: Response): Promise<ApiError> {
  const retryHeader = res.headers.get('Retry-After');
  const retryAfterSeconds = retryHeader ? Number(retryHeader) || undefined : undefined;
  const fallbackRequestId = res.headers.get('X-Request-Id') ?? 'req_unknown';

  try {
    const body = (await res.json()) as Partial<ErrorEnvelope>;
    if (body?.error?.code && body.error.message) {
      return new ApiError({
        status: res.status,
        code: body.error.code,
        message: body.error.message,
        requestId: body.error.requestId ?? fallbackRequestId,
        details: body.error.details,
        retryAfterSeconds,
      });
    }
  } catch {
    // Response was not JSON
  }

  return new ApiError({
    status: res.status,
    code: res.status === 429 ? 'RATE_LIMITED' : res.status >= 500 ? 'INTERNAL' : 'VALIDATION_ERROR',
    message: `Request failed with status ${res.status}`,
    requestId: fallbackRequestId,
    retryAfterSeconds,
  });
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const url = `${API_V1}${path}`;
  const maxAttempts = method === 'GET' ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const headers = await buildAuthApiHeaders({
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      });

      const res = await fetch(url, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: options.signal,
      });

      syncServerClockFromResponse(res);

      if (!res.ok) {
        throw await parseErrorResponse(res);
      }

      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      const isLastAttempt = attempt >= maxAttempts;
      if (isLastAttempt) {
        throw new ApiError({
          status: 0,
          code: 'UPSTREAM_ERROR',
          message: 'Network error while reaching PromptForge API. Check your connection and retry.',
          requestId: createClientRequestId(),
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  throw new ApiError({
    status: 0,
    code: 'INTERNAL',
    message: 'Unexpected request failure',
    requestId: createClientRequestId(),
  });
}

export const apiEndpoints = {
  baseV1: API_V1,
  generateUrl: `${API_V1}/prompts/generate`,
  regenerateUrl: `${API_V1}/prompts/regenerate`,
  shortenUrl: `${API_V1}/prompts/shorten`,
  refineUrl: `${API_V1}/prompts/refine`,
};

export const api = {
  health(signal?: AbortSignal): Promise<HealthResponse> {
    return apiFetch<HealthResponse>('/health', { method: 'GET', signal });
  },

  countTokens(text: string, signal?: AbortSignal): Promise<TokenCountResponse> {
    return apiFetch<TokenCountResponse>('/tokens/count', {
      method: 'POST',
      body: { text },
      signal,
    });
  },

  generatePrompt(
    payload: Omit<GeneratePromptRequest, 'stream'>,
    options?: { idempotencyKey?: string; signal?: AbortSignal }
  ): Promise<GeneratePromptResponse> {
    return apiFetch<GeneratePromptResponse>('/prompts/generate', {
      method: 'POST',
      body: { ...payload, stream: false },
      headers: options?.idempotencyKey
        ? { 'Idempotency-Key': options.idempotencyKey }
        : undefined,
      signal: options?.signal,
    });
  },

  regeneratePrompt(
    payload: RegeneratePromptRequest,
    signal?: AbortSignal
  ): Promise<GeneratePromptResponse> {
    return apiFetch<GeneratePromptResponse>('/prompts/regenerate', {
      method: 'POST',
      body: { ...payload, stream: false },
      signal,
    });
  },

  shortenPrompt(
    payload: ShortenPromptRequest,
    signal?: AbortSignal
  ): Promise<GeneratePromptResponse> {
    return apiFetch<GeneratePromptResponse>('/prompts/shorten', {
      method: 'POST',
      body: { ...payload, stream: false },
      signal,
    });
  },

  refinePrompt(
    payload: Omit<RefinePromptRequest, 'stream'>,
    signal?: AbortSignal
  ): Promise<GeneratePromptResponse> {
    return apiFetch<GeneratePromptResponse>('/prompts/refine', {
      method: 'POST',
      body: { ...payload, stream: false },
      signal,
    });
  },

  transcribeVoice(
    payload: TranscribeVoiceRequest,
    signal?: AbortSignal
  ): Promise<TranscribeVoiceResponse> {
    return apiFetch<TranscribeVoiceResponse>('/prompts/transcribe', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  analyzeScreenshot(
    payload: AnalyzeImageRequest,
    signal?: AbortSignal
  ): Promise<AnalyzeImageResponse> {
    return apiFetch<AnalyzeImageResponse>('/prompts/analyze-image', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  generateInterviewQuestions(
    payload: Partial<Pick<InterviewQuestionsRequest, 'target' | 'mode' | 'previousQuestions' | 'sessionSeed'>> & {
      idea: string;
    },
    signal?: AbortSignal
  ): Promise<InterviewQuestionsResponse> {
    return apiFetch<InterviewQuestionsResponse>('/prompts/interview-questions', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  analyzeCanvasIdea(
    payload: Pick<AnalyzeIdeaRequest, 'idea'> & {
      target?: AnalyzeIdeaRequest['target'];
    },
    signal?: AbortSignal
  ): Promise<AnalyzeIdeaResponse> {
    return apiFetch<AnalyzeIdeaResponse>('/prompts/analyze-idea', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  suggestCanvasBlocks(
    payload: Pick<SuggestBlocksRequest, 'idea' | 'availableBlocks'> & {
      target?: SuggestBlocksRequest['target'];
    },
    signal?: AbortSignal
  ): Promise<SuggestBlocksResponse> {
    return apiFetch<SuggestBlocksResponse>('/prompts/suggest-blocks', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  arrangeCanvas(
    payload: Pick<ArrangeCanvasRequest, 'nodes'> & {
      idea?: string;
      target?: ArrangeCanvasRequest['target'];
    },
    signal?: AbortSignal
  ): Promise<ArrangeCanvasResponse> {
    return apiFetch<ArrangeCanvasResponse>('/prompts/arrange-canvas', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  getTemplates(signal?: AbortSignal): Promise<TemplateDTO[]> {
    return apiFetch<TemplateDTO[]>('/templates', { method: 'GET', signal });
  },

  getHistory(
    params?: { limit?: number; cursor?: string },
    signal?: AbortSignal
  ): Promise<HistoryListResponse> {
    const query = new URLSearchParams();
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.cursor) query.set('cursor', params.cursor);
    const qs = query.toString();
    return apiFetch<HistoryListResponse>(`/history${qs ? `?${qs}` : ''}`, {
      method: 'GET',
      signal,
    });
  },

  createHistory(
    payload: CreateHistoryRequest,
    signal?: AbortSignal
  ): Promise<HistoryItemDTO> {
    return apiFetch<HistoryItemDTO>('/history', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  deleteHistoryItem(id: string, signal?: AbortSignal): Promise<{ deleted: true; id: string }> {
    return apiFetch<{ deleted: true; id: string }>(`/history/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      signal,
    });
  },

  updateHistoryMeta(
    id: string,
    payload: UpdatePromptMetaRequest,
    signal?: AbortSignal
  ): Promise<HistoryItemDTO> {
    return apiFetch<HistoryItemDTO>(`/history/${encodeURIComponent(id)}/meta`, {
      method: 'PATCH',
      body: payload,
      signal,
    });
  },

  clearHistory(signal?: AbortSignal): Promise<{ cleared: number }> {
    return apiFetch<{ cleared: number }>('/history', {
      method: 'DELETE',
      signal,
    });
  },

  getSaved(signal?: AbortSignal): Promise<SavedListResponse> {
    return apiFetch<SavedListResponse>('/saved', { method: 'GET', signal });
  },

  createSaved(payload: CreateSavedRequest, signal?: AbortSignal): Promise<SavedItemDTO> {
    return apiFetch<SavedItemDTO>('/saved', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  updateSavedMeta(
    id: string,
    payload: UpdatePromptMetaRequest,
    signal?: AbortSignal
  ): Promise<SavedItemDTO> {
    return apiFetch<SavedItemDTO>(`/saved/${encodeURIComponent(id)}/meta`, {
      method: 'PATCH',
      body: payload,
      signal,
    });
  },

  deleteSavedItem(id: string, signal?: AbortSignal): Promise<{ deleted: true; id: string }> {
    return apiFetch<{ deleted: true; id: string }>(`/saved/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      signal,
    });
  },

  getFeedback(signal?: AbortSignal): Promise<FeedbackSummaryResponse> {
    return apiFetch<FeedbackSummaryResponse>('/feedback', { method: 'GET', signal });
  },

  submitFeedback(
    payload: SubmitFeedbackRequest,
    signal?: AbortSignal
  ): Promise<FeedbackSummaryResponse> {
    return apiFetch<FeedbackSummaryResponse>('/feedback', {
      method: 'POST',
      body: payload,
      signal,
    });
  },
};
