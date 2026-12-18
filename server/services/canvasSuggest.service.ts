import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import type { Logger } from 'pino';
import { z } from 'zod';
import {
  TargetSchema,
  type AnalyzeIdeaRequest,
  type AnalyzeIdeaResponse,
  type ArrangeCanvasConnectionDTO,
  type ArrangeCanvasRequest,
  type ArrangeCanvasResponse,
  type ArrangeCanvasStageDTO,
  type SuggestBlocksRequest,
  type SuggestBlocksResponse,
  type SuggestedBlockConnectionDTO,
  type TargetKey,
} from '../types/api.ts';
import { AppError, extractStatusCode, isAbortError } from '../utils/errors.ts';

interface ModelCandidate {
  model: string;
  thinkingLevel: ThinkingLevel;
  timeoutMs: number;
  backoffMs: number;
}

/**
 * Resilient Gemini candidate schedule proven reliable in live production:
 * - Primary: gemini-3.5-flash-lite (ThinkingLevel.MINIMAL) — fast sub-second to few-second JSON responses.
 * - Progressive retries with backoff absorb brief 503 high-demand spikes automatically.
 * - Secondary fallback: gemini-4-hydrogen (ThinkingLevel.LOW) without deprecated temperature/top_p.
 */
const CANVAS_MODEL_CANDIDATES: readonly ModelCandidate[] = [
  {
    model: 'gemini-3.5-flash-lite',
    thinkingLevel: ThinkingLevel.MINIMAL,
    timeoutMs: 18_000,
    backoffMs: 0,
  },
  {
    model: 'gemini-3.5-flash-lite',
    thinkingLevel: ThinkingLevel.MINIMAL,
    timeoutMs: 18_000,
    backoffMs: 750,
  },
  {
    model: 'gemini-3.5-flash-lite',
    thinkingLevel: ThinkingLevel.MINIMAL,
    timeoutMs: 20_000,
    backoffMs: 1_500,
  },
  {
    model: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.LOW,
    timeoutMs: 20_000,
    backoffMs: 500,
  },
  {
    model: 'gemini-3.5-flash-lite',
    thinkingLevel: ThinkingLevel.MINIMAL,
    timeoutMs: 22_000,
    backoffMs: 2_200,
  },
];

const KNOWN_TECH_ACRONYMS = new Set([
  'ai', 'ml', 'ui', 'ux', 'qa', 'hr', 'pr', 'db', 'os', 'tv', 'dj', 'vr', 'ar', 'xr', '3d',
  'api', 'sdk', 'cli', 'crm', 'erp', 'cms', 'lms', 'pos', 'vpn', 'sql', 'nosql', 'jwt', 'sso',
  'seo', 'rss', 'pwa', 'spa', 'ssr', 'cdn', 'dns', 'ssh', 'git', 'svg', 'png', 'jpg', 'pdf',
  'csv', 'xml', 'css', 'mvp', 'kpi', 'roi', 'b2b', 'b2c', 'd2c', 'saas', 'paas', 'iaas', 'nft',
  'rbac', 'html', 'http', 'https', 'json', 'grpc', 'rest', 'llm', 'mcp', 'gpu', 'cpu', 'iot',
  'usd', 'eur', 'gbp', 'inr', 'gym', 'app', 'web', 'dev', 'ops', 'sync', 'myth', 'rhythm',
]);

const KEYBOARD_MASH_PATTERN =
  /(asdf|sdfg|dfgh|fghj|ghjk|hjkl|qwer|wert|erty|rtyu|tyui|yuio|uiop|zxcv|xcvb|cvbn|vbnm|qazw|wsxe|edcr|lkjh|kjhg|jhgf|hgfd|gfds|fdsa|poiu|oiuy|iuyt|uytre|mnbv|nbvc|bvcx|vcxz)/i;

const REPEATED_CHAR_PATTERN = /(.)\1{4,}/;
const LONG_CONSONANT_RUN_PATTERN = /[bcdfghjklmnpqrstvwxz]{6,}/i;

interface StructuralCheckResult {
  ok: boolean;
  reason?: string;
  suggestion?: string;
}

export function normalizeIdeaTopic(rawIdea: string): string {
  const trimmed = rawIdea.trim();
  const stripped = trimmed.replace(
    /^(?:please\s+)?(?:write|generate|create|make|give\s+me|build|design|draft|craft)\s+(?:a\s+|an\s+|me\s+a\s+|the\s+)?(?:prompt\s+)?(?:for\s+|about\s+|of\s+)?(?:a\s+|an\s+|the\s+)?/i,
    ''
  ).trim();
  return stripped.length >= 3 ? stripped : trimmed;
}

export function runStructuralIdeaCheck(rawIdea: string): StructuralCheckResult {
  const trimmed = rawIdea.trim();
  if (!trimmed) {
    return {
      ok: false,
      reason: 'Please enter a website or app idea first.',
      suggestion: 'Example: "Food website with menu filters and online ordering."',
    };
  }

  if (REPEATED_CHAR_PATTERN.test(trimmed)) {
    return {
      ok: false,
      reason: 'Your input contains repeated characters rather than a project idea.',
      suggestion: 'Describe what kind of website or app you want to build (e.g. "food website").',
    };
  }

  const alphaWords = trimmed.match(/[a-zA-Z]{2,}/g) ?? [];
  if (trimmed.length < 3 || alphaWords.length < 1) {
    return {
      ok: false,
      reason: 'Enter a real website or app topic (e.g. "food website" or "portfolio").',
      suggestion: 'Example: "Food delivery website with menu search and cart."',
    };
  }

  let gibberishCount = 0;
  for (const word of alphaWords) {
    const lower = word.toLowerCase();
    if (KNOWN_TECH_ACRONYMS.has(lower)) continue;
    const isMash = KEYBOARD_MASH_PATTERN.test(lower);
    const hasLongConsonants = LONG_CONSONANT_RUN_PATTERN.test(lower);
    const noVowelsLong = lower.length >= 5 && !/[aeiouy]/.test(lower);
    if (isMash || hasLongConsonants || noVowelsLong) {
      gibberishCount += 1;
    }
  }

  const gibberishRatio = gibberishCount / alphaWords.length;
  if (gibberishRatio >= 0.5 || (alphaWords.length <= 2 && gibberishCount >= 1)) {
    return {
      ok: false,
      reason: 'This looks like random characters rather than a website or app idea.',
      suggestion: 'Describe a real topic like "food website", "SaaS dashboard", or "photography portfolio".',
    };
  }

  return { ok: true };
}

