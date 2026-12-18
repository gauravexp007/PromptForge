import type { TargetKey } from '../types/api.ts';

export type PreferredStyleId =
  | 'executive-brief'
  | 'phased-playbook'
  | 'role-mission'
  | 'spec-contract'
  | 'compact-directive'
  | 'experience-blueprint';

export interface TargetPreset {
  key: TargetKey;
  label: string;
  defaultStack: string;
  focusDirective: string;
  keyModules: string[];
  efficiencyRules: string;
  preferredStyles: PreferredStyleId[];
}

export const TARGET_PRESETS: Record<TargetKey, TargetPreset> = {
  web: {
    key: 'web',
    label: 'Web app',
    defaultStack: 'React 19, TypeScript (strict), Tailwind CSS, Vite',
    focusDirective:
      'TARGET: WHOLE WEB APP / WEBSITE. Produce a complete end-to-end browser build spec covering full page/route architecture, sticky nav + <768px mobile drawer + footer, visual tokens & typography, ALL essential interactive features/forms/filters/detail views, typed state/persistence, complete UI states(empty|skeleton|error-retry), a11y(WCAG-AA, ARIA, kb-nav), and SEO(meta/OG).',
    keyModules: [
      'App shell, full route/section map, sticky nav, <768px mobile drawer & footer',
      'Design system tokens (palette, type scale, spacing, light/dark, motion)',
      'Complete domain features, interactive filters/search/modals/forms & typed state/persistence',
      'Empty/loading/error/success states, WCAG-AA a11y, SEO meta & responsive layout',
    ],
    efficiencyRules:
      'EFFICIENCY: Save tokens via telegraphic engineering keywords ("|", "->", Key: val)—NEVER by dropping essential website pages or features. Omit native mobile SDKs and unnecessary DevOps unless requested.',
    preferredStyles: ['experience-blueprint', 'compact-directive', 'role-mission', 'executive-brief'],
  },
  mobile: {
    key: 'mobile',
    label: 'Mobile app',
    defaultStack: 'React Native (Expo) / Mobile-first PWA, TypeScript (strict), gesture-driven UI',
    focusDirective:
      'TARGET: MOBILE APP. Optimize exclusively for handheld touch ergonomics—bottom-tab/stack navigation, >=44px touch targets, safe-area insets, swipe/bottom-sheet gestures, optimistic local state, and offline-resilient sync queue.',
    keyModules: [
      'Bottom-tab & stack navigation with safe-area padding',
      'Touch-first screens, swipe gestures & bottom-sheet drawers',
      'Offline-first local persistence queue & optimistic updates',
    ],
    efficiencyRules:
      'EFFICIENCY: Omit desktop hover interactions, wide multi-column tables, and browser-only chrome. Compress layout specs into thumb-zone hierarchy and compact screen transitions.',
    preferredStyles: ['experience-blueprint', 'phased-playbook', 'compact-directive'],
  },
  desktop: {
    key: 'desktop',
    label: 'Desktop app',
    defaultStack: 'Tauri / Electron, React, TypeScript (strict), typed IPC & local filesystem bridge',
    focusDirective:
      'TARGET: DESKTOP APP. Optimize for native workstation productivity—resizable split-pane chrome, command palette (Cmd/Ctrl+K), menu/keyboard accelerators, drag-and-drop local file I/O, crash-safe autosave, and typed IPC boundaries.',
    keyModules: [
      'Native window chrome, split-pane layout & command palette',
      'Typed IPC bridge for local filesystem, dialogs & clipboard',
      'Keyboard shortcut map, undo/redo history & offline autosave',
    ],
    efficiencyRules:
      'EFFICIENCY: Omit web marketing sections, responsive mobile hamburger menus, and cloud-only assumptions. Focus tightly on local latency, IPC contracts, and keyboard-first workflows.',
    preferredStyles: ['spec-contract', 'phased-playbook', 'role-mission', 'compact-directive'],
  },
  saas: {
    key: 'saas',
    label: 'SaaS dashboard',
    defaultStack: 'React 19, TypeScript (strict), Tailwind CSS, typed workspace & RBAC state layer',
    focusDirective:
      'TARGET: WHOLE SAAS WEB APP. Cover complete workspace architecture—auth/onboarding, tenant switcher, sidebar + Cmd+K search + notifications, KPI overview, filterable/sortable/paginated data grids + slide-over inspectors, CRUD workflows, RBAC permissions, billing/plan quotas, audit logs, and full empty/skeleton/error-retry states.',
    keyModules: [
      'Auth/onboarding, workspace shell, tenant switcher, Cmd+K search & RBAC guards',
      'KPI overview, filterable/sortable data grids, CRUD modals & slide-over record inspector',
      'Billing/plan quotas, team/settings, audit log, notifications & async error recovery',
    ],
    efficiencyRules:
      'EFFICIENCY: Compress into dense entity/module/flow keywords ("|", "->", Key: val). Omit marketing fluff; keep every essential operational view and edge state intact.',
    preferredStyles: ['spec-contract', 'executive-brief', 'phased-playbook', 'compact-directive'],
  },
  paas: {
    key: 'paas',
    label: 'PaaS',
    defaultStack:
      'TypeScript (strict), Node.js / Go control plane, container/sandbox runtime, PostgreSQL, Redis queue, React operator console',
    focusDirective:
      'TARGET: PAAS (PLATFORM AS A SERVICE). Optimize strictly for developer cloud platform engineering—separation of control plane and data plane, multi-tenant project/environment isolation, Git-to-build/deploy pipelines, encrypted env/secrets management, runtime scaling/quotas, zero-downtime rollbacks, and live build/runtime log streaming.',
    keyModules: [
      'Multi-tenant control plane (orgs, projects, preview/prod environments, RBAC & API tokens)',
      'Idempotent build & deployment pipeline (source ingest, buildpacks/containers, atomic traffic cutover & rollback)',
      'Isolated runtime & secrets vault (resource quotas, autoscaling limits, encrypted env vars, custom domains/TLS)',
      'Observability & metering plane (live build/runtime log stream, health checks, usage billing & audit trail)',
    ],
    efficiencyRules:
      'EFFICIENCY: Omit consumer marketing copy and generic CRUD filler. Concentrate tokens on tenant isolation, idempotent provisioning state machines, secret handling, health probes, rollback safety, and developer CLI/console ergonomics.',
    preferredStyles: ['spec-contract', 'phased-playbook', 'role-mission', 'executive-brief'],
  },
  ecommerce: {
    key: 'ecommerce',
    label: 'E-commerce store',
    defaultStack: 'React 19, TypeScript (strict), Tailwind CSS, typed catalog, variant & cart store',
    focusDirective:
      'TARGET: WHOLE E-COMMERCE WEBSITE. Cover complete conversion-ready storefront—sticky nav(search, categories, wishlist, cart badge, <768px drawer) + footer, editorial hero, faceted catalog(category/size/color/price/sort), PDP & quick-view(gallery, specs, stock/variant selector, reviews), slide-over cart(qty, promo code, tax/shipping), validated checkout->confirmation, and order tracking/account.',
    keyModules: [
      'Storefront chrome (sticky nav, live search, category menu, cart badge, <768px drawer, footer)',
      'Merchandising hero, faceted catalog filtering/sorting, wishlist & PDP/quick-view gallery',
      'Slide-over cart drawer (qty, promo, live totals), validated checkout -> confirmation & order status',
    ],
    efficiencyRules:
      'EFFICIENCY: Use dense keyword tuples ("|", "->") for variants, inventory edge states(out-of-stock/empty-bag), checkout validation, and SEO/perf without omitting core storefront flows.',
    preferredStyles: ['experience-blueprint', 'executive-brief', 'compact-directive'],
  },
  extension: {
    key: 'extension',
    label: 'Browser extension',
    defaultStack:
      'Chrome Manifest V3, TypeScript (strict), Vite popup + background service worker + isolated content scripts',
    focusDirective:
      'TARGET: BROWSER EXTENSION (MV3). Optimize strictly for Manifest V3 constraints—least-privilege host permissions, compact <=400px popup UI, Shadow DOM content-script isolation, typed runtime message bus, chrome.storage sync/local, and manifest keyboard commands.',
    keyModules: [
      'Strict Manifest V3 permissions, commands & service-worker lifecycle',
      'Compact <=400px popup UI with instant keyboard-driven actions',
      'Shadow-DOM isolated content script & typed message/storage bridge',
    ],
    efficiencyRules:
      'EFFICIENCY: Omit full-page website layouts, heavy routing frameworks, and server infrastructure. Keep every token focused on MV3 lifecycle resilience, DOM isolation, and minimal permission scope.',
    preferredStyles: ['spec-contract', 'compact-directive', 'phased-playbook'],
  },
  cli: {
    key: 'cli',
    label: 'CLI tool',
    defaultStack: 'Node.js 20+, TypeScript (strict), typed subcommand/flag parser, structured stdout/stderr',
    focusDirective:
      'TARGET: CLI TOOL. Optimize strictly for terminal developer ergonomics—clear subcommand tree, typed short/long flags, stdin piping, human-readable + --json machine output, concise --help examples, non-interactive CI mode, and deterministic POSIX exit codes.',
    keyModules: [
      'Subcommand & flag parser with strict validation and --help docs',
      'Dual output pipeline (clean TTY formatting + --json mode + stdin piping)',
      'Actionable stderr diagnostics & deterministic POSIX exit codes (0/1/2)',
    ],
    efficiencyRules:
      'EFFICIENCY: Zero UI/CSS/browser requirements. Dedicate 100% of tokens to command grammar, I/O contracts, streaming/progress behavior, config precedence, and testable CLI edge cases.',
    preferredStyles: ['spec-contract', 'compact-directive', 'role-mission'],
  },
  game: {
    key: 'game',
    label: 'Game',
    defaultStack: 'HTML5 Canvas 2D / WebGL, TypeScript (strict), decoupled fixed-timestep 60fps loop',
    focusDirective:
      'TARGET: GAME. Optimize strictly for playable feel and responsiveness—fixed-timestep 60fps simulation decoupled from rendering, crisp keyboard/pointer input buffering, collision & scoring rules, procedural visuals/Web Audio feedback, HUD, pause/restart loop, and local high-score persistence.',
    keyModules: [
      'Decoupled fixed-timestep 60fps game loop, input & collision engine',
      'Procedural sprites/particles, juice (hit-stop/shake) & Web Audio SFX',
      'Playable HUD, difficulty/wave progression, pause/game-over & high score',
    ],
    efficiencyRules:
      'EFFICIENCY: Omit generic web forms, marketing pages, and backend CRUD. Spend every token on core loop mechanics, controls, balance progression, visual/audio feedback, and restart smoothness.',
    preferredStyles: ['experience-blueprint', 'phased-playbook', 'compact-directive'],
  },
  agent: {
    key: 'agent',
    label: 'AI agent',
    defaultStack: 'TypeScript (strict), @google/genai server-side tool loop, Zod schema validation',
    focusDirective:
      'TARGET: AI AGENT. Optimize strictly for reliable agentic execution—explicit typed tool declarations, bounded planner/executor step budgets, Zod-validated structured outputs, timeout/abort propagation, idempotent tool retries, and step-level observability.',
    keyModules: [
      'Typed tool registry with strict Zod input/output contracts',
      'Bounded reasoning/execution loop with retry, timeout & abort caps',
      'Structured output validation, fallback handling & step trace logs',
    ],
    efficiencyRules:
      'EFFICIENCY: Omit decorative UI fluff unless a console is requested. Concentrate tokens on tool boundaries, deterministic schema contracts, hallucination/loop guardrails, and verifiable test cases.',
    preferredStyles: ['spec-contract', 'phased-playbook', 'role-mission', 'compact-directive'],
  },
};

export function getTargetPreset(target: TargetKey): TargetPreset {
  return TARGET_PRESETS[target];
}
