import type { PlaygroundToggles } from '../types/prompt';

export type ConstraintCategoryId = 'architecture' | 'experience' | 'quality' | 'style';

export interface ConstraintCategoryMeta {
  id: ConstraintCategoryId;
  label: string;
  tagline: string;
}

export interface PlaygroundConstraintDefinition {
  key: keyof PlaygroundToggles;
  category: ConstraintCategoryId;
  label: string;
  shortLabel: string;
  desc: string;
  /** Compact imperative directive sent to the prompt engine when included */
  directive: string;
  defaultEnabled: boolean;
}

export const CONSTRAINT_CATEGORIES: ReadonlyArray<ConstraintCategoryMeta> = [
  {
    id: 'architecture',
    label: 'Architecture & Code',
    tagline: 'Stack pinning, type safety & module boundaries',
  },
  {
    id: 'experience',
    label: 'UI & Experience',
    tagline: 'Responsive layouts, states, themes & accessibility',
  },
  {
    id: 'quality',
    label: 'Quality & Safety',
    tagline: 'Security, speed budgets, tests & SEO semantics',
  },
  {
    id: 'style',
    label: 'Prompt Style',
    tagline: 'Output density, acceptance checks & milestones',
  },
];

export const PLAYGROUND_CONSTRAINTS: ReadonlyArray<PlaygroundConstraintDefinition> = [
  // 1. Architecture & Code
  {
    key: 'includeTechStack',
    category: 'architecture',
    label: 'Explicit stack',
    shortLabel: 'Stack',
    desc: 'Pin framework & tooling',
    directive: 'Explicit tech stack (pin concrete frameworks, runtime, styling & tooling)',
    defaultEnabled: true,
  },
  {
    key: 'strictTypes',
    category: 'architecture',
    label: 'Strict types',
    shortLabel: 'Types',
    desc: 'Typed interfaces & schemas',
    directive: 'Strict TypeScript (explicit interfaces, schemas, zero any)',
    defaultEnabled: true,
  },
  {
    key: 'modularArchitecture',
    category: 'architecture',
    label: 'Modular seams',
    shortLabel: 'Modular',
    desc: 'Clean folders & separation',
    directive: 'Modular architecture (separate UI components, hooks, services & data layer)',
    defaultEnabled: false,
  },
  {
    key: 'apiContracts',
    category: 'architecture',
    label: 'API contracts',
    shortLabel: 'API',
    desc: 'Typed routes & validation',
    directive: 'Explicit API contracts (typed endpoints, request/response schemas & error codes)',
    defaultEnabled: false,
  },

  // 2. UI & Experience
  {
    key: 'responsiveSpec',
    category: 'experience',
    label: 'Responsive rules',
    shortLabel: 'Responsive',
    desc: 'Desktop + mobile layouts',
    directive: 'Responsive breakpoints (desktop grid + mobile navigation & touch targets)',
    defaultEnabled: true,
  },
  {
    key: 'edgeStates',
    category: 'experience',
    label: 'Full UI states',
    shortLabel: 'UI States',
    desc: 'Empty, loading & error',
    directive: 'Complete UI state matrix (loading skeletons, empty views, error recovery & success)',
    defaultEnabled: true,
  },
  {
    key: 'accessibilityAA',
    category: 'experience',
    label: 'WCAG AA a11y',
    shortLabel: 'A11y',
    desc: 'Focus rings & ARIA labels',
    directive: 'WCAG AA accessibility (keyboard navigation, ARIA roles, contrast & reduced motion)',
    defaultEnabled: false,
  },
  {
    key: 'darkModeSupport',
    category: 'experience',
    label: 'Dark & light theme',
    shortLabel: 'Themes',
    desc: 'Dual-theme surface tokens',
    directive: 'Dual dark/light theme support with balanced contrast tokens across all surfaces',
    defaultEnabled: false,
  },

  // 3. Quality & Safety
  {
    key: 'securityHardening',
    category: 'quality',
    label: 'Security guards',
    shortLabel: 'Security',
    desc: 'Input sanitize & safe auth',
    directive: 'Security hardening (input validation, safe auth boundaries, zero hardcoded secrets)',
    defaultEnabled: false,
  },
  {
    key: 'performanceBudget',
    category: 'quality',
    label: 'Performance budget',
    shortLabel: 'Perf',
    desc: 'Fast load & 60fps motion',
    directive: 'Performance optimization (memoization, lazy loading & GPU compositor-only motion)',
    defaultEnabled: false,
  },
  {
    key: 'unitTests',
    category: 'quality',
    label: 'Test coverage',
    shortLabel: 'Tests',
    desc: 'Key unit & edge tests',
    directive: 'Automated unit & edge-case tests verifying core flows and error handling',
    defaultEnabled: false,
  },
  {
    key: 'seoMetadata',
    category: 'quality',
    label: 'SEO & semantics',
    shortLabel: 'SEO',
    desc: 'Semantic tags & meta data',
    directive: 'SEO & semantic HTML (structured landmarks, heading hierarchy & meta tags)',
    defaultEnabled: false,
  },

  // 4. Prompt Style
  {
    key: 'zeroBoilerplate',
    category: 'style',
    label: 'Zero boilerplate',
    shortLabel: 'No fluff',
    desc: 'Strip prose & TODOs',
    directive: 'Zero boilerplate (no filler prose, placeholders, or TODO stubs)',
    defaultEnabled: true,
  },
  {
    key: 'tokenLean',
    category: 'style',
    label: 'Ultra token-lean',
    shortLabel: 'Token-lean',
    desc: 'Compact imperative bullets',
    directive: 'Ultra token-efficient formatting (terse imperative bullets, maximum signal-to-token ratio)',
    defaultEnabled: false,
  },
  {
    key: 'acceptanceCriteria',
    category: 'style',
    label: 'Acceptance checks',
    shortLabel: 'Checks',
    desc: 'Verifiable done checklist',
    directive: 'Include crisp verifiable acceptance criteria for completion checks',
    defaultEnabled: false,
  },
  {
    key: 'stepByStepPlan',
    category: 'style',
    label: 'Build milestones',
    shortLabel: 'Phases',
    desc: 'Ordered delivery phases',
    directive: 'Sequence deliverables into clear step-by-step implementation milestones',
    defaultEnabled: false,
  },
];

