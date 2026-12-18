import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Logger } from 'pino';
import { z } from 'zod';
import {
  TargetSchema,
  type InterviewProjectBriefDTO,
  type InterviewQuestionDTO,
  type InterviewQuestionDimension,
  type InterviewQuestionsRequest,
  type InterviewQuestionsResponse,
  type TargetKey,
} from '../types/api.ts';
import { AppError, extractStatusCode, isAbortError } from '../utils/errors.ts';

interface InterviewModelCandidate {
  model: string;
  thinkingLevel: ThinkingLevel;
  timeoutMs: number;
}

/**
 * Primary ultra-fast model (gemini-3.5-flash-lite + ThinkingLevel.MINIMAL) delivers
 * structured project brief + 5 questions in ~1-3 seconds.
 * Automatic fallback to gemini-4-hydrogen (ThinkingLevel.LOW) only if primary fails.
 */
const INTERVIEW_CANDIDATES: readonly InterviewModelCandidate[] = [
  {
    model: 'gemini-3.5-flash-lite',
    thinkingLevel: ThinkingLevel.MINIMAL,
    timeoutMs: 14_000,
  },
  {
    model: 'gemini-3.5-flash-lite',
    thinkingLevel: ThinkingLevel.MINIMAL,
    timeoutMs: 14_000,
  },
  {
    model: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.LOW,
    timeoutMs: 22_000,
  },
];

const QuestionOptionSchema = z.object({
  value: z.string().trim().min(1).max(120),
  label: z.string().trim().min(1).max(120),
  hint: z.string().trim().max(140).optional(),
});

const InterviewQuestionOutputSchema = z.object({
  id: z.string().trim().min(1).max(60),
  dimension: z.enum(['purpose', 'audience_scope', 'visual_style', 'functionality', 'layout']),
  type: z.enum(['radio', 'multi', 'text']),
  question: z.string().trim().min(6).max(220),
  helperText: z.string().trim().max(180).optional(),
  placeholder: z.string().trim().max(180).optional(),
  options: z.array(QuestionOptionSchema).max(8).optional(),
  required: z.boolean().optional(),
});

const InterviewBriefOutputSchema = z.object({
  title: z.string().trim().min(2).max(90),
  domain: z.string().trim().min(2).max(60),
  overview: z.string().trim().min(10).max(420),
  highlights: z.array(z.string().trim().min(2).max(110)).min(2).max(4),
});

const InterviewOutputSchema = z.object({
  summary: z.string().trim().min(4).max(320),
  brief: InterviewBriefOutputSchema.optional(),
  suggestedTarget: z
    .string()
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      const parsed = TargetSchema.safeParse(val.trim().toLowerCase());
      return parsed.success ? parsed.data : undefined;
    }),
  questions: z.array(InterviewQuestionOutputSchema).length(5),
});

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

function isRetryableModelFallback(err: unknown): boolean {
  const status = extractStatusCode(err);
  if (status === 404 || status === 400 || status === 429 || status === 503 || status === 500) {
    return true;
  }
  if (isAbortError(err)) return true;
  const msg = err instanceof Error ? err.message : '';
  return /NOT_FOUND|UNAVAILABLE|overloaded|high demand|timeout|timed out/i.test(msg);
}

function mapInterviewError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (isAbortError(err)) {
    return new AppError({
      statusCode: 504,
      code: 'UPSTREAM_TIMEOUT',
      message: 'Question generation timed out or was cancelled.',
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

  if (status === 408 || status === 504) {
    return new AppError({
      statusCode: 504,
      code: 'UPSTREAM_TIMEOUT',
      message: 'Generating discovery questions timed out before completing.',
      cause: err,
    });
  }

  if (status === 503 || /UNAVAILABLE|high demand|overloaded/i.test(rawMessage)) {
    return new AppError({
      statusCode: 503,
      code: 'UPSTREAM_ERROR',
      message: 'Gemini is temporarily busy. Please retry in a few seconds.',
      retryAfterSeconds: 3,
      cause: err,
    });
  }

  return new AppError({
    statusCode: 502,
    code: 'UPSTREAM_ERROR',
    message: 'Unable to generate tailored discovery questions right now. Please try again.',
    cause: err,
  });
}

function inferTopicPhrase(idea: string): string {
  const cleaned = idea
    .replace(/^(build|create|design|make|develop)\s+(a|an|the)?\s*/i, '')
    .trim();
  const short = cleaned.split(/[.,;\n]/)[0]?.trim() || cleaned;
  if (short.length <= 58) return short || 'this project';
  return `${short.slice(0, 55).trim()}…`;
}

function toTitleCase(input: string): string {
  return input
    .split(/\s+/)
    .slice(0, 6)
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : ''))
    .join(' ');
}