const AnalyzeIdeaOutputSchema = z.object({
  isValid: z.boolean(),
  reason: z.string().trim().min(4).max(260),
  suggestion: z.string().trim().max(220).optional(),
  detectedDomain: z.string().trim().max(70).optional(),
  detectedFeatures: z.array(z.string().trim().min(1).max(48)).max(6).optional().default([]),
  suggestedTarget: z
    .string()
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      const parsed = TargetSchema.safeParse(val.trim().toLowerCase());
      return parsed.success ? parsed.data : undefined;
    }),
});

const SuggestOutputSchema = z.object({
  isValid: z.boolean().optional().default(true),
  validationReason: z.string().trim().max(260).optional(),
  summary: z.string().trim().max(280).optional().default(''),
  suggestedTarget: z
    .string()
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      const parsed = TargetSchema.safeParse(val.trim().toLowerCase());
      return parsed.success ? parsed.data : undefined;
    }),
  recommendedBlockIds: z.array(z.string().trim().min(1).max(60)).max(12).optional().default([]),
  suggestedConnections: z
    .array(
      z.object({
        from: z.string().trim().min(1).max(60),
        to: z.string().trim().min(1).max(60),
        label: z.string().trim().min(1).max(32),
      })
    )
    .max(12)
    .optional()
    .default([]),
});

const ArrangeOutputSchema = z.object({
  summary: z.string().trim().max(260).optional().default(''),
  stages: z
    .array(
      z.object({
        instanceId: z.string().trim().min(1).max(120),
        stage: z.number().int().min(0).max(3),
        order: z.number().int().min(0).max(50).optional().default(0),
      })
    )
    .max(60)
    .optional()
    .default([]),
  connections: z
    .array(
      z.object({
        fromInstanceId: z.string().trim().min(1).max(120),
        toInstanceId: z.string().trim().min(1).max(120),
        label: z.string().trim().min(1).max(32),
      })
    )
    .max(40)
    .optional()
    .default([]),
});

const ALLOWED_FLOW_LABELS = new Set([
  'navigates to',
  'triggers',
  'filters',
  'opens',
  'authenticates',
  'syncs with',
  'flows into',
]);

const CATEGORY_STAGE_FALLBACK: Record<string, number> = {
  navigation: 0,
  auth: 0,
  hero: 1,
  scroll: 1,
  discovery: 2,
  content: 2,
  commerce: 3,
  system: 3,
};

function sanitizeFlowLabel(label: string): string {
  const normalized = label.trim().toLowerCase();
  if (ALLOWED_FLOW_LABELS.has(normalized)) return normalized;
  if (normalized.includes('nav')) return 'navigates to';
  if (normalized.includes('trig')) return 'triggers';
  if (normalized.includes('filt')) return 'filters';
  if (normalized.includes('open')) return 'opens';
  if (normalized.includes('auth')) return 'authenticates';
  if (normalized.includes('sync')) return 'syncs with';
  return 'flows into';
}

interface ConnectableNodeMeta {
  id: string;
  blockId: string;
  category: string;
  stage: number;
}

/**
 * Guarantees every single block in a 2+ node graph participates in at least one
 * architecturally meaningful directional connection (zero orphan blocks like Footer or Dark Mode).
 */
