import type { TargetKey } from '../types/api.ts';
import { getTargetPreset, type PreferredStyleId } from './targets.ts';

export type ComplexityTier = 'simple' | 'medium' | 'complex' | 'enterprise';

export type PromptArchetype =
  | 'showcase'
  | 'commerce'
  | 'application'
  | 'platform'
  | 'paas'
  | 'mobile'
  | 'desktop'
  | 'extension'
  | 'cli'
  | 'game'
  | 'agent';

export type PromptFormatStyleId = PreferredStyleId;

export interface PromptBlueprint {
  archetype: PromptArchetype;
  complexity: ComplexityTier;
  formatStyle: PromptFormatStyleId;
  sections: string[];
  structureDirective: string;
}

const COMMERCE_PATTERN =
  /\b(?:shop|store|storefront|ecommerce|e-commerce|cloth(?:s|es|ing)?|fashion|apparel|sneaker|boutique|checkout|cart|catalog|product listing|marketplace|order(?:ing)?|delivery|booking|hotel|ticket|merch)\b/i;

const PLATFORM_PATTERN =
  /\b(?:multi-tenant|multi-vendor|enterprise|platform|social network|real-time collab|collaborative|rbac|role-based|microservices|billing|stripe|webhook|admin panel|permissions|oauth|sso|analytics pipeline|distributed|crm|erp)\b/i;

const APPLICATION_PATTERN =
  /\b(?:dashboard|tracker|kanban|todo|task manager|notes? app|calendar|budget|expense|invoice|crm|saas|editor|workspace|chat app|messenger|portal|calculator|converter|planner|scheduler|habit|pomodoro|tool|admin|cms|blog engine|learning|lms|course|community|forum)\b/i;

const COMPLEX_SIGNALS_PATTERN =
  /\b(?:auth|authentication|login|signup|database|real-time|websocket|payment|stripe|subscription|admin|analytics|multi-user|multi-role|notifications|search|filter|api|integration|offline|sync|ci\/cd|testing|i18n|internationalization|kubernetes|docker|container|sandbox|tenant|provisioning|autoscaling|rollback|secrets|booking|checkout|cart|cms|blog|chat|messaging|profile|settings|dashboard|roles|permissions|upload|export|import|calendar|map|review|rating|wishlist|invoice|billing)\b/gi;

const FULL_SITE_EXPANSION_PATTERN =
  /\b(?:full website|whole website|complete website|end-to-end|all features|production|multi-page|portal|ecosystem|marketplace|saas|paas)\b/i;

const KEYWORD_STYLE_RULES =
  'KEYWORD DENSITY RULE: Write every bullet in compressed engineering shorthand using Key: item1 | item2 | item3, flows A -> B -> C, and parentheticals feat(sub1, sub2). Cover ALL essential pages, features, data/state, UX states, a11y/SEO, and deliverables—zero prose filler.';

interface FormatStyleTemplate {
  id: PromptFormatStyleId;
  name: string;
  sections: string[];
  buildDirective: (domainFocus: string) => string;
}