function inferDomainHints(idea: string): {
  isEcommerce: boolean;
  isSaas: boolean;
  isEdu: boolean;
  isPortfolio: boolean;
  isCommunity: boolean;
} {
  const low = idea.toLowerCase();
  return {
    isEcommerce: /\b(store|shop|ecommerce|e-commerce|bakery|coffee|roastery|product|cart|checkout|menu|ordering|boutique|clothing|catalog)\b/.test(
      low
    ),
    isSaas: /\b(saas|dashboard|analytics|crm|kanban|workspace|workflow|tracker|admin|billing|metrics|team)\b/.test(
      low
    ),
    isEdu: /\b(learn|course|school|tutor|education|quiz|academy|study|lesson|flashcard|docs)\b/.test(
      low
    ),
    isPortfolio: /\b(portfolio|agency|studio|photography|showcase|resume|personal|freelance|architect)\b/.test(
      low
    ),
    isCommunity: /\b(community|social|forum|chat|event|club|members|feed|network)\b/.test(low),
  };
}

function buildFallbackBrief(idea: string, target: TargetKey): InterviewProjectBriefDTO {
  const topic = inferTopicPhrase(idea);
  const hints = inferDomainHints(idea);

  if (hints.isEcommerce) {
    return {
      title: toTitleCase(topic),
      domain: 'Digital Commerce',
      overview: `A conversion-focused storefront concept centered on ${topic}, balancing editorial brand storytelling with frictionless product discovery and checkout.`,
      highlights: [
        'Curated catalog & variant selection',
        'Streamlined cart and checkout journey',
        'Responsive brand storytelling & trust cues',
      ],
    };
  }
  if (hints.isSaas) {
    return {
      title: toTitleCase(topic),
      domain: 'SaaS Workspace',
      overview: `A structured operational workspace built around ${topic}, prioritizing rapid data visibility, clean workflow execution, and scalable team controls.`,
      highlights: [
        'Real-time KPI & activity visibility',
        'Fast filtering and structured views',
        'Role-ready architecture & clean state handling',
      ],
    };
  }
  if (hints.isEdu) {
    return {
      title: toTitleCase(topic),
      domain: 'Learning Platform',
      overview: `An interactive learning experience for ${topic}, structured around clear progression, engaging practice loops, and searchable reference material.`,
      highlights: [
        'Modular lessons & progress tracking',
        'Interactive exercises with instant feedback',
        'Focused distraction-free reading layout',
      ],
    };
  }
  if (hints.isPortfolio) {
    return {
      title: toTitleCase(topic),
      domain: 'Editorial Showcase',
      overview: `A refined showcase tailored to ${topic}, designed to spotlight flagship work, communicate distinct craft, and convert visitors into inquiries.`,
      highlights: [
        'Flagship case studies & visual hierarchy',
        'Memorable typography & fluid transitions',
        'Clear project inquiry & booking flow',
      ],
    };
  }
  return {
    title: toTitleCase(topic),
    domain: target === 'mobile' ? 'Mobile Product' : 'Web Experience',
    overview: `A tailored ${target} product concept for ${topic}, focused on clear user goals, cohesive visual craft, and lean technical architecture.`,
    highlights: [
      'Goal-driven information hierarchy',
      'Cohesive visual system & responsive layout',
      'Clean interactive flows & edge-state handling',
    ],
  };
}