function ensureGraphConnectivity(
  nodes: ConnectableNodeMeta[],
  existingEdges: Array<{ from: string; to: string; label: string }>
): Array<{ from: string; to: string; label: string }> {
  if (nodes.length < 2) return existingEdges;

  const validIds = new Set(nodes.map((n) => n.id));
  const edges: Array<{ from: string; to: string; label: string }> = [];
  const edgeKeys = new Set<string>();
  const degree = new Map<string, number>();
  for (const n of nodes) degree.set(n.id, 0);

  const addEdge = (from: string, to: string, label: string) => {
    if (!validIds.has(from) || !validIds.has(to) || from === to) return;
    const key = `${from}->${to}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ from, to, label: sanitizeFlowLabel(label) });
    degree.set(from, (degree.get(from) ?? 0) + 1);
    degree.set(to, (degree.get(to) ?? 0) + 1);
  };

  for (const e of existingEdges) {
    addEdge(e.from, e.to, e.label);
  }

  const pickPartner = (
    candidates: ConnectableNodeMeta[],
    excludeId: string
  ): ConnectableNodeMeta | undefined => {
    const filtered = candidates.filter((c) => c.id !== excludeId);
    if (filtered.length === 0) return undefined;
    // Prefer already-connected nodes so we grow one unified graph instead of disconnected pairs
    const connected = filtered.filter((c) => (degree.get(c.id) ?? 0) > 0);
    return connected[connected.length - 1] ?? filtered[filtered.length - 1];
  };

  // Process non-footer nodes first so footer can attach cleanly at the end of the flow
  const ordered = [...nodes].sort((a, b) => {
    const aFooter = a.blockId === 'footer' ? 1 : 0;
    const bFooter = b.blockId === 'footer' ? 1 : 0;
    if (aFooter !== bFooter) return aFooter - bFooter;
    return a.stage - b.stage;
  });

  for (const node of ordered) {
    if ((degree.get(node.id) ?? 0) > 0) continue;

    const others = nodes.filter((n) => n.id !== node.id);
    if (others.length === 0) break;

    if (node.blockId === 'footer') {
      // Footer sits at the end of the page flow: connect from a commerce/content/hero block into Footer
      const source =
        pickPartner(
          others.filter((n) => n.category === 'commerce' || n.category === 'content'),
          node.id
        ) ??
        pickPartner(
          others.filter((n) => n.stage === 2 || n.stage === 3),
          node.id
        ) ??
        pickPartner(others, node.id);
      if (source) addEdge(source.id, node.id, 'flows into');
      continue;
    }

    if (node.category === 'system') {
      // System controls (Dark Mode, Notifications, i18n, etc.) hook cleanly from Navigation or Shell
      const navSource =
        pickPartner(
          others.filter((n) => n.blockId === 'navbar' || n.blockId === 'sidebar'),
          node.id
        ) ??
        pickPartner(
          others.filter((n) => n.stage === 0),
          node.id
        ) ??
        pickPartner(others, node.id);
      const label =
        node.blockId === 'dark-mode' || node.blockId === 'notifications'
          ? 'triggers'
          : 'syncs with';
      if (navSource) addEdge(navSource.id, node.id, label);
      continue;
    }

    if (node.category === 'discovery') {
      // Search / Filters filter content or commerce blocks
      const target =
        pickPartner(
          others.filter((n) => n.category === 'commerce' || n.category === 'content'),
          node.id
        ) ??
        pickPartner(
          others.filter((n) => n.stage >= node.stage),
          node.id
        ) ??
        pickPartner(others, node.id);
      if (target) addEdge(node.id, target.id, 'filters');
      continue;
    }

    if (node.stage === 0) {
      const target =
        pickPartner(
          others.filter((n) => n.stage === 1),
          node.id
        ) ??
        pickPartner(
          others.filter((n) => n.stage > 0),
          node.id
        ) ??
        pickPartner(others, node.id);
      const label = node.category === 'auth' ? 'authenticates' : 'navigates to';
      if (target) addEdge(node.id, target.id, label);
      continue;
    }

    if (node.stage === 1) {
      const nextTarget = pickPartner(
        others.filter((n) => n.stage >= 2 && n.blockId !== 'footer'),
        node.id
      );
      if (nextTarget) {
        addEdge(node.id, nextTarget.id, 'flows into');
        continue;
      }
      const prevSource =
        pickPartner(
          others.filter((n) => n.stage === 0),
          node.id
        ) ?? pickPartner(others, node.id);
      if (prevSource) addEdge(prevSource.id, node.id, 'navigates to');
      continue;
    }

    // Stage 2 or 3 content / commerce / conversion blocks: attach from closest preceding stage
    const prevSource =
      pickPartner(
        others.filter((n) => n.stage === node.stage - 1 && n.blockId !== 'footer'),
        node.id
      ) ??
      pickPartner(
        others.filter((n) => n.stage < node.stage && n.blockId !== 'footer'),
        node.id
      ) ??
      pickPartner(
        others.filter((n) => n.blockId !== 'footer'),
        node.id
      ) ??
      pickPartner(others, node.id);

    if (prevSource) {
      const label =
        node.blockId === 'cart-drawer' ||
        node.blockId === 'checkout-flow' ||
        node.blockId === 'booking-calendar'
          ? 'opens'
          : 'flows into';
      addEdge(prevSource.id, node.id, label);
    }
  }

  return edges;
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

function isRetryableFallback(err: unknown): boolean {
  const status = extractStatusCode(err);
  if (status === 404 || status === 400 || status === 429 || status === 503 || status === 500 || status === 502 || status === 504) {
    return true;
  }
  if (isAbortError(err)) return true;
  const msg = err instanceof Error ? err.message : '';
  return /NOT_FOUND|UNAVAILABLE|overloaded|high demand|timeout|timed out|ECONNRESET|fetch failed|503/i.test(msg);
}

function mapCanvasError(err: unknown, contextLabel: 'analyze' | 'suggest' | 'arrange'): AppError {
  if (err instanceof AppError) return err;
  if (isAbortError(err)) {
    return new AppError({
      statusCode: 504,
      code: 'UPSTREAM_TIMEOUT',
      message:
        contextLabel === 'analyze'
          ? 'Idea analysis timed out. Please retry.'
          : contextLabel === 'arrange'
            ? 'Architecture arrangement timed out. Please retry.'
            : 'Block suggestion timed out or was cancelled.',
      cause: err,
    });
  }
  const status = extractStatusCode(err);
  const rawMessage = err instanceof Error ? err.message : '';
  if (status === 429) {
    return new AppError({
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: 'Gemini API rate limit reached. Please wait a moment and try again.',
      retryAfterSeconds: 5,
      cause: err,
    });
  }
  if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage)) {
    return new AppError({
      statusCode: 502,
      code: 'UPSTREAM_ERROR',
      message: 'Gemini API key is missing or invalid. Please check GEMINI_API_KEY in Settings > Secrets.',
      cause: err,
    });
  }
  if (status === 503 || /UNAVAILABLE|high demand|overloaded/i.test(rawMessage)) {
    return new AppError({
      statusCode: 503,
      code: 'UPSTREAM_ERROR',
      message: 'Gemini is momentarily busy. Please retry in a few seconds.',
      retryAfterSeconds: 3,
      cause: err,
    });
  }
  return new AppError({
    statusCode: 502,
    code: 'UPSTREAM_ERROR',
    message:
      contextLabel === 'analyze'
        ? 'Unable to analyze your idea right now. Please retry.'
        : contextLabel === 'arrange'
          ? 'Unable to arrange blocks right now. Please retry in a moment.'
          : 'Unable to suggest blocks right now. Please retry in a moment.',
    cause: err,
  });
}

async function waitWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Mock-mode semantic analyzer used ONLY when LLM_PROVIDER=mock (unit tests).
 */
function buildMockIdeaAnalysis(input: AnalyzeIdeaRequest): Omit<AnalyzeIdeaResponse, 'latencyMs'> {
  const structural = runStructuralIdeaCheck(input.idea);
  if (!structural.ok) {
    return {
      isValid: false,
      reason: structural.reason ?? 'Please enter a valid website or app project idea.',
      suggestion: structural.suggestion,
      model: 'mock-idea-analyzer',
    };
  }

  const low = normalizeIdeaTopic(input.idea).toLowerCase();
  const fullLow = input.idea.toLowerCase();

  // Reject casual greetings, small talk, test filler, or obvious non-project chatter
  const isSmallTalk =
    /^(hi|hello|hey|yo|sup|good morning|good evening|how are you|what is up|testing|test test|hello world|my name is|who are you|what is the weather|tell me a joke)\b/.test(
      fullLow
    ) && fullLow.split(/\s+/).length <= 8;

  const hasProductSignal =
    /\b(website|site|web\s?app|app|platform|store|shop|storefront|ecommerce|e-commerce|saas|dashboard|portal|portfolio|agency|studio|blog|marketplace|booking|reservation|tracker|crm|erp|tool|editor|builder|game|community|forum|social|network|landing|page|directory|catalog|gallery|academy|course|learning|analytics|admin|workspace|kanban|calendar|chat|messaging|clinic|salon|restaurant|cafe|coffee|bakery|food|recipe|kitchen|delivery|menu|dining|hotel|travel|fitness|gym|finance|invoice|budget|podcast|music|streaming|newsletter|docs|documentation|extension|cli|agent|bot|checkout|subscription|membership)\b/.test(
      `${low} ${fullLow}`
    );

  if (isSmallTalk || !hasProductSignal) {
    return {
      isValid: false,
      reason: 'This does not describe a website, app, or software product to build.',
      suggestion:
        'Try naming what you want to build (e.g. "food website", "coffee shop store", or "SaaS dashboard").',
      model: 'mock-idea-analyzer',
    };
  }

  let detectedDomain = 'Web Application';
  let suggestedTarget: TargetKey = input.target ?? 'web';
  if (/\b(food|recipe|menu|dining|restaurant|delivery|kitchen|bakery|cafe)\b/.test(fullLow)) {
    detectedDomain = 'Food & Culinary Platform';
    suggestedTarget = /\b(order|delivery|shop|store|cart)\b/.test(fullLow) ? 'ecommerce' : 'web';
  } else if (/\b(store|shop|storefront|ecommerce|e-commerce|coffee|cart|checkout|boutique|marketplace)\b/.test(fullLow)) {
    detectedDomain = 'E-commerce Storefront';
    suggestedTarget = 'ecommerce';
  } else if (/\b(saas|dashboard|analytics|crm|kanban|workspace|tracker|admin|metrics|invoice)\b/.test(fullLow)) {
    detectedDomain = 'SaaS Workspace';
    suggestedTarget = 'saas';
  } else if (/\b(portfolio|studio|agency|photography|architect|creative|showcase)\b/.test(fullLow)) {
    detectedDomain = 'Creative Portfolio';
    suggestedTarget = 'web';
  } else if (/\b(salon|clinic|hotel|booking|reservation|appointment|spa)\b/.test(fullLow)) {
    detectedDomain = 'Booking & Hospitality';
    suggestedTarget = 'web';
  } else if (/\b(mobile|ios|android)\b/.test(fullLow)) {
    detectedDomain = 'Mobile Application';
    suggestedTarget = 'mobile';
  }

  const detectedFeatures: string[] = [];
  if (/\b(dark\s?mode|theme)\b/.test(fullLow)) detectedFeatures.push('Dark mode');
  if (/\b(auth|login|sign\s?up|account|role|user)\b/.test(fullLow)) detectedFeatures.push('Authentication');
  if (/\b(cart|checkout|buy|purchase|payment|stripe|order|delivery)\b/.test(fullLow)) detectedFeatures.push('Cart & checkout');
  if (/\b(search|filter|facet|cuisine|menu)\b/.test(fullLow)) detectedFeatures.push('Search & filters');
  if (/\b(book|booking|reserv|calendar|appointment)\b/.test(fullLow)) detectedFeatures.push('Booking calendar');
  if (/\b(chart|analytics|metric|report|dashboard)\b/.test(fullLow)) detectedFeatures.push('Analytics charts');
  if (/\b(subscription|pricing|plan|tier)\b/.test(fullLow)) detectedFeatures.push('Subscriptions & pricing');
  if (/\b(horizontal|parallax|scroll|motion|animation)\b/.test(fullLow)) detectedFeatures.push('Scroll motion');
  if (detectedFeatures.length === 0) detectedFeatures.push('Navigation & hero', 'Content discovery');

  return {
    isValid: true,
    reason: `Understood: a ${detectedDomain.toLowerCase()} with essential architecture and flows.`,
    detectedDomain,
    detectedFeatures: detectedFeatures.slice(0, 4),
    suggestedTarget,
    model: 'mock-idea-analyzer',
  };
}

/**
 * Context-aware mock block suggestions used ONLY when LLM_PROVIDER=mock (unit tests).
 */
function buildMockSuggestions(input: SuggestBlocksRequest): Omit<SuggestBlocksResponse, 'latencyMs'> {
  const analysis = buildMockIdeaAnalysis({ idea: input.idea, target: input.target ?? 'web' });
  if (!analysis.isValid) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: analysis.reason,
    });
  }

  const validIds = new Set(input.availableBlocks.map((b) => b.id));
  const low = input.idea.toLowerCase();
  const picked: string[] = [];
  const add = (id: string) => {
    if (validIds.has(id) && !picked.includes(id)) {
      picked.push(id);
    }
  };

  const isFood = /\b(food|recipe|menu|dining|restaurant|cafe|bakery|delivery|kitchen|culinary)\b/.test(
    low
  );
  const isEcommerce = /\b(store|shop|storefront|ecommerce|e-commerce|coffee|roastery|product|cart|checkout|boutique|clothing|marketplace)\b/.test(
    low
  );
  const isSaas = /\b(saas|dashboard|analytics|crm|kanban|workspace|workflow|tracker|admin|metrics|team)\b/.test(
    low
  );
  const isPortfolio = /\b(portfolio|studio|agency|photography|architect|creative|showcase|freelance)\b/.test(
    low
  );
  const isBooking = /\b(omakase|salon|clinic|hotel|booking|reservation|appointment|spa)\b/.test(
    low
  );

  // First honor explicit user demands mentioned in the idea text
  if (/\b(sidebar|drawer nav)\b/.test(low)) add('sidebar');
  if (/\b(navbar|header|top nav)\b/.test(low)) add('navbar');
  if (/\b(auth|login|sign\s?in|sign\s?up|account|role|rbac)\b/.test(low)) add('authentication');
  if (/\b(dark\s?mode|theme\s?toggle|light\s?and\s?dark)\b/.test(low)) add('dark-mode');
  if (/\b(search|instant search)\b/.test(low)) add('search');
  if (/\b(filter|facet|category filter)\b/.test(low)) add('facet-filters');
  if (/\b(horizontal scroll|side scroll)\b/.test(low)) add('horizontal-scroll');
  if (/\b(layering|parallax|sticky stack)\b/.test(low)) add('layering-scroll');
  if (/\b(pricing|subscription|plan|tier)\b/.test(low)) add('pricing-table');
  if (/\b(book|booking|reserv|appointment|calendar|slot)\b/.test(low)) add('booking-calendar');
  if (/\b(cart|bag)\b/.test(low)) add('cart-drawer');
  if (/\b(checkout|payment|stripe)\b/.test(low)) add('checkout-flow');
  if (/\b(chart|analytics|kpi|metric|graph)\b/.test(low)) add('analytics-charts');
  if (/\b(table|spreadsheet|grid data|crud)\b/.test(low)) add('data-table');
  if (/\b(command palette|cmd\+k|shortcut)\b/.test(low)) add('command-palette');
  if (/\b(notification|alert|toast)\b/.test(low)) add('notifications');
  if (/\b(testimonial|review|social proof)\b/.test(low)) add('testimonials');
  if (/\b(gallery|masonry|photo)\b/.test(low)) add('masonry-gallery');
  if (/\b(contact|lead|inquiry|waitlist|newsletter)\b/.test(low)) add('lead-capture');

  let rawConns: SuggestedBlockConnectionDTO[];
  let suggestedTarget: TargetKey = analysis.suggestedTarget ?? input.target ?? 'web';
  let summary: string;

  if (isFood) {
    suggestedTarget = /\b(order|delivery|cart|checkout)\b/.test(low) ? 'ecommerce' : 'web';
    ['navbar', 'hero-section', 'search', 'facet-filters', 'product-catalog', 'cards', 'cart-drawer', 'testimonials', 'footer'].forEach(add);
    rawConns = [
      { from: 'navbar', to: 'search', label: 'triggers' },
      { from: 'hero-section', to: 'product-catalog', label: 'navigates to' },
      { from: 'facet-filters', to: 'product-catalog', label: 'filters' },
      { from: 'product-catalog', to: 'cart-drawer', label: 'opens' },
    ];
    summary = 'Recommended an essential food website architecture with visual menu discovery, dietary/cuisine filters, cart ordering, and diner reviews.';
  } else if (isEcommerce) {
    suggestedTarget = 'ecommerce';
    ['navbar', 'hero-section', 'search', 'facet-filters', 'product-catalog', 'cart-drawer', 'checkout-flow', 'dark-mode'].forEach(add);
    rawConns = [
      { from: 'navbar', to: 'search', label: 'triggers' },
      { from: 'hero-section', to: 'product-catalog', label: 'navigates to' },
      { from: 'facet-filters', to: 'product-catalog', label: 'filters' },
      { from: 'product-catalog', to: 'cart-drawer', label: 'opens' },
      { from: 'cart-drawer', to: 'checkout-flow', label: 'flows into' },
    ];
    summary = 'Matched your storefront brief with product discovery, filtering, slide-over cart, and checkout modules.';
  } else if (isSaas) {
    suggestedTarget = 'saas';
    ['sidebar', 'command-palette', 'authentication', 'analytics-charts', 'data-table', 'search', 'notifications', 'dark-mode'].forEach(add);
    rawConns = [
      { from: 'authentication', to: 'sidebar', label: 'authenticates' },
      { from: 'sidebar', to: 'analytics-charts', label: 'navigates to' },
      { from: 'search', to: 'data-table', label: 'filters' },
      { from: 'command-palette', to: 'data-table', label: 'opens' },
    ];
    summary = 'Matched your SaaS brief with authenticated workspace navigation, live analytics, and searchable data views.';
  } else if (isPortfolio) {
    suggestedTarget = 'web';
    ['navbar', 'hero-section', 'horizontal-scroll', 'layering-scroll', 'masonry-gallery', 'lead-capture', 'dark-mode'].forEach(add);
    rawConns = [
      { from: 'navbar', to: 'hero-section', label: 'navigates to' },
      { from: 'hero-section', to: 'horizontal-scroll', label: 'flows into' },
      { from: 'horizontal-scroll', to: 'masonry-gallery', label: 'opens' },
      { from: 'masonry-gallery', to: 'lead-capture', label: 'triggers' },
    ];
    summary = 'Matched your showcase brief with editorial scroll choreography, visual gallery, and inquiry capture.';
  } else if (isBooking) {
    suggestedTarget = 'web';
    ['navbar', 'hero-section', 'layering-scroll', 'cards', 'booking-calendar', 'testimonials', 'footer'].forEach(add);
    rawConns = [
      { from: 'hero-section', to: 'booking-calendar', label: 'triggers' },
      { from: 'layering-scroll', to: 'cards', label: 'flows into' },
      { from: 'cards', to: 'booking-calendar', label: 'opens' },
    ];
    summary = 'Matched your booking brief with storytelling sections wired directly into live reservation scheduling.';
  } else {
    ['navbar', 'hero-section', 'cards', 'search', 'scroll-reveal', 'lead-capture', 'dark-mode', 'footer'].forEach(add);
    rawConns = [
      { from: 'navbar', to: 'search', label: 'triggers' },
      { from: 'hero-section', to: 'cards', label: 'flows into' },
      { from: 'search', to: 'cards', label: 'filters' },
      { from: 'cards', to: 'lead-capture', label: 'opens' },
    ];
    summary = 'Matched your project brief with a modular foundation covering navigation, content discovery, and conversion.';
  }

  let recommended = picked.slice(0, 8);
  if (recommended.length < 3) {
    recommended = input.availableBlocks.slice(0, Math.min(6, input.availableBlocks.length)).map((b) => b.id);
  }

  const recSet = new Set(recommended);
  const blockCategoryMap = new Map(input.availableBlocks.map((b) => [b.id, b.category]));
  const filteredConns = rawConns.filter(
    (c) => recSet.has(c.from) && recSet.has(c.to) && c.from !== c.to
  );
  const suggestedConnections = ensureGraphConnectivity(
    recommended.map((id) => {
      const cat = blockCategoryMap.get(id) ?? 'content';
      return {
        id,
        blockId: id,
        category: cat,
        stage: CATEGORY_STAGE_FALLBACK[cat] ?? 1,
      };
    }),
    filteredConns
  );

  return {
    summary,
    suggestedTarget,
    recommendedBlockIds: recommended,
    suggestedConnections,
    model: 'mock-canvas-suggest',
  };
}

/**
 * Deterministic workflow-aware arrange + wire builder used ONLY when LLM_PROVIDER=mock (unit tests).
 */
function buildMockArrangeCanvas(
  input: ArrangeCanvasRequest
): Omit<ArrangeCanvasResponse, 'latencyMs'> {
  const stageBuckets: Array<Array<(typeof input.nodes)[number]>> = [[], [], [], []];
  for (const node of input.nodes) {
    const stage = CATEGORY_STAGE_FALLBACK[node.category] ?? 1;
    stageBuckets[stage].push(node);
  }

  const stages: ArrangeCanvasStageDTO[] = [];
  stageBuckets.forEach((bucket, stageIdx) => {
    bucket.forEach((node, orderIdx) => {
      stages.push({
        instanceId: node.instanceId,
        stage: stageIdx,
        order: orderIdx,
      });
    });
  });

  const rawConns: Array<{ from: string; to: string; label: string }> = [];
  const nonEmptyStages = stageBuckets.filter((b) => b.length > 0);
  for (let i = 0; i < nonEmptyStages.length - 1; i += 1) {
    const current = nonEmptyStages[i];
    const next = nonEmptyStages[i + 1];
    current.forEach((fromNode, idx) => {
      const targetNode = next[idx % next.length];
      let label = 'flows into';
      if (fromNode.category === 'auth') label = 'authenticates';
      else if (fromNode.category === 'navigation') label = 'navigates to';
      else if (fromNode.category === 'discovery') label = 'filters';
      else if (targetNode.category === 'commerce') label = 'opens';
      else if (fromNode.category === 'hero') label = 'triggers';
      rawConns.push({ from: fromNode.instanceId, to: targetNode.instanceId, label });
    });
  }

  const stageMap = new Map(stages.map((s) => [s.instanceId, s.stage]));
  const guaranteed = ensureGraphConnectivity(
    input.nodes.map((n) => ({
      id: n.instanceId,
      blockId: n.blockId,
      category: n.category,
      stage: stageMap.get(n.instanceId) ?? CATEGORY_STAGE_FALLBACK[n.category] ?? 1,
    })),
    rawConns
  );

  const connections: ArrangeCanvasConnectionDTO[] = guaranteed.map((c) => ({
    fromInstanceId: c.from,
    toInstanceId: c.to,
    label: c.label,
  }));

  const topic = input.idea.trim() ? normalizeIdeaTopic(input.idea) : 'your project';
  return {
    summary: `Arranged ${input.nodes.length} blocks into a left-to-right ${topic} workflow with ${connections.length} directional connections.`,
    stages,
    connections,
    model: 'mock-canvas-arrange',
  };
}

export class CanvasSuggestService {
  private readonly ai: GoogleGenAI;
  private readonly apiKey: string;
  private readonly isMock: boolean;
  private readonly logger: Logger;

  constructor(options: {
    apiKey: string;
    providerMode: 'gemini' | 'mock';
    logger: Logger;
  }) {
    this.apiKey = options.apiKey;
    this.isMock = options.providerMode === 'mock';
    this.logger = options.logger;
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

  private async runStructuredGeneration<T>(params: {
    systemInstruction: string;
    userInput: string;
    schema: Schema;
    validator: z.ZodType<T>;
    signal: AbortSignal;
    contextLabel: 'analyze' | 'suggest' | 'arrange';
  }): Promise<{ data: T; model: string }> {
    let lastErr: unknown = null;

    for (let i = 0; i < CANVAS_MODEL_CANDIDATES.length; i += 1) {
      const candidate = CANVAS_MODEL_CANDIDATES[i];
      if (params.signal.aborted) {
        throw mapCanvasError(new DOMException('Aborted', 'AbortError'), params.contextLabel);
      }

      if (candidate.backoffMs > 0) {
        await waitWithAbort(candidate.backoffMs, params.signal);
        if (params.signal.aborted) {
          throw mapCanvasError(new DOMException('Aborted', 'AbortError'), params.contextLabel);
        }
      }

      const attemptController = new AbortController();
      const onParentAbort = () => attemptController.abort();
      params.signal.addEventListener('abort', onParentAbort, { once: true });
      const timer = setTimeout(() => attemptController.abort(), candidate.timeoutMs);

      try {
        const response = await this.ai.models.generateContent({
          model: candidate.model,
          contents: params.userInput,
          config: {
            systemInstruction: params.systemInstruction,
            maxOutputTokens: 760,
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
            responseMimeType: 'application/json',
            responseSchema: params.schema,
            abortSignal: attemptController.signal,
          },
        });

        const rawText = stripMarkdownFences(response.text ?? '');
        if (!rawText) {
          throw new Error('Empty model response');
        }

        const parsedJson = JSON.parse(rawText) as unknown;
        const validated = params.validator.parse(parsedJson);
        return { data: validated, model: candidate.model };
      } catch (err) {
        lastErr = err;
        const hasFallback = i < CANVAS_MODEL_CANDIDATES.length - 1;
        this.logger.warn(
          { err, model: candidate.model, attempt: i + 1, context: params.contextLabel, hasFallback },
          'Canvas Gemini generation attempt failed'
        );

        if (params.signal.aborted) {
          throw mapCanvasError(err, params.contextLabel);
        }

        if (
          hasFallback &&
          (isRetryableFallback(err) || err instanceof z.ZodError || err instanceof SyntaxError)
        ) {
          continue;
        }

        throw mapCanvasError(err, params.contextLabel);
      } finally {
        clearTimeout(timer);
        params.signal.removeEventListener('abort', onParentAbort);
      }
    }

    throw mapCanvasError(lastErr, params.contextLabel);
  }

  async analyzeIdea(
    input: AnalyzeIdeaRequest & { signal: AbortSignal }
  ): Promise<AnalyzeIdeaResponse> {
    const startedAt = Date.now();

    const structural = runStructuralIdeaCheck(input.idea);
    if (!structural.ok) {
      return {
        isValid: false,
        reason: structural.reason ?? 'Please enter a valid website or app project idea.',
        suggestion: structural.suggestion,
        model: 'structural-check',
        latencyMs: Date.now() - startedAt,
      };
    }

    if (this.isMock) {
      const mock = buildMockIdeaAnalysis(input);
      return {
        ...mock,
        latencyMs: Date.now() - startedAt,
      };
    }

    this.assertConfigured();

    const coreTopic = normalizeIdeaTopic(input.idea);

    const systemInstruction = [
      'You are PromptForge Idea Analyzer.',
      'Determine whether the user text expresses ANY website, app, tool, store, portfolio, game, or digital product concept — even if brief or phrased conversationally like "write prompt for food website", "make a gym site", or "food website".',
      'Decision rules:',
      '- Set isValid=true for ANY real website/app/software topic, including short or meta-phrased requests ("write prompt for food website", "create a travel blog", "ecommerce store", "hospital app"). NEVER reject just because the user wrote "write prompt for ..." or kept it concise.',
      '- Set isValid=false ONLY for gibberish/keyboard mash, pure greetings/small talk ("hello", "how are you", "testing 123"), or completely nonsensical non-project statements ("my purple elephant eats triangles on mars").',
      '- If isValid=true: write a concise 1-sentence "reason", set "detectedDomain" (2-4 words), extract 2-5 essential features for that domain in "detectedFeatures", and set "suggestedTarget" from [web, mobile, desktop, saas, paas, ecommerce, extension, cli, game, agent].',
      '- If isValid=false: write a short polite "reason" and a 1-sentence "suggestion".',
      '- Output strict JSON matching the schema.',
    ].join('\n');

    const userInput = [
      `Selected platform hint: ${input.target ?? 'web'}`,
      `User text: """${input.idea}"""`,
      ...(coreTopic !== input.idea.trim() ? [`Extracted project topic: """${coreTopic}"""`] : []),
    ].join('\n');

    const schema: Schema = {
      type: Type.OBJECT,
      properties: {
        isValid: { type: Type.BOOLEAN },
        reason: { type: Type.STRING },
        suggestion: { type: Type.STRING },
        detectedDomain: { type: Type.STRING },
        detectedFeatures: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        suggestedTarget: { type: Type.STRING },
      },
      required: ['isValid', 'reason'],
    };

    const { data, model } = await this.runStructuredGeneration({
      systemInstruction,
      userInput,
      schema,
      validator: AnalyzeIdeaOutputSchema,
      signal: input.signal,
      contextLabel: 'analyze',
    });

    return {
      isValid: data.isValid,
      reason: data.reason,
      suggestion: data.isValid ? undefined : data.suggestion,
      detectedDomain: data.isValid ? data.detectedDomain : undefined,
      detectedFeatures: data.isValid ? data.detectedFeatures.slice(0, 5) : undefined,
      suggestedTarget: data.isValid ? data.suggestedTarget : undefined,
      model,
      latencyMs: Date.now() - startedAt,
    };
  }

  async suggestBlocks(
    input: SuggestBlocksRequest & { signal: AbortSignal }
  ): Promise<SuggestBlocksResponse> {
    const startedAt = Date.now();

    const structural = runStructuralIdeaCheck(input.idea);
    if (!structural.ok) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: structural.reason ?? 'Please enter a logical website or app project idea first.',
      });
    }

    if (this.isMock) {
      const mock = buildMockSuggestions(input);
      return {
        ...mock,
        latencyMs: Date.now() - startedAt,
      };
    }

    this.assertConfigured();

    const coreTopic = normalizeIdeaTopic(input.idea);
    const validBlockIds = new Set(input.availableBlocks.map((b) => b.id));
    const catalogCompact = input.availableBlocks
      .map((b) => `${b.id} (${b.category}: ${b.name})`)
      .join(', ');

    const systemInstruction = [
      'You are PromptForge Principal Web & App Architecture Advisor.',
      'Given a user brief (which may be brief or phrased like "write prompt for food website" or "gym site") and a catalog of feature block IDs:',
      '1. Understand the real-world product domain immediately. Accept short and conversational briefs ("write prompt for food website" => Food / Culinary website). ONLY set isValid=false if the text is pure gibberish, keyboard mash, casual small talk ("hello how are you"), or surreal nonsense with no website/app topic.',
      '2. Identify the essential, industry-standard architecture and features needed for a great website/app in that domain (e.g. a food website needs navigation, hero showcase, search, cuisine/dietary filters, menu/dish catalog or cards, cart/ordering or reservations, reviews/testimonials, footer), PLUS every explicit feature requested by the user (dark mode, auth, booking, charts, horizontal scroll, etc.).',
      '3. Pick the 6 to 8 MOST essential block IDs verbatim from the provided catalog and wire directional connections so EVERY SINGLE recommended block has at least one connection (incoming or outgoing). Zero isolated/orphan blocks — including Footer (connect content/conversion block -> Footer), Testimonials, and Dark Mode (connect Navbar -> Dark Mode).',
      'Rules:',
      '- ONLY use block IDs that exist verbatim in the provided catalog.',
      '- Choose connection labels from: "navigates to", "triggers", "filters", "opens", "authenticates", "syncs with", "flows into".',
      '- Write one crisp, helpful sentence in "summary" explaining the core architecture recommended for this domain.',
      '- Output strict JSON matching the schema.',
    ].join('\n');

    const userInput = [
      `Target platform: ${input.target ?? 'web'}`,
      `User brief: """${input.idea}"""`,
      ...(coreTopic !== input.idea.trim() ? [`Core topic: """${coreTopic}"""`] : []),
      `Catalog: ${catalogCompact}`,
    ].join('\n');

    const schema: Schema = {
      type: Type.OBJECT,
      properties: {
        isValid: { type: Type.BOOLEAN },
        validationReason: { type: Type.STRING },
        summary: { type: Type.STRING },
        suggestedTarget: { type: Type.STRING },
        recommendedBlockIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        suggestedConnections: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              from: { type: Type.STRING },
              to: { type: Type.STRING },
              label: { type: Type.STRING },
            },
            required: ['from', 'to', 'label'],
          },
        },
      },
      required: ['isValid', 'summary', 'recommendedBlockIds', 'suggestedConnections'],
    };

    const { data, model } = await this.runStructuredGeneration({
      systemInstruction,
      userInput,
      schema,
      validator: SuggestOutputSchema,
      signal: input.signal,
      contextLabel: 'suggest',
    });

    if (!data.isValid) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message:
          data.validationReason?.trim() ||
          'Please enter a logical website or app project idea before suggesting blocks.',
      });
    }

    // Strictly keep only valid catalog IDs and deduplicate
    const uniqueValidIds = Array.from(
      new Set(data.recommendedBlockIds.filter((id) => validBlockIds.has(id)))
    ).slice(0, 10);

    if (uniqueValidIds.length === 0) {
      throw new AppError({
        statusCode: 502,
        code: 'UPSTREAM_ERROR',
        message: 'Could not map matching blocks for this brief. Please refine your idea and retry.',
      });
    }

    const idSet = new Set(uniqueValidIds);
    const catalogCategoryMap = new Map(input.availableBlocks.map((b) => [b.id, b.category]));
    const rawValidConnections = data.suggestedConnections
      .filter((c) => idSet.has(c.from) && idSet.has(c.to) && c.from !== c.to)
      .slice(0, 14);

    // Guarantee zero orphan blocks (every recommended block participates in at least one connection)
    const cleanConnections = ensureGraphConnectivity(
      uniqueValidIds.map((id) => {
        const cat = catalogCategoryMap.get(id) ?? 'content';
        return {
          id,
          blockId: id,
          category: cat,
          stage: CATEGORY_STAGE_FALLBACK[cat] ?? 1,
        };
      }),
      rawValidConnections
    );

    return {
      summary:
        data.summary.trim() ||
        'Tailored modular architecture matching the features and flow in your project brief.',
      suggestedTarget: data.suggestedTarget,
      recommendedBlockIds: uniqueValidIds,
      suggestedConnections: cleanConnections,
      model,
      latencyMs: Date.now() - startedAt,
    };
  }

  async arrangeCanvas(
    input: ArrangeCanvasRequest & { signal: AbortSignal }
  ): Promise<ArrangeCanvasResponse> {
    const startedAt = Date.now();

    if (input.nodes.length === 1) {
      return {
        summary: 'Centered your block on the canvas.',
        stages: [{ instanceId: input.nodes[0].instanceId, stage: 0, order: 0 }],
        connections: [],
        model: 'local-single-node',
        latencyMs: Date.now() - startedAt,
      };
    }

    if (this.isMock) {
      const mock = buildMockArrangeCanvas(input);
      return {
        ...mock,
        latencyMs: Date.now() - startedAt,
      };
    }

    this.assertConfigured();

    const coreTopic = input.idea.trim() ? normalizeIdeaTopic(input.idea) : '';
    const validInstanceIds = new Set(input.nodes.map((n) => n.instanceId));
    const nodeManifest = input.nodes
      .map((n) => {
        const notePart = n.note?.trim() ? ` | note: ${n.note.trim()}` : '';
        return `${n.instanceId} => ${n.name} (${n.category}${notePart})`;
      })
      .join('\n');

    const systemInstruction = [
      'You are PromptForge Principal Web & Product Architecture Organizer.',
      'Your task: given a user website/app idea and the exact blocks currently placed on their visual canvas, design the cleanest real-world user workflow architecture by:',
      '1. Assigning EVERY placed instanceId to a left-to-right architectural workflow stage (0, 1, 2, or 3) and vertical order (0, 1, 2...) tailored to the user idea:',
      '   - stage 0: Entry, Navigation, Authentication, Command/Shell',
      '   - stage 1: Hero, Storytelling, Scroll Choreography, Onboarding',
      '   - stage 2: Core Discovery, Search/Filters, Catalog, Content, Data Tables, Analytics',
      '   - stage 3: Conversion, Cart, Checkout, Booking, Lead Capture, Notifications, Theme/System, Footer',
      '2. Creating clean directional workflow connections between the placed instanceIds that reflect how real production websites/apps in this domain operate (e.g., Navbar -> Search [triggers], Hero -> Product Catalog [navigates to], Filters -> Catalog [filters], Catalog -> Cart [opens], Cart -> Checkout [flows into], Content/Catalog -> Footer [flows into], Navbar -> Dark Mode [triggers]).',
      'CRITICAL CONNECTIVITY RULE:',
      '- EVERY SINGLE placed instanceId MUST appear in at least one connection (as fromInstanceId or toInstanceId). NEVER leave ANY block unconnected or isolated — including Footer, Testimonials, Dark Mode, Notifications, or System blocks!',
      'Rules:',
      '- ONLY output instanceIds that exist verbatim in the placed blocks list.',
      '- Never connect a block to itself or create redundant circular loops; keep the diagram clean and readable.',
      '- Choose connection labels strictly from: "navigates to", "triggers", "filters", "opens", "authenticates", "syncs with", "flows into".',
      '- Write a concise 1-sentence "summary" describing the arranged architecture flow for this project.',
      '- Output strict JSON matching the schema.',
    ].join('\n');

    const userInput = [
      `Target platform: ${input.target ?? 'web'}`,
      `Project idea: """${coreTopic || 'Modern interactive web application'}"""`,
      'Placed blocks (instanceId => Name (category)):',
      nodeManifest,
    ].join('\n');

    const schema: Schema = {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        stages: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              instanceId: { type: Type.STRING },
              stage: { type: Type.INTEGER },
              order: { type: Type.INTEGER },
            },
            required: ['instanceId', 'stage', 'order'],
          },
        },
        connections: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              fromInstanceId: { type: Type.STRING },
              toInstanceId: { type: Type.STRING },
              label: { type: Type.STRING },
            },
            required: ['fromInstanceId', 'toInstanceId', 'label'],
          },
        },
      },
      required: ['summary', 'stages', 'connections'],
    };

    const { data, model } = await this.runStructuredGeneration({
      systemInstruction,
      userInput,
      schema,
      validator: ArrangeOutputSchema,
      signal: input.signal,
      contextLabel: 'arrange',
    });

    // Guarantee every placed node receives a valid stage + vertical order
    const stageById = new Map<string, ArrangeCanvasStageDTO>();
    for (const item of data.stages) {
      if (!validInstanceIds.has(item.instanceId) || stageById.has(item.instanceId)) continue;
      stageById.set(item.instanceId, {
        instanceId: item.instanceId,
        stage: Math.max(0, Math.min(3, Math.round(item.stage))),
        order: Math.max(0, Math.round(item.order ?? 0)),
      });
    }

    input.nodes.forEach((node, idx) => {
      if (!stageById.has(node.instanceId)) {
        stageById.set(node.instanceId, {
          instanceId: node.instanceId,
          stage: CATEGORY_STAGE_FALLBACK[node.category] ?? 1,
          order: 20 + idx,
        });
      }
    });

    const stages = Array.from(stageById.values());

    // Sanitize connections AND guarantee every single placed block has >= 1 connection (zero orphans)
    const rawConnections = data.connections
      .filter(
        (c) =>
          validInstanceIds.has(c.fromInstanceId) &&
          validInstanceIds.has(c.toInstanceId) &&
          c.fromInstanceId !== c.toInstanceId
      )
      .map((c) => ({
        from: c.fromInstanceId,
        to: c.toInstanceId,
        label: c.label,
      }));

    const guaranteed = ensureGraphConnectivity(
      input.nodes.map((n) => ({
        id: n.instanceId,
        blockId: n.blockId,
        category: n.category,
        stage: stageById.get(n.instanceId)?.stage ?? CATEGORY_STAGE_FALLBACK[n.category] ?? 1,
      })),
      rawConnections
    );

    const connections: ArrangeCanvasConnectionDTO[] = guaranteed.map((c) => ({
      fromInstanceId: c.from,
      toInstanceId: c.to,
      label: c.label,
    }));

    return {
      summary:
        data.summary.trim() ||
        `Arranged ${stages.length} blocks and wired ${connections.length} workflow connections.`,
      stages,
      connections,
      model,
      latencyMs: Date.now() - startedAt,
    };
  }
}