const FORMAT_STYLES: FormatStyleTemplate[] = [
  {
    id: 'role-mission',
    name: 'Role & Mission Directive',
    sections: [
      'Mission',
      'Architecture & Stack',
      'Pages & Navigation',
      'Essential Features & Flows',
      'Data, State & UX',
      'Design & Quality Bar',
      'Done Criteria',
    ],
    buildDirective: (domainFocus) =>
      [
        'FORMAT STYLE: ROLE & MISSION DIRECTIVE (WHOLE-PRODUCT KEYWORD SPEC).',
        'Open directly with 1 dense imperative sentence starting with "Act as a senior..." stating the complete build target and user outcome.',
        'Use clean Title Case headings ending in ":" -> Architecture & Stack:, Pages & Navigation:, Essential Features & Flows:, Data, State & UX:, Design & Quality Bar:, Done Criteria:.',
        'Do NOT use ALL-CAPS section headers in this style.',
        KEYWORD_STYLE_RULES,
        domainFocus,
      ].join('\n'),
  },
  {
    id: 'phased-playbook',
    name: 'Phased Execution Playbook',
    sections: [
      'Build Target',
      'Phase 1 — Architecture, Routes & Design Tokens',
      'Phase 2 — Essential Features, Flows & Data',
      'Phase 3 — States, A11y/SEO, Security & Verification',
    ],
    buildDirective: (domainFocus) =>
      [
        'FORMAT STYLE: PHASED EXECUTION PLAYBOOK (WHOLE-PRODUCT KEYWORD SPEC).',
        'Start with a single-line "Build Target:" naming the target, scope, and stack.',
        'Structure into 3 complete sequential phases:',
        'Phase 1 — Architecture, Routes & Design Tokens:',
        'Phase 2 — Essential Features, Flows & Data:',
        'Phase 3 — States, A11y/SEO, Security & Verification:',
        'Use numbered high-density steps (1., 2., 3.) under each phase so an AI coding agent builds the entire product top-to-bottom in one pass.',
        KEYWORD_STYLE_RULES,
        domainFocus,
      ].join('\n'),
  },
  {
    id: 'compact-directive',
    name: 'Compact Scannable Spec',
    sections: [
      'Objective',
      'Stack & Architecture',
      'Routes & Visual System',
      'Essential Features',
      'Data, API & States',
      'Guardrails & Ship Checklist',
    ],
    buildDirective: (domainFocus) =>
      [
        'FORMAT STYLE: COMPACT SCANNABLE SPEC (MAXIMUM KEYWORD COMPRESSION).',
        'Use ultra-dense inline key-value pairs and tight "- " bullets under these exact labels:',
        'Objective: (1 crisp sentence on same line)',
        'Stack & Architecture: (framework | styling | routing | state | persistence | folder boundaries)',
        'Routes & Visual System: (all essential pages/nav/footer + palette, type, motion, <768px responsive)',
        'Essential Features: (complete feature list with concrete flows A -> B -> C)',
        'Data, API & States: (typed entities, validation, empty|skeleton|error-retry|optimistic)',
        'Guardrails & Ship Checklist: (a11y/SEO/perf/security + concrete build/typecheck checks)',
        KEYWORD_STYLE_RULES,
        domainFocus,
      ].join('\n'),
  },
  {
    id: 'spec-contract',
    name: 'Engineering Contract Spec',
    sections: [
      'CONTEXT & STACK',
      'ROUTES & LAYOUT',
      'CORE MODULES & FLOWS',
      'DATA & API CONTRACTS',
      'DESIGN, STATES & CONSTRAINTS',
      'ACCEPTANCE',
    ],
    buildDirective: (domainFocus) =>
      [
        'FORMAT STYLE: ENGINEERING CONTRACT SPEC (WHOLE-PRODUCT RFC).',
        'Use uppercase section labels:',
        'CONTEXT & STACK:',
        'ROUTES & LAYOUT:',
        'CORE MODULES & FLOWS:',
        'DATA & API CONTRACTS:',
        'DESIGN, STATES & CONSTRAINTS:',
        'ACCEPTANCE:',
        'Pack concrete module seams, typed entity fields, flows, and testable acceptance checks using compact technical keywords.',
        KEYWORD_STYLE_RULES,
        domainFocus,
      ].join('\n'),
  },
  {
    id: 'experience-blueprint',
    name: 'Experience & Craft Blueprint',
    sections: [
      'Concept & Stack',
      'Pages & Information Architecture',
      'Visual Craft & Motion',
      'Core Features & User Journeys',
      'Data, States & Engineering',
      'Deliverables',
    ],
    buildDirective: (domainFocus) =>
      [
        'FORMAT STYLE: EXPERIENCE & CRAFT BLUEPRINT (WHOLE-SITE SPEC).',
        'Use Title Case headings:',
        'Concept & Stack: (product identity, audience, exact stack)',
        'Pages & Information Architecture: (complete route map, sticky nav, footer, mobile drawer)',
        'Visual Craft & Motion: (palette tokens, typography pairing, spacing rhythm, micro-interactions)',
        'Core Features & User Journeys: (all essential interactive features + numbered flows from landing -> completion)',
        'Data, States & Engineering: (schemas, persistence, empty|loading|error states, a11y, SEO, perf)',
        'Deliverables: (complete runnable build & verification checks)',
        KEYWORD_STYLE_RULES,
        domainFocus,
      ].join('\n'),
  },
  {
    id: 'executive-brief',
    name: 'Direct Build Brief',
    sections: [
      'PROJECT BRIEF & STACK',
      'PAGES & SURFACES',
      'ESSENTIAL FEATURES & WORKFLOWS',
      'DATA, STATES & QUALITY',
      'DELIVERABLES',
    ],
    buildDirective: (domainFocus) =>
      [
        'FORMAT STYLE: DIRECT BUILD BRIEF (WHOLE-PRODUCT SPEC).',
        'Use clean uppercase section labels:',
        'PROJECT BRIEF & STACK:',
        'PAGES & SURFACES:',
        'ESSENTIAL FEATURES & WORKFLOWS:',
        'DATA, STATES & QUALITY:',
        'DELIVERABLES:',
        'Keep every line packed with concrete build keywords, zero filler, and complete end-to-end feature coverage.',
        KEYWORD_STYLE_RULES,
        domainFocus,
      ].join('\n'),
  },
];

