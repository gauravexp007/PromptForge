import type { ModeKey, TargetKey } from '../types/prompt';

export interface PromptGapFix {
  id: string;
  label: string;
  shortLabel: string;
  pointsGain: number;
  description: string;
  clause: string;
}

export interface PromptQualityReport {
  overall: number;
  gradeLabel: 'Elite' | 'Strong' | 'Good' | 'Needs polish';
  breakdown: {
    completeness: number;
    clarity: number;
    efficiency: number;
  };
  passedChecks: string[];
  gaps: PromptGapFix[];
}

interface QualityCriterion {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  weight: number;
  appliesTo?: TargetKey[];
  pattern: RegExp;
  clause: string;
}

const UI_TARGETS: TargetKey[] = ['web', 'mobile', 'desktop', 'saas', 'ecommerce', 'extension', 'game'];

const CRITERIA: QualityCriterion[] = [
  {
    id: 'responsive',
    label: 'Responsive breakpoints',
    shortLabel: 'Responsive',
    description: 'Explicit mobile, tablet, and desktop layout behavior without overflow.',
    weight: 14,
    appliesTo: UI_TARGETS,
    pattern: /\b(responsive|breakpoints?|mobile[- ]first|tablet|viewport|sm:|md:|lg:|adaptive|grid|flex|overflow)\b/i,
    clause:
      '- Responsive layout: mobile-first fluid grid with clean breakpoints (mobile <640px, tablet 768px, desktop 1280px+), collapsible nav on narrow screens, and zero horizontal overflow.',
  },
  {
    id: 'error-states',
    label: 'Error & fallback states',
    shortLabel: 'Error states',
    description: 'Graceful inline errors, retry triggers, and failure handling.',
    weight: 15,
    pattern: /\b(error states?|error handling|fallbacks?|retry|failed|exceptions?|catch|timeouts?|graceful|validation errors?)\b/i,
    clause:
      '- Error handling: surface clear inline error states with actionable retry controls, graceful API/network fallbacks, and safe boundary recovery.',
  },
  {
    id: 'accessibility',
    label: 'Accessibility (a11y)',
    shortLabel: 'Accessibility',
    description: 'ARIA attributes, keyboard focus navigation, and WCAG contrast.',
    weight: 14,
    appliesTo: UI_TARGETS,
    pattern: /\b(accessibility|a11y|wcag|aria[- ]|keyboard nav\w*|screen readers?|focus[- ]visible|focus rings?|contrast|reduced[- ]motion|semantic html)\b/i,
    clause:
      '- Accessibility: semantic landmarks, descriptive ARIA labels, full keyboard navigation with visible focus rings, WCAG AA contrast, and prefers-reduced-motion support.',
  },
  {
    id: 'loading-empty',
    label: 'Loading & empty states',
    shortLabel: 'Loading & empty',
    description: 'Skeleton loaders, optimistic feedback, and clear empty-state CTAs.',
    weight: 12,
    appliesTo: UI_TARGETS,
    pattern: /\b(loading states?|skeletons?|spinners?|shimmer|empty states?|zero[- ]states?|optimistic|placeholder states?)\b/i,
    clause:
      '- Loading & empty states: render non-jarring skeleton placeholders during fetches, disabled submit states while pending, and clear empty states with primary CTAs.',
  },
  {
    id: 'validation-security',
    label: 'Validation & security',
    shortLabel: 'Validation',
    description: 'Strict input schemas, sanitization, and safe state/API guards.',
    weight: 13,
    pattern: /\b(validat\w*|schemas?|zod|sanitiz\w*|auth\w*|rate[- ]limit\w*|permissions?|strict types?|typescript|input guards?|security)\b/i,
    clause:
      '- Validation & safety: validate all user inputs and API payloads against strict typed schemas, reject malformed values cleanly, and keep sensitive keys server-side.',
  },
  {
    id: 'edge-cases',
    label: 'Edge cases & constraints',
    shortLabel: 'Edge cases',
    description: 'Boundary conditions, truncation, concurrency, or offline guards.',
    weight: 11,
    pattern: /\b(edge cases?|boundar(?:y|ies)|truncat\w*|debounc\w*|throttl\w*|pagination|rate[- ]limit\w*|idempoten\w*|offline|concurrency|duplicates?)\b/i,
    clause:
      '- Edge cases: guard against long text truncation, rapid double-submits, stale async responses (abort previous requests), and empty or malformed payloads.',
  },
  {
    id: 'architecture',
    label: 'Stack & data contract',
    shortLabel: 'Architecture',
    description: 'Concrete tech stack, component hierarchy, or data/API structure.',
    weight: 12,
    pattern: /\b(stack|react|next|vue|svelte|node|express|postgres|firebase|tailwind|typescript|apis?|endpoints?|schemas?|state|components?|modules?|architecture)\b/i,
    clause:
      '- Architecture & data flow: define clean modular components, strict TypeScript interfaces for core entities, and clear separation between UI state and API/data layers.',
  },
];

const FLUFF_PATTERNS: RegExp[] = [
  /\b(please|kindly|could you|can you please|i would like you to|act as an expert|you are an expert)\b/gi,
  /\b(make sure to|don't forget to|feel free to|it would be great if)\b/gi,
  /\b(very nice|really good|super awesome|amazing ui|modern and sleek|beautiful design)\b/gi,
];

const VAGUE_PATTERNS: RegExp[] = [
  /\b(etc\.?|and stuff|things like that|somehow|whatever works|something nice)\b/gi,
];

export function estimatePromptTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  // Close approximation to cl100k_base (~3.85 chars per token on structured prompts)
  return Math.max(1, Math.round(trimmed.length / 3.85));
}