export const DEFAULT_PLAYGROUND_TOGGLES: PlaygroundToggles = {
  includeTechStack: true,
  strictTypes: true,
  modularArchitecture: false,
  apiContracts: false,
  responsiveSpec: true,
  edgeStates: true,
  accessibilityAA: false,
  darkModeSupport: false,
  securityHardening: false,
  performanceBudget: false,
  unitTests: false,
  seoMetadata: false,
  zeroBoilerplate: true,
  tokenLean: false,
  acceptanceCriteria: false,
  stepByStepPlan: false,
};

export const ALL_ON_PLAYGROUND_TOGGLES: PlaygroundToggles = {
  includeTechStack: true,
  strictTypes: true,
  modularArchitecture: true,
  apiContracts: true,
  responsiveSpec: true,
  edgeStates: true,
  accessibilityAA: true,
  darkModeSupport: true,
  securityHardening: true,
  performanceBudget: true,
  unitTests: true,
  seoMetadata: true,
  zeroBoilerplate: true,
  tokenLean: true,
  acceptanceCriteria: true,
  stepByStepPlan: true,
};

export const LEAN_PLAYGROUND_TOGGLES: PlaygroundToggles = {
  includeTechStack: false,
  strictTypes: false,
  modularArchitecture: false,
  apiContracts: false,
  responsiveSpec: false,
  edgeStates: false,
  accessibilityAA: false,
  darkModeSupport: false,
  securityHardening: false,
  performanceBudget: false,
  unitTests: false,
  seoMetadata: false,
  zeroBoilerplate: true,
  tokenLean: true,
  acceptanceCriteria: false,
  stepByStepPlan: false,
};

/**
 * Compiles the user's included & excluded Playground constraints into a concise,
 * high-signal directive block for the prompt generator.
 */
export function buildConstraintContextDirectives(toggles: PlaygroundToggles): string | undefined {
  const included: string[] = [];
  const excluded: string[] = [];

  for (const item of PLAYGROUND_CONSTRAINTS) {
    if (toggles[item.key]) {
      included.push(item.directive);
    } else if (item.defaultEnabled) {
      // Explicitly call out excluded baseline constraints so the model honors their omission
      excluded.push(item.label.toLowerCase());
    }
  }

  const sections: string[] = [];
  if (included.length > 0) {
    sections.push(`Enforce selected constraints: ${included.join('; ')}`);
  }
  if (excluded.length > 0) {
    sections.push(`Omit excluded clauses unless required by brief: ${excluded.join(', ')}`);
  }

  return sections.length > 0 ? sections.join(' | ') : undefined;
}