const FORMAT_STYLE_MAP = new Map<PromptFormatStyleId, FormatStyleTemplate>(
  FORMAT_STYLES.map((style) => [style.id, style])
);

// Rolling cursor so consecutive generations never repeat the exact same prompt format
let lastStyleId: PromptFormatStyleId | null = null;
let generationCounter = 0;

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function selectFormatStyle(idea: string, target: TargetKey, variationSeed?: number): FormatStyleTemplate {
  generationCounter += 1;
  const preset = getTargetPreset(target);
  const candidatePool = preset.preferredStyles
    .map((id) => FORMAT_STYLE_MAP.get(id))
    .filter((s): s is FormatStyleTemplate => Boolean(s));
  const pool = candidatePool.length > 0 ? candidatePool : FORMAT_STYLES;

  const seedBasis =
    variationSeed !== undefined
      ? variationSeed + generationCounter
      : hashString(`${idea.trim().toLowerCase()}|${target}`) + generationCounter;

  let idx = Math.abs(seedBasis) % pool.length;
  if (pool.length > 1 && pool[idx].id === lastStyleId) {
    idx = (idx + 1) % pool.length;
  }
  const chosen = pool[idx];
  lastStyleId = chosen.id;
  return chosen;
}

function resolveComplexityTier(
  normalized: string,
  wordCount: number,
  signalCount: number,
  baseTier: ComplexityTier
): ComplexityTier {
  const clauseCount = normalized.split(/[,;\n]+|\band\b|\bwith\b|\bplus\b/i).filter((s) => s.trim().length > 2).length;
  const asksFullSite = FULL_SITE_EXPANSION_PATTERN.test(normalized);

  if (signalCount >= 6 || wordCount >= 65 || clauseCount >= 8) {
    return 'enterprise';
  }
  if (signalCount >= 3 || wordCount >= 34 || clauseCount >= 5 || (asksFullSite && signalCount >= 1)) {
    return baseTier === 'enterprise' ? 'enterprise' : 'complex';
  }
  if (signalCount >= 1 || wordCount >= 15 || clauseCount >= 3 || asksFullSite) {
    return baseTier === 'simple' ? 'medium' : baseTier;
  }
  return baseTier;
}

