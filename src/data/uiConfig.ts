import type { ContextAttachment, ModeKey, NotificationItem, TargetKey } from '../types/prompt';

export const TARGET_LABELS: Record<TargetKey, string> = {
  web: 'Web app',
  mobile: 'Mobile app',
  desktop: 'Desktop app',
  saas: 'SaaS dashboard',
  paas: 'PaaS',
  ecommerce: 'E-commerce store',
  extension: 'Browser extension',
  cli: 'CLI tool',
  game: 'Game',
  agent: 'AI agent',
};

export const MODE_LABELS: Record<ModeKey, string> = {
  concise: 'Concise',
  balanced: 'Balanced',
  detailed: 'Detailed',
};

export const TARGET_OPTIONS: { value: TargetKey; label: string; hint: string }[] = [
  { value: 'web', label: 'Web app', hint: 'React, Tailwind, responsive UI' },
  { value: 'mobile', label: 'Mobile app', hint: 'Touch-first, offline-ready' },
  { value: 'desktop', label: 'Desktop app', hint: 'Electron / Tauri, shortcuts & IPC' },
  { value: 'saas', label: 'SaaS dashboard', hint: 'Analytics, roles & workspaces' },
  { value: 'paas', label: 'PaaS', hint: 'Cloud runtime, deploy pipelines & quotas' },
  { value: 'ecommerce', label: 'E-commerce store', hint: 'Catalog, variants, cart & checkout' },
  { value: 'extension', label: 'Browser extension', hint: 'Chrome MV3 popup & content scripts' },
  { value: 'cli', label: 'CLI tool', hint: 'Flags, subcommands & exit codes' },
  { value: 'game', label: 'Game', hint: '60fps loop, input & state' },
  { value: 'agent', label: 'AI agent', hint: 'Tools, guardrails, structured output' },
];

export const MODE_OPTIONS: { value: ModeKey; label: string; hint: string }[] = [
  { value: 'concise', label: 'Concise', hint: 'Max token savings, keyword-dense full spec' },
  { value: 'balanced', label: 'Balanced', hint: 'Whole-site spec, scales with your idea' },
  { value: 'detailed', label: 'Detailed', hint: 'Deep end-to-end architecture & edge specs' },
];

export const PLACEHOLDER_EXAMPLES: string[] = [
  'Build a real-time Kanban board with drag-and-drop columns and keyboard shortcuts',
  'Create a modern artisan bakery & food ordering website with menu filters and cart',
  'Design an offline-first habit tracker mobile app with 90-day streak heatmaps',
  'Build a sleek pricing calculator with monthly/annual toggles and tier limits',
  'Create a streetwear clothing storefront with size selectors and slide-over bag',
  'Build a Chrome extension popup to save, tag, and fuzzy-search code snippets',
];

export const THINKING_WORDS: string[] = [
  'Concocting…',
  'Alchemizing…',
  'Percolating…',
  'Cogitating…',
  'Synthesizing…',
  'Sculpting…',
  'Architecting…',
  'Crystallizing…',
  'Ruminating…',
  'Scaffolding…',
  'Blueprinting…',
  'Distilling…',
  'Orchestrating…',
  'Calibrating…',
  'Unraveling…',
  'Tinkering…',
  'Decoding…',
  'Weaving…',
  'Composing…',
  'Sharpening…',
  'Polishing…',
  'Drafting…',
  'Orbiting…',
  'Sparking…',
  'Bricolaging…',
  'Transmuting…',
  'Chiseling…',
  'Refining…',
  'Tuning…',
  'Forging…',
  'Navigating…',
  'Mulling…',
];

export const SAMPLE_CONTEXT_FILES: ContextAttachment[] = [
  {
    id: 'ctx-tokens',
    name: 'design-tokens.json',
    tokens: 18,
    summary: 'Dark surface scale, 12/20/32 radii, tabular-nums',
  },
  {
    id: 'ctx-schema',
    name: 'schema.prisma',
    tokens: 24,
    summary: 'User, Workspace, PromptRun relational entities',
  },
  {
    id: 'ctx-routes',
    name: 'openapi-spec.yaml',
    tokens: 31,
    summary: 'Typed REST endpoints + Zod error envelopes',
  },
];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'Streaming SSE engine active',
    detail: 'Optimized build prompts stream live with automatic token-budget enforcement.',
    time: 'Just now',
    unread: true,
  },
  {
    id: 'notif-2',
    title: 'Keyboard navigation tip',
    detail: 'Press ⌘K anywhere to search live templates and My Prompts.',
    time: 'Today',
    unread: false,
  },
];

export const DOCS_PATTERNS = [
  {
    title: 'Lead with deliverable, not persona fluff',
    tokensSaved: '~28 tokens saved',
    before:
      'Hi! I would love your help acting as an expert world-class developer who really cares about design. Could you maybe help me build a...',
    after: 'GOAL: Ship a complete, working web app: [core capability + primary user outcome].',
  },
  {
    title: 'Compress states into a single contract line',
    tokensSaved: '~42 tokens saved',
    before:
      'Make sure that if there are no items yet you show an empty message, and while loading please show a skeleton, and also handle errors nicely.',
    after: 'REQUIREMENTS: Cover empty (with CTA), loading skeleton, populated, and inline error recovery.',
  },
  {
    title: 'Specify concrete negative constraints',
    tokensSaved: '~35 tokens saved',
    before:
      'Please do not leave comments like TODO implement later and make sure everything actually works when I click buttons and looks clean.',
    after: 'CONSTRAINTS: Strict TypeScript, zero placeholder stubs, AA contrast, 60fps transform/opacity only.',
  },
];