export function gradePromptQuality(
  prompt: string,
  target?: TargetKey,
  mode: ModeKey = 'balanced'
): PromptQualityReport {
  const trimmed = prompt.trim();
  if (!trimmed) {
    return {
      overall: 0,
      gradeLabel: 'Needs polish',
      breakdown: { completeness: 0, clarity: 0, efficiency: 0 },
      passedChecks: [],
      gaps: [],
    };
  }

  const applicableCriteria = CRITERIA.filter(
    (c) => !c.appliesTo || !target || c.appliesTo.includes(target)
  );

  let totalWeight = 0;
  let earnedWeight = 0;
  const passedChecks: string[] = [];
  const gaps: PromptGapFix[] = [];

  for (const criterion of applicableCriteria) {
    totalWeight += criterion.weight;
    if (criterion.pattern.test(trimmed)) {
      earnedWeight += criterion.weight;
      passedChecks.push(criterion.shortLabel);
    } else {
      const pointsGain = Math.max(3, Math.round((criterion.weight / Math.max(totalWeight, 60)) * 45));
      gaps.push({
        id: criterion.id,
        label: criterion.label,
        shortLabel: criterion.shortLabel,
        pointsGain,
        description: criterion.description,
        clause: criterion.clause,
      });
    }
  }

  // Base completeness from criteria + structural presence
  const rawCriteriaScore = totalWeight > 0 ? (earnedWeight / totalWeight) * 100 : 80;
  const lineCount = trimmed.split('\n').filter((l) => l.trim().length > 0).length;
  const hasStructureBonus = lineCount >= 4 ? 10 : lineCount >= 2 ? 5 : 0;
  const completeness = Math.min(100, Math.round(rawCriteriaScore * 0.9 + hasStructureBonus));

  // Clarity: headings, bullet points, specific constraints, low vague filler
  const lines = trimmed.split('\n');
  const headingCount = lines.filter((l) => {
    const t = l.trim();
    return (
      /^[A-Z][A-Z0-9 ,&/-]{2,42}:/.test(t) ||
      /^[A-Z][A-Za-z0-9 ,&/—–-]{2,54}:$/.test(t) ||
      /^#{1,3}\s+/.test(t)
    );
  }).length;
  const bulletCount = lines.filter((l) => /^\s*([-*•]|\d+\.)\s+/.test(l)).length;

  let vagueHits = 0;
  for (const rx of VAGUE_PATTERNS) {
    vagueHits += (trimmed.match(rx) ?? []).length;
  }

  let clarity = 64;
  if (headingCount >= 2) clarity += 16;
  else if (headingCount === 1) clarity += 9;
  if (bulletCount >= 4) clarity += 14;
  else if (bulletCount >= 2) clarity += 8;
  if (trimmed.length >= 220) clarity += 6;
  clarity -= Math.min(24, vagueHits * 8);
  clarity = Math.max(35, Math.min(100, Math.round(clarity)));

  // Token Efficiency: zero conversational fluff, dense signal per token, appropriate budget for mode
  let fluffHits = 0;
  for (const rx of FLUFF_PATTERNS) {
    fluffHits += (trimmed.match(rx) ?? []).length;
  }

  const tokens = estimatePromptTokens(trimmed);
  const idealMaxTokens = mode === 'concise' ? 280 : mode === 'balanced' ? 560 : 950;
  const idealMinTokens = mode === 'concise' ? 45 : 75;

  let efficiency = 96 - Math.min(28, fluffHits * 7);
  if (tokens > idealMaxTokens) {
    const overflowRatio = (tokens - idealMaxTokens) / idealMaxTokens;
    efficiency -= Math.min(24, Math.round(overflowRatio * 26));
  } else if (tokens < idealMinTokens) {
    efficiency -= 10;
  }

  // Check for excessive line repetition
  const normalizedLines = lines
    .map((l) => l.trim().toLowerCase())
    .filter((l) => l.length > 24);
  const uniqueLines = new Set(normalizedLines);
  if (normalizedLines.length > uniqueLines.size + 1) {
    efficiency -= Math.min(12, (normalizedLines.length - uniqueLines.size) * 4);
  }
  efficiency = Math.max(40, Math.min(100, Math.round(efficiency)));

  const overall = Math.min(
    100,
    Math.round(completeness * 0.45 + clarity * 0.3 + efficiency * 0.25)
  );

  // Re-calibrate gap pointsGain so adding them realistically approaches 100
  const headroom = Math.max(0, 100 - overall);
  const sortedGaps = gaps.slice(0, 5).map((g, idx, arr) => ({
    ...g,
    pointsGain:
      headroom > 0
        ? Math.max(2, Math.min(9, Math.round(headroom / Math.max(arr.length, 1)) + (idx === 0 ? 1 : 0)))
        : 2,
  }));

  const gradeLabel: PromptQualityReport['gradeLabel'] =
    overall >= 90 ? 'Elite' : overall >= 80 ? 'Strong' : overall >= 68 ? 'Good' : 'Needs polish';

  return {
    overall,
    gradeLabel,
    breakdown: {
      completeness,
      clarity,
      efficiency,
    },
    passedChecks,
    gaps: sortedGaps,
  };
}

export function applyGapFixes(prompt: string, fixes: PromptGapFix[]): string {
  if (fixes.length === 0) return prompt;
  const trimmed = prompt.trimEnd();
  const hasQualityHeader = /^QUALITY & EDGE ESSENTIALS:/m.test(trimmed);
  const clauses = fixes.map((f) => f.clause).join('\n');

  if (hasQualityHeader) {
    return `${trimmed}\n${clauses}`;
  }

  return `${trimmed}\n\nQUALITY & EDGE ESSENTIALS:\n${clauses}`;
}