function getDomainFocus(idea: string, target: TargetKey): {
  archetype: PromptArchetype;
  complexity: ComplexityTier;
  focus: string;
} {
  const normalized = idea.trim();
  const complexMatches = normalized.match(COMPLEX_SIGNALS_PATTERN) ?? [];
  const uniqueSignals = new Set(complexMatches.map((m) => m.toLowerCase())).size;
  const wordCount = normalized.split(/\s+/).filter(Boolean).length;

  // Dedicated non-web targets ALWAYS win so the selected Target governs the prompt architecture
  if (target === 'paas') {
    return {
      archetype: 'paas',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'complex'),
      focus:
        'DOMAIN FOCUS (WHOLE PAAS CLOUD PLATFORM): Cover complete control-plane + data-plane architecture, multi-tenant org/project/env isolation, Git/image CI build->deploy->health-gated cutover->rollback pipeline, encrypted secrets vault, CPU/mem/egress quotas & autoscaling, custom domains/TLS, live log/metric streaming, operator console UI, CLI/API tokens, billing metering, and audit logs.',
    };
  }

  if (target === 'saas') {
    return {
      archetype: 'platform',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'complex'),
      focus:
        'DOMAIN FOCUS (WHOLE SAAS WEB APPLICATION): Cover complete public auth/onboarding + app shell (workspace switcher, sidebar, Cmd+K search, notifications), KPI overview, filterable/sortable/paginated data grids + slide-over detail inspectors, CRUD modals, team/RBAC settings, billing/plan quotas, audit logs, empty/skeleton/error-retry states, and responsive mobile drawer.',
    };
  }

  if (target === 'ecommerce') {
    return {
      archetype: 'commerce',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'complex'),
      focus:
        'DOMAIN FOCUS (WHOLE E-COMMERCE WEBSITE): Cover complete storefront (sticky nav + search + mega/category menu + cart badge + mobile drawer), editorial hero, faceted catalog(category/size/color/price/sort/search), PDP/quick-view(gallery, specs, reviews, stock/variant states, wishlist), slide-over cart(qty, promo codes, tax/shipping calc), multi-step validated checkout->order confirmation, account/order history, and SEO/perf.',
    };
  }

  if (target === 'game') {
    return {
      archetype: 'game',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'medium'),
      focus:
        'DOMAIN FOCUS (COMPLETE PLAYABLE GAME): Cover title/start screen, fixed-timestep 60fps simulation decoupled from rendering, responsive kb/pointer/touch controls + input buffering, core mechanics/physics/collision, enemy/level/difficulty progression, procedural Canvas/WebGL visuals + particles + juice + Web Audio SFX/mute, live HUD, pause/settings/game-over/restart loop, and localStorage high scores.',
    };
  }

  if (target === 'mobile') {
    return {
      archetype: 'mobile',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'medium'),
      focus:
        'DOMAIN FOCUS (COMPLETE MOBILE APP): Cover onboarding/auth, bottom-tab + stack nav with safe-area insets, >=44px touch targets, all core screens + swipe gestures + pull-to-refresh + bottom-sheet drawers, search/filters, detail/create flows, settings/notifications, optimistic offline-first sync queue, and empty/loading/error states.',
    };
  }

  if (target === 'desktop') {
    return {
      archetype: 'desktop',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'medium'),
      focus:
        'DOMAIN FOCUS (COMPLETE DESKTOP APP): Cover native window chrome, resizable split-pane layout, command palette(Cmd/Ctrl+K), full shortcut map, menu bar, core local editor/workspace flows, drag-and-drop file I/O + import/export, undo/redo stack, typed IPC bridge, preferences/themes, and crash-safe offline autosave.',
    };
  }

  if (target === 'extension') {
    return {
      archetype: 'extension',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'medium'),
      focus:
        'DOMAIN FOCUS (COMPLETE MV3 BROWSER EXTENSION): Cover strict MV3 manifest(minimal host permissions, commands, icons), compact <=400px popup UI + options page, Shadow-DOM isolated content scripts, resilient background service worker, typed runtime message bus, chrome.storage sync/local, keyboard shortcuts, and error/permission states.',
    };
  }

  if (target === 'cli') {
    return {
      archetype: 'cli',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'medium'),
      focus:
        'DOMAIN FOCUS (COMPLETE CLI TOOL): Cover full command/subcommand tree, typed short/long flags + config/env precedence, stdin piping, dual TTY(color/table/spinner) + --json/--quiet CI output modes, rich --help examples, interactive fallback + --yes flag, actionable stderr diagnostics, POSIX exit codes(0/1/2), and test suite.',
    };
  }

  if (target === 'agent') {
    return {
      archetype: 'agent',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'complex'),
      focus:
        'DOMAIN FOCUS (COMPLETE AI AGENT PIPELINE): Cover typed Zod tool registry + schemas, planner/executor/verifier loop, memory/context windowing, bounded max-step/retry/timeout/abort caps, streaming progress events, structured final output validation, fallback/guardrails, observability trace logs, and integration tests.',
    };
  }

  // For target === 'web', classify web sub-archetype while ALWAYS ensuring a complete whole-website build spec
  const hasPlatform = PLATFORM_PATTERN.test(normalized);
  const hasCommerce = COMMERCE_PATTERN.test(normalized);
  const hasApp = APPLICATION_PATTERN.test(normalized);

  if (hasCommerce) {
    return {
      archetype: 'commerce',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'complex'),
      focus:
        'DOMAIN FOCUS (WHOLE COMMERCE WEBSITE): Cover full multi-section storefront (sticky nav, search, <768px drawer, footer), merchandising hero, faceted catalog(category/variant/price/sort), product quick-view/PDP(gallery, stock, reviews), slide-over cart(qty, promo, totals), validated checkout->confirmation, states(empty|out-of-stock|loading|error), a11y, and SEO.',
    };
  }

  if (hasPlatform || uniqueSignals >= 3 || (hasApp && wordCount >= 30)) {
    return {
      archetype: 'platform',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'complex'),
      focus:
        'DOMAIN FOCUS (WHOLE FULL-STACK WEB APPLICATION): Cover complete public + authenticated routes, responsive app shell(sidebar/header/search/<768px drawer), design tokens(light/dark), all core domain modules & CRUD/real-time workflows, typed data models/API/persistence, auth/RBAC, settings/notifications, full UI states, a11y/SEO/perf, and build verification.',
    };
  }

  if (hasApp) {
    return {
      archetype: 'application',
      complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'medium'),
      focus:
        'DOMAIN FOCUS (WHOLE INTERACTIVE WEB APP): Cover complete app shell(nav, views/routes, <768px drawer, theme/settings), visual tokens, all essential domain entities & CRUD/filter/sort/search/export workflows, persistence(local/API), keyboard shortcuts, empty|skeleton|error-retry|optimistic states, a11y(WCAG-AA), and runnable build verification.',
    };
  }

  return {
    archetype: 'showcase',
    complexity: resolveComplexityTier(normalized, wordCount, uniqueSignals, 'medium'),
    focus:
      'DOMAIN FOCUS (WHOLE WEBSITE): Cover complete end-to-end website with all essential sections & interactive features—sticky header/nav + <768px mobile drawer + rich footer, atmospheric hero + primary CTA, core offering/catalog/gallery/features grid with interactive filter/search/detail modal, about/story/process, social proof/testimonials/FAQ, working contact/booking/newsletter form with validation & feedback states, cohesive visual tokens/typography/motion, a11y(WCAG-AA), SEO(meta/OG), and responsive polish.',
  };
}

export function classifyPromptBlueprint(
  idea: string,
  target: TargetKey,
  variationSeed?: number
): PromptBlueprint {
  const { archetype, complexity, focus } = getDomainFocus(idea, target);
  const style = selectFormatStyle(idea, target, variationSeed);

  return {
    archetype,
    complexity,
    formatStyle: style.id,
    sections: style.sections,
    structureDirective: style.buildDirective(focus),
  };
}