function pickNonRepeating(variants: string[], previousNormalized: Set<string>, seed: number): string {
  const offset = Math.abs(seed) % variants.length;
  for (let i = 0; i < variants.length; i += 1) {
    const candidate = variants[(offset + i) % variants.length];
    if (!previousNormalized.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return variants[offset];
}

/**
 * Deterministic domain-aware mock question builder used ONLY when LLM_PROVIDER=mock (tests / offline dev).
 * Produces an analyzed project brief + 5 tailored, non-repeating questions spanning radio, multi, and text types.
 */
function buildMockInterviewQuestions(
  input: InterviewQuestionsRequest
): Omit<InterviewQuestionsResponse, 'latencyMs'> {
  const topic = inferTopicPhrase(input.idea);
  const hints = inferDomainHints(input.idea);
  const prevSet = new Set((input.previousQuestions ?? []).map((q) => q.trim().toLowerCase()));
  const seed = input.sessionSeed ?? input.idea.length;
  const suggestedTarget: TargetKey = hints.isEcommerce
    ? 'ecommerce'
    : hints.isSaas
      ? 'saas'
      : input.target ?? 'web';

  const q1Text = pickNonRepeating(
    [
      `What is the main outcome you want visitors to achieve with "${topic}"?`,
      `Which primary goal matters most for "${topic}" at launch?`,
      `How should "${topic}" primarily serve your users or business?`,
    ],
    prevSet,
    seed
  );

  const q2Text = pickNonRepeating(
    [
      `Which key capabilities or sections should be included in "${topic}"?`,
      `Select the core modules and interactive features you want inside "${topic}".`,
      `What essential building blocks must "${topic}" ship with on day one?`,
    ],
    prevSet,
    seed + 1
  );

  const q3Text = pickNonRepeating(
    [
      `Which visual direction best matches the tone of "${topic}"?`,
      `What aesthetic feel should define the look and craft of "${topic}"?`,
      `How would you like the visual style of "${topic}" to come across?`,
    ],
    prevSet,
    seed + 2
  );

  const q4Text = pickNonRepeating(
    [
      `How deep should the technical functionality and interactivity go?`,
      `What level of engineering complexity do you need for this build?`,
      `Which functional tier best fits how people will use "${topic}"?`,
    ],
    prevSet,
    seed + 3
  );

  const q5Text = pickNonRepeating(
    [
      `Describe your preferred layout (single-page, multi-page, landing, or sidebar dashboard) and any brand or audience notes for "${topic}".`,
      `Share any layout preference, brand name, target audience, or must-have detail for "${topic}".`,
      `What navigation structure and brand specifics should guide "${topic}"?`,
    ],
    prevSet,
    seed + 4
  );

  const multiOptions = hints.isEcommerce
    ? [
        { value: 'Filterable catalog & variants', label: 'Filterable catalog & variants', hint: 'Categories, sizing, live search' },
        { value: 'Slide-over cart & checkout', label: 'Slide-over cart & checkout', hint: 'Quantities, promo codes, summary' },
        { value: 'Customer reviews & ratings', label: 'Customer reviews & ratings', hint: 'Verified social proof cards' },
        { value: 'Order tracking & accounts', label: 'Order tracking & accounts', hint: 'Saved items and order history' },
        { value: 'Editorial lookbook & story', label: 'Editorial lookbook & story', hint: 'Rich photography & brand craft' },
      ]
    : hints.isSaas
      ? [
          { value: 'KPI charts & live filters', label: 'KPI charts & live filters', hint: 'Date ranges, breakdowns, exports' },
          { value: 'Role-based workspaces', label: 'Role-based workspaces', hint: 'Teams, permissions, invitations' },
          { value: 'Searchable data tables', label: 'Searchable data tables', hint: 'Sorting, inline edit, bulk actions' },
          { value: 'Command palette & shortcuts', label: 'Command palette & shortcuts', hint: 'Fast keyboard-first navigation' },
          { value: 'Notifications & activity feed', label: 'Notifications & activity feed', hint: 'Real-time updates and audit trail' },
        ]
      : hints.isEdu
        ? [
            { value: 'Structured lessons & progress', label: 'Structured lessons & progress', hint: 'Modules, completion tracking' },
            { value: 'Interactive quizzes & feedback', label: 'Interactive quizzes & feedback', hint: 'Instant checks and explanations' },
            { value: 'Searchable resource library', label: 'Searchable resource library', hint: 'Tags, bookmarks, downloads' },
            { value: 'Certificates & milestones', label: 'Certificates & milestones', hint: 'Streaks and earned badges' },
            { value: 'Discussion Q&A threads', label: 'Discussion Q&A threads', hint: 'Peer and instructor answers' },
          ]
        : [
            { value: 'Interactive showcase & filters', label: 'Interactive showcase & filters', hint: 'Category tabs and instant previews' },
            { value: 'Lead capture or booking form', label: 'Lead capture or booking form', hint: 'Validated form with confirmation state' },
            { value: 'User accounts & saved state', label: 'User accounts & saved state', hint: 'Sign-in, profiles, bookmarks' },
            { value: 'Pricing or comparison matrix', label: 'Pricing or comparison matrix', hint: 'Clear tiers and toggleable billing' },
            { value: 'Dark & light theme support', label: 'Dark & light theme support', hint: 'High-contrast accessible palettes' },
          ];

  const purposeOptions = hints.isEcommerce
    ? [
        { value: 'Sell signature products online', label: 'Sell signature products online', hint: 'Direct storefront & checkout' },
        { value: 'Grow recurring box subscriptions', label: 'Grow recurring box subscriptions', hint: 'Flexible delivery cadences' },
        { value: 'Showcase craft & origin story', label: 'Showcase craft & origin story', hint: 'Editorial brand depth' },
        { value: 'Capture wholesale & B2B leads', label: 'Capture wholesale & B2B leads', hint: 'Trade inquiries & bulk orders' },
        { value: 'Build a loyal member club', label: 'Build a loyal member club', hint: 'Rewards & early drops' },
      ]
    : hints.isSaas
      ? [
          { value: 'Monitor real-time KPIs & trends', label: 'Monitor real-time KPIs & trends', hint: 'Live executive visibility' },
          { value: 'Streamline daily team workflows', label: 'Streamline daily team workflows', hint: 'Tasks, views & automations' },
          { value: 'Convert visitors into trial signups', label: 'Convert visitors into trial signups', hint: 'High-clarity product marketing' },
          { value: 'Manage multi-tenant client workspaces', label: 'Manage multi-tenant client workspaces', hint: 'Roles, seats & permissions' },
          { value: 'Share automated reports & exports', label: 'Share automated reports & exports', hint: 'Scheduled digests & CSV/PDF' },
        ]
      : hints.isPortfolio
        ? [
            { value: 'Showcase flagship case studies', label: 'Showcase flagship case studies', hint: 'Editorial work narratives' },
            { value: 'Book high-value client inquiries', label: 'Book high-value client inquiries', hint: 'Scoped discovery form' },
            { value: 'Establish studio craft & point of view', label: 'Establish studio craft & point of view', hint: 'Manifesto & capabilities' },
            { value: 'Sell templates or creative assets', label: 'Sell templates or creative assets', hint: 'Instant digital downloads' },
            { value: 'Publish essays & behind-the-scenes', label: 'Publish essays & behind-the-scenes', hint: 'Process journal & talks' },
          ]
        : [
            { value: `Showcase "${topic}" & core offerings`, label: `Showcase ${topic}`, hint: 'Clear story & value' },
            { value: 'Capture qualified leads & bookings', label: 'Capture qualified leads & bookings', hint: 'Frictionless inquiry flow' },
            { value: 'Educate visitors with interactive guides', label: 'Educate visitors with guides', hint: 'Structured learning hub' },
            { value: 'Manage accounts & custom workflows', label: 'Manage accounts & workflows', hint: 'Personalized user workspace' },
            { value: 'Build an engaged member community', label: 'Build a member community', hint: 'Discussions & shared resources' },
          ];

  const styleOptions = hints.isEcommerce
    ? [
        { value: 'Warm Artisanal Editorial', label: 'Warm Artisanal Editorial', hint: 'Cream surfaces, serif warmth' },
        { value: 'Minimalist Nordic Boutique', label: 'Minimalist Nordic Boutique', hint: 'Crisp grid, airy photography' },
        { value: 'Moody Luxury Flagship', label: 'Moody Luxury Flagship', hint: 'Dark obsidian, metallic accents' },
        { value: 'Bold Tactile Packaging', label: 'Bold Tactile Packaging', hint: 'Vibrant color blocks, playful type' },
        { value: 'Translucent Glass Showcase', label: 'Translucent Glass Showcase', hint: 'Frosted depth, ambient glow' },
      ]
    : hints.isSaas
      ? [
          { value: 'Precision Dark Command UI', label: 'Precision Dark Command UI', hint: 'High-contrast charcoal, crisp borders' },
          { value: 'Clean Swiss Light Workspace', label: 'Clean Swiss Light Workspace', hint: 'Airy neutrals, tabular clarity' },
          { value: 'Executive Editorial SaaS', label: 'Executive Editorial SaaS', hint: 'Refined serif headers, subtle depth' },
          { value: 'Frosted Glass Dashboard', label: 'Frosted Glass Dashboard', hint: 'Layered surfaces, gentle luminescence' },
          { value: 'Vibrant Modern Product UI', label: 'Vibrant Modern Product UI', hint: 'Energetic accents, micro-interactions' },
        ]
      : [
          { value: 'Minimal & Gallery Clean', label: 'Minimal & Gallery Clean', hint: 'Generous whitespace, crisp type' },
          { value: 'Modern Editorial Luxury', label: 'Modern Editorial Luxury', hint: 'Refined serif contrast, poise' },
          { value: 'Creative & Experimental', label: 'Creative & Experimental', hint: 'Expressive grids, kinetic motion' },
          { value: 'Atmospheric Glassmorphism', label: 'Atmospheric Glassmorphism', hint: 'Translucent cards, soft light' },
          { value: 'Spatial 3D & Immersive', label: 'Spatial 3D & Immersive', hint: 'Interactive depth & perspective' },
        ];

  const functionalityOptions = hints.isEcommerce
    ? [
        { value: 'Editorial Lookbook & Store Info', label: 'Editorial Lookbook', hint: 'Product gallery, story & locations' },
        { value: 'Interactive Catalog & Filters', label: 'Interactive Catalog', hint: 'Live filters, variants & wishlist' },
        { value: 'Full Storefront & Checkout', label: 'Storefront & Checkout', hint: 'Slide-over cart, promos & subscriptions' },
        { value: 'End-to-End Commerce Platform', label: 'Full Commerce Platform', hint: 'Accounts, order tracking & admin' },
      ]
    : hints.isSaas
      ? [
          { value: 'Interactive Product Showcase', label: 'Product Showcase', hint: 'Live preview, pricing & waitlist' },
          { value: 'Client-Side Analytics Workspace', label: 'Interactive Workspace', hint: 'Charts, date filters & CSV export' },
          { value: 'Authenticated Multi-View App', label: 'Authenticated App', hint: 'Sign-in, live APIs & saved views' },
          { value: 'Full-Stack Multi-Tenant SaaS', label: 'Full-Stack SaaS', hint: 'Database, roles, billing & admin' },
        ]
      : [
          { value: 'Clean Static Showcase', label: 'Static Showcase', hint: 'Fast pages & clear navigation' },
          { value: 'Interactive UI & Validated Forms', label: 'Interactive UI', hint: 'Filters, transitions & booking forms' },
          { value: 'Authenticated App & Live APIs', label: 'Authenticated App', hint: 'User accounts, dashboards & APIs' },
          { value: 'Full-Stack Platform with Admin', label: 'Full-Stack Platform', hint: 'Database, backend, auth & admin' },
        ];

  const questions: InterviewQuestionDTO[] = [
    {
      id: 'q1_purpose',
      dimension: 'purpose',
      type: 'radio',
      question: q1Text,
      helperText: 'Choose the primary goal that will anchor the prompt architecture.',
      required: true,
      options: purposeOptions,
    },
    {
      id: 'q2_capabilities',
      dimension: 'audience_scope',
      type: 'multi',
      question: q2Text,
      helperText: 'Pick as many capabilities as apply to your project.',
      required: true,
      options: multiOptions,
    },
    {
      id: 'q3_visual_style',
      dimension: 'visual_style',
      type: 'radio',
      question: q3Text,
      helperText: 'Sets typography, surface elevation, spacing rhythm, and color direction.',
      required: true,
      options: styleOptions,
    },
    {
      id: 'q4_functionality',
      dimension: 'functionality',
      type: 'radio',
      question: q4Text,
      helperText: 'Controls backend scope, state management, and architectural depth.',
      required: true,
      options: functionalityOptions,
    },
    {
      id: 'q5_layout_details',
      dimension: 'layout',
      type: 'text',
      question: q5Text,
      helperText: 'Mention page structure (single-page, multi-page, sidebar dashboard), brand name, or key audience.',
      placeholder: `e.g. Multi-section landing page for "${topic}", brand name, target audience, or key constraint…`,
      required: false,
    },
  ];

  return {
    summary: `Analyzed "${topic}" and prepared 5 tailored questions.`,
    brief: buildFallbackBrief(input.idea, suggestedTarget),
    suggestedTarget,
    questions,
    model: 'mock-interview',
  };
}

function normalizeAndVerifyQuestions(
  raw: z.infer<typeof InterviewOutputSchema>,
  fallbackIdea: string,
  fallbackTarget: TargetKey
): Omit<InterviewQuestionsResponse, 'model' | 'latencyMs'> {
  const seenQuestions = new Set<string>();
  const normalized: InterviewQuestionDTO[] = raw.questions.map((q, index) => {
    let text = q.question.trim();
    const key = text.toLowerCase();
    if (seenQuestions.has(key)) {
      text = `${text} (Step ${index + 1})`;
    }
    seenQuestions.add(text.toLowerCase());

    const needsOptions = q.type === 'radio' || q.type === 'multi';
    const cleanOptions = needsOptions
      ? (q.options ?? [])
          .filter((opt) => opt.label.trim().length > 0)
          .slice(0, 7)
          .map((opt) => ({
            value: opt.value.trim() || opt.label.trim(),
            label: opt.label.trim(),
            ...(opt.hint?.trim() ? { hint: opt.hint.trim() } : {}),
          }))
      : undefined;

    // Fallback safety: if model returned radio/multi without enough options, treat cleanly as text
    const finalType =
      needsOptions && (!cleanOptions || cleanOptions.length < 2) ? 'text' : q.type;

    return {
      id: q.id || `q${index + 1}_${q.dimension}`,
      dimension: q.dimension as InterviewQuestionDimension,
      type: finalType,
      question: text,
      ...(q.helperText?.trim() ? { helperText: q.helperText.trim() } : {}),
      ...(q.placeholder?.trim() ? { placeholder: q.placeholder.trim() } : {}),
      ...(finalType !== 'text' && cleanOptions ? { options: cleanOptions } : {}),
      required: q.required ?? finalType !== 'text',
    };
  });

  const resolvedTarget = (raw.suggestedTarget as TargetKey | undefined) ?? fallbackTarget;
  const fallbackBrief = buildFallbackBrief(fallbackIdea, resolvedTarget);
  const brief: InterviewProjectBriefDTO = raw.brief
    ? {
        title: raw.brief.title.trim() || fallbackBrief.title,
        domain: raw.brief.domain.trim() || fallbackBrief.domain,
        overview: raw.brief.overview.trim() || fallbackBrief.overview,
        highlights:
          raw.brief.highlights.map((h) => h.trim()).filter(Boolean).slice(0, 3).length >= 2
            ? raw.brief.highlights.map((h) => h.trim()).filter(Boolean).slice(0, 3)
            : fallbackBrief.highlights,
      }
    : fallbackBrief;

  return {
    summary: raw.summary.trim(),
    brief,
    suggestedTarget: raw.suggestedTarget as TargetKey | undefined,
    questions: normalized,
  };
}

export class InterviewService {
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

  async generateQuestions(
    input: InterviewQuestionsRequest & { signal: AbortSignal }
  ): Promise<InterviewQuestionsResponse> {
    const startedAt = Date.now();

    if (this.isMock) {
      const mock = buildMockInterviewQuestions(input);
      return {
        ...mock,
        latencyMs: Date.now() - startedAt,
      };
    }

    this.assertConfigured();

    const previousBlock =
      input.previousQuestions && input.previousQuestions.length > 0
        ? `\nAvoid repeating these earlier questions verbatim:\n${input.previousQuestions
            .slice(-10)
            .map((q) => `- ${q}`)
            .join('\n')}`
        : '';

    const systemInstruction = [
      'You are PromptForge Discovery Architect. Analyze the user website/app idea and output lean, strict JSON:',
      '1) "brief": { title (3-6 words), domain (2-3 words), overview (2 crisp sentences on concept, user value & scope), highlights (3 short inferred pillars, <=7 words each) }.',
      '2) "questions": EXACTLY 5 concise, non-repeating questions in order, where EVERY option label and hint is dynamically invented for THIS specific idea (NEVER reuse generic boilerplate option text across different websites):',
      '   - purpose (radio, 5 idea-specific primary goals/outcomes written in the vocabulary of this website idea — covering angles like selling, showcasing, lead gen, education, workflows, or community ONLY as they genuinely apply to this project).',
      '   - audience_scope (multi, 5 concrete, idea-specific features, sections, or interactive modules tailored directly to this project).',
      '   - visual_style (radio, 5-6 idea-specific aesthetic & visual directions adapted to this product domain — blend style + concrete mood/palette cues relevant to this website instead of generic labels).',
      '   - functionality (radio, 4 progressive complexity tiers from lean showcase to interactive, advanced, and full-stack — each tier label & short hint MUST name concrete features belonging specifically to THIS website idea).',
      '   - layout (text input with an idea-specific placeholder inviting layout structure, brand name, target audience, or must-have details — always ensure the 5 questions include radio, multi, and text).',
      'Keep question sentences crisp (1 sentence), option labels punchy (3-7 words), optional hints <=6 words, set option value equal to label, no numbering prefixes ("1.", "Q1:").',
    ].join('\n');

    const userPrompt = [
      `Target: ${input.target ?? 'web'} | Mode: ${input.mode ?? 'balanced'} | Seed: ${input.sessionSeed ?? 1}`,
      `Idea: """${input.idea}"""`,
      previousBlock,
    ]
      .filter(Boolean)
      .join('\n');

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        suggestedTarget: { type: Type.STRING },
        brief: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            domain: { type: Type.STRING },
            overview: { type: Type.STRING },
            highlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['title', 'domain', 'overview', 'highlights'],
        },
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              dimension: { type: Type.STRING },
              type: { type: Type.STRING },
              question: { type: Type.STRING },
              helperText: { type: Type.STRING },
              placeholder: { type: Type.STRING },
              required: { type: Type.BOOLEAN },
              options: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    value: { type: Type.STRING },
                    label: { type: Type.STRING },
                    hint: { type: Type.STRING },
                  },
                  required: ['value', 'label'],
                },
              },
            },
            required: ['id', 'dimension', 'type', 'question'],
          },
        },
      },
      required: ['summary', 'brief', 'questions'],
    };

    let lastErr: unknown = null;

    for (let i = 0; i < INTERVIEW_CANDIDATES.length; i += 1) {
      const candidate = INTERVIEW_CANDIDATES[i];
      if (input.signal.aborted) {
        throw mapInterviewError(new DOMException('Aborted', 'AbortError'));
      }

      if (i > 0 && INTERVIEW_CANDIDATES[i - 1]?.model === candidate.model) {
        await new Promise<void>((resolve) => {
          const delay = setTimeout(resolve, 400);
          input.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(delay);
              resolve();
            },
            { once: true }
          );
        });
        if (input.signal.aborted) {
          throw mapInterviewError(new DOMException('Aborted', 'AbortError'));
        }
      }

      const attemptController = new AbortController();
      const onParentAbort = () => attemptController.abort();
      input.signal.addEventListener('abort', onParentAbort, { once: true });
      const timer = setTimeout(() => attemptController.abort(), candidate.timeoutMs);

      try {
        const response = await this.ai.models.generateContent({
          model: candidate.model,
          contents: userPrompt,
          config: {
            systemInstruction,
            temperature: 0.45,
            maxOutputTokens: 2400,
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
            responseMimeType: 'application/json',
            responseSchema,
            abortSignal: attemptController.signal,
          },
        });

        const rawText = stripMarkdownFences(response.text ?? '');
        if (!rawText) {
          throw new Error('Empty model response');
        }

        const parsedJson = JSON.parse(rawText) as unknown;
        const validated = InterviewOutputSchema.parse(parsedJson);
        const normalized = normalizeAndVerifyQuestions(
          validated,
          input.idea,
          input.target ?? 'web'
        );

        return {
          ...normalized,
          model: candidate.model,
          latencyMs: Date.now() - startedAt,
        };
      } catch (err) {
        lastErr = err;
        const hasFallback = i < INTERVIEW_CANDIDATES.length - 1;
        this.logger.warn(
          { err, model: candidate.model, hasFallback },
          'Interview question generation attempt failed'
        );

        if (input.signal.aborted) {
          throw mapInterviewError(err);
        }

        if (hasFallback && (isRetryableModelFallback(err) || err instanceof z.ZodError || err instanceof SyntaxError)) {
          continue;
        }

        if (err instanceof z.ZodError || err instanceof SyntaxError) {
          throw new AppError({
            statusCode: 502,
            code: 'UPSTREAM_ERROR',
            message: 'Discovery question response was malformed. Please try again.',
            cause: err,
          });
        }
        throw mapInterviewError(err);
      } finally {
        clearTimeout(timer);
        input.signal.removeEventListener('abort', onParentAbort);
      }
    }

    throw mapInterviewError(lastErr);
  }
}
