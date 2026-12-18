import type { ModeKey } from '../types/api.ts';
import type { ComplexityTier } from './complexity.ts';

export interface ModeSpec {
  key: ModeKey;
  label: string;
  minTokens: number;
  maxTokens: number;
  instruction: string;
}

export interface AdaptiveTokenBudget {
  minTokens: number;
  maxTokens: number;
  hardCeiling: number;
  directive: string;
}

export const MODE_SPECS: Record<ModeKey, ModeSpec> = {
  concise: {
    key: 'concise',
    label: 'Concise',
    minTokens: 200,
    maxTokens: 480,
    instruction:
      'MODE: CONCISE (max token savings). Cover the ENTIRE website/product with ALL essential features using ultra-compact keyword shorthand (Key: a | b | c, arrows ->, parentheticals). Zero prose fluff.',
  },
  balanced: {
    key: 'balanced',
    label: 'Balanced',
    minTokens: 380,
    maxTokens: 900,
    instruction:
      'MODE: BALANCED (complete build blueprint). Cover full site/app architecture, all pages/routes, visual tokens, every essential feature & flow, typed data models/state/API, UI states, responsive/a11y/SEO, and verification—packed tightly with high-signal keywords.',
  },
  detailed: {
    key: 'detailed',
    label: 'Detailed',
    minTokens: 650,
    maxTokens: 1650,
    instruction:
      'MODE: DETAILED (full production engineering spec). Scale generously with the idea: specify complete module/route tree, design system tokens & micro-interactions, every feature & sub-flow, exact entity/API/validation schemas, auth/security, edge states, performance/SEO/a11y budgets, and full verification checklist—all written in dense keyword notation without verbose prose.',
  },
};

export function getModeSpec(mode: ModeKey): ModeSpec {
  return MODE_SPECS[mode];
}

const COMPLEXITY_MULTIPLIER: Record<ComplexityTier, number> = {
  simple: 0.9,
  medium: 1.15,
  complex: 1.45,
  enterprise: 1.8,
};

/**
 * Computes an adaptive token range and generous safety ceiling based on mode,
 * architectural complexity, and user idea breadth so large ideas produce complete
 * end-to-end prompts without ever being prematurely truncated.
 */
export function getAdaptiveTokenBudget(
  mode: ModeKey,
  complexity: ComplexityTier,
  ideaWordCount: number
): AdaptiveTokenBudget {
  const spec = MODE_SPECS[mode];
  const tierFactor = COMPLEXITY_MULTIPLIER[complexity];
  const ideaScaleBonus = Math.min(320, Math.max(0, Math.round((ideaWordCount - 12) * 4.5)));

  const minTokens = Math.round(spec.minTokens * Math.min(1.25, tierFactor));
  const maxTokens = Math.round(spec.maxTokens * tierFactor + ideaScaleBonus);
  // Generous hard ceiling so complete multi-feature website specs are never clipped mid-section
  const hardCeiling = Math.max(Math.round(maxTokens * 1.65), 1100);

  const directive = [
    spec.instruction,
    `ADAPTIVE SCOPE (${complexity.toUpperCase()}): Target ~${minTokens}-${maxTokens} tokens, scaling naturally to include every essential page, module, flow, schema, and state needed to build the whole product end-to-end. Save tokens via dense engineering keywords—NEVER by skipping essential features.`,
  ].join('\n');

  return {
    minTokens,
    maxTokens,
    hardCeiling,
    directive,
  };
}
