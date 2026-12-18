import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_ON_PLAYGROUND_TOGGLES,
  buildConstraintContextDirectives,
  CONSTRAINT_CATEGORIES,
  DEFAULT_PLAYGROUND_TOGGLES,
  PLAYGROUND_CONSTRAINTS,
} from '../src/data/playgroundConstraints';
import {
  buildJsonExport,
  buildMarkdownExport,
  formatForPreset,
  SMART_COPY_PRESETS,
} from '../src/utils/exportPresets';
import {
  appendVersionSnapshot,
  carryOverPromptVersions,
  computePromptDiff,
  loadPromptVersions,
  savePromptVersions,
} from '../src/utils/promptDiff';
import {
  applyGapFixes,
  estimatePromptTokens,
  gradePromptQuality,
} from '../src/utils/promptQuality';
import {
  extractPromptVariables,
  insertVariableIntoPrompt,
  loadSavedPromptOverrides,
  removeSavedPromptOverride,
  resolvePromptVariables,
  sanitizeVariableName,
  saveSavedPromptOverride,
  splitLineWithVariables,
} from '../src/utils/promptVariables';
import {
  GUEST_FREE_PROMPT_LIMIT,
  getGuestPromptCount,
  getGuestPromptsRemaining,
  incrementGuestPromptCount,
  resetGuestPromptCount,
  setGuestPromptCount,
} from '../src/utils/guestQuota';

// Lightweight in-memory localStorage polyfill for Node Vitest environment
function installMockWindowStorage() {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      store.set(key, String(val));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
  (globalThis as unknown as { window: { localStorage: typeof mockLocalStorage } }).window = {
    localStorage: mockLocalStorage,
  };
  return store;
}

describe('PromptForge Feature Engines', () => {
  beforeEach(() => {
    installMockWindowStorage();
  });

  describe('Prompt Quality Score & One-Click Gap Fixes', () => {
    it('grades weak vague prompts lower and surfaces actionable gap fixes', () => {
      const weak = 'Please make sure to build a very nice website etc. and stuff for my business.';
      const report = gradePromptQuality(weak, 'web', 'balanced');

      expect(report.overall).toBeLessThan(70);
      expect(report.gaps.length).toBeGreaterThanOrEqual(4);
      expect(report.gaps.some((g) => g.id === 'responsive')).toBe(true);
      expect(report.gaps.some((g) => g.id === 'accessibility')).toBe(true);
      expect(report.gaps.some((g) => g.id === 'error-states')).toBe(true);
    });

    it('eliminates each individual gap when applied and reaches high score after applying all gaps', () => {
      const draft = [
        'PROJECT BRIEF: Build a recipe bookmarking app.',
        'FEATURES:',
        '- Save recipes with ingredients and cooking steps.',
        '- Filter recipes by category and cook time.',
      ].join('\n');

      const initial = gradePromptQuality(draft, 'web', 'balanced');
      expect(initial.gaps.length).toBeGreaterThan(0);

      // Every single gap fix should eliminate itself upon application
      for (const gap of initial.gaps) {
        const patchedSingle = applyGapFixes(draft, [gap]);
        const afterSingle = gradePromptQuality(patchedSingle, 'web', 'balanced');
        expect(afterSingle.gaps.some((g) => g.id === gap.id)).toBe(false);
        expect(afterSingle.breakdown.completeness).toBeGreaterThan(
          initial.breakdown.completeness
        );
      }

      // Applying all gaps sequentially must never duplicate the QUALITY & EDGE ESSENTIALS header
      let running = draft;
      let report = initial;
      while (report.gaps.length > 0) {
        running = applyGapFixes(running, [report.gaps[0]]);
        report = gradePromptQuality(running, 'web', 'balanced');
      }

      const headerMatches = running.match(/^QUALITY & EDGE ESSENTIALS:/gm) ?? [];
      expect(headerMatches).toHaveLength(1);
      expect(report.overall).toBeGreaterThanOrEqual(88);
      expect(report.gaps).toHaveLength(0);
    });

    it('applies target-aware criteria (CLI skips responsive and accessibility checks)', () => {
      const cliPrompt = [
        'CLI MISSION: Build a Node.js CSV-to-JSON transformer.',
        'STACK: TypeScript (strict), Zod schema validation.',
        'COMMANDS & FLAGS:',
        '- Supports stdin piping, --pretty, and --output flags.',
        '- Edge cases: handles malformed rows, truncation, and duplicate headers.',
        'ERRORS & EXIT CODES:',
        '- Clear error handling with retry hints and POSIX exit codes.',
      ].join('\n');

      const cliReport = gradePromptQuality(cliPrompt, 'cli', 'concise');
      expect(cliReport.gaps.some((g) => g.id === 'responsive')).toBe(false);
      expect(cliReport.gaps.some((g) => g.id === 'accessibility')).toBe(false);
      expect(cliReport.overall).toBeGreaterThanOrEqual(88);
    });

    it('counts comma-containing uppercase and Title Case headings toward clarity', () => {
      const structured = [
        'PROJECT BRIEF & STACK: Build a responsive web storefront with strict TypeScript.',
        'PAGES & SURFACES:',
        '- Sticky header with search and mobile drawer.',
        '- Faceted catalog grid and checkout flow.',
        'DATA, STATES & QUALITY:',
        '- Skeleton loading, empty states, inline error states with retry, and WCAG AA accessibility.',
        '- Edge case boundary guards and Zod input validation.',
      ].join('\n');

      const report = gradePromptQuality(structured, 'web', 'balanced');
      expect(report.breakdown.clarity).toBeGreaterThanOrEqual(92);
      expect(report.overall).toBeGreaterThanOrEqual(90);
      expect(report.gradeLabel).toBe('Elite');
    });
  });

  describe('Version History & Side-by-Side Diff', () => {
    it('computes accurate line diffs, inline word spans, and token savings', () => {
      const v1 = [
        'ROLE: Senior web engineer.',
        'STACK: React, JavaScript, CSS.',
        'REQUIREMENTS:',
        '- Build a verbose dashboard with many extra filler words and redundant clauses.',
        '- Include legacy jQuery modal plugin.',
      ].join('\n');

      const v2 = [
        'ROLE: Senior web engineer.',
        'STACK: React 19, TypeScript, Tailwind CSS.',
        'REQUIREMENTS:',
        '- Build a concise dashboard.',
        '- Include accessible focus-trap modal.',
      ].join('\n');

      const diff = computePromptDiff(v1, v2);
      expect(diff.addedLines).toBeGreaterThan(0);
      expect(diff.removedLines).toBeGreaterThan(0);
      expect(diff.tokenDelta).toBeLessThan(0);
      expect(diff.tokenDeltaPercent).toBeLessThan(0);

      const modifiedStackRow = diff.rows.find(
        (r) => r.type === 'modify' && r.leftText.startsWith('STACK:')
      );
      expect(modifiedStackRow).toBeDefined();
      expect(modifiedStackRow?.leftSpans?.some((s) => s.type === 'remove')).toBe(true);
      expect(modifiedStackRow?.rightSpans?.some((s) => s.type === 'add')).toBe(true);
    });

    it('deduplicates consecutive identical snapshots and persists across Regenerate/Shorten via carryOverPromptVersions', () => {
      let versions = appendVersionSnapshot([], {
        label: 'Initial',
        source: 'initial',
        prompt: 'GOAL: Build v1',
        tokens: estimatePromptTokens('GOAL: Build v1'),
      });
      // Duplicate text must be ignored
      versions = appendVersionSnapshot(versions, {
        label: 'Duplicate',
        source: 'edited',
        prompt: 'GOAL: Build v1  ',
      });
      expect(versions).toHaveLength(1);

      versions = appendVersionSnapshot(versions, {
        label: '+ Accessibility',
        source: 'gap-fix',
        prompt: 'GOAL: Build v1\n- Accessibility: WCAG AA',
      });
      expect(versions).toHaveLength(2);

      savePromptVersions('prm_origin', versions);
      expect(loadPromptVersions('prm_origin')).toHaveLength(2);

      // Carry over to a newly regenerated prompt ID
      carryOverPromptVersions('prm_origin', 'prm_regen');
      const carried = loadPromptVersions('prm_regen');
      expect(carried).toHaveLength(2);
      expect(carried[0].label).toBe('Initial');
      expect(carried[1].label).toBe('+ Accessibility');

      // Fallback seed works even when origin has no stored snapshots yet
      carryOverPromptVersions('prm_untracked', 'prm_shortened', {
        prompt: 'GOAL: Untracked original prompt',
        tokens: 12,
      });
      const seeded = loadPromptVersions('prm_shortened');
      expect(seeded).toHaveLength(1);
      expect(seeded[0].prompt).toBe('GOAL: Untracked original prompt');
      expect(seeded[0].tokens).toBe(12);
    });
  });

  describe('Dynamic Variables ({{brand}}, {{stack}})', () => {
    it('extracts deduplicated variables in appearance order and sanitizes user variable names', () => {
      const prompt = 'Build {{brand}} on {{ stack }} for {{brand}} using {{api_base}}.';
      expect(extractPromptVariables(prompt)).toEqual(['brand', 'stack', 'api_base']);

      expect(sanitizeVariableName('{{My Brand}}')).toBe('my_brand');
      expect(sanitizeVariableName('  123_Auth Provider! ')).toBe('auth_provider');
      expect(sanitizeVariableName('999')).toBe('');
    });

    it('inserts variables cleanly under a single VARIABLES header without duplicates', () => {
      const base = 'GOAL: Build a landing page.';
      const withBrand = insertVariableIntoPrompt(base, 'brand');
      expect(withBrand).toContain('VARIABLES:\n- Brand & product name: {{brand}}');

      // Duplicate insert is a no-op
      expect(insertVariableIntoPrompt(withBrand, 'brand')).toBe(withBrand);

      // Second variable appends under existing VARIABLES: header
      const withStack = insertVariableIntoPrompt(withBrand, 'stack');
      expect(withStack.match(/^VARIABLES:/gm)).toHaveLength(1);
      expect(extractPromptVariables(withStack)).toEqual(['brand', 'stack']);
    });

    it('resolves filled values safely (including $& special chars) while preserving unfilled placeholders', () => {
      const prompt = 'Create {{brand}} using {{stack}} for {{audience}}.';
      const res = resolvePromptVariables(prompt, {
        brand: 'Acme $& Co',
        stack: 'React + TS',
        audience: '   ',
      });

      expect(res.resolved).toBe('Create Acme $& Co using React + TS for {{audience}}.');
      expect(res.filledCount).toBe(2);
      expect(res.totalCount).toBe(3);

      const segments = splitLineWithVariables('Brand: {{brand}} · Stack: {{stack}}', {
        brand: 'Nova',
      });
      expect(segments.filter((s) => s.type === 'variable')).toEqual([
        { type: 'variable', text: '{{brand}}', varName: 'brand', filledValue: 'Nova' },
        { type: 'variable', text: '{{stack}}', varName: 'stack', filledValue: undefined },
      ]);
    });

    it('persists and cleans up Saved Prompt dynamic variable overrides in localStorage', () => {
      const saved = saveSavedPromptOverride('sav_1', 'GOAL: {{brand}} dashboard');
      expect(saved.sav_1).toBe('GOAL: {{brand}} dashboard');
      expect(loadSavedPromptOverrides().sav_1).toBe('GOAL: {{brand}} dashboard');

      const afterRemove = removeSavedPromptOverride('sav_1');
      expect(afterRemove.sav_1).toBeUndefined();
      expect(loadSavedPromptOverrides().sav_1).toBeUndefined();
    });
  });

  describe('Smart Export Presets (.md, .json, .cursorrules, Claude, ChatGPT, AI Builders)', () => {
    const samplePayload = {
      title: 'PulseBoard Analytics Workspace',
      idea: 'Build a multi-tenant SaaS analytics workspace',
      prompt: [
        'CONTEXT & STACK: Build PulseBoard with React 19, TypeScript, Tailwind CSS.',
        'ROUTES & LAYOUT:',
        '- Collapsible sidebar and sticky filter bar.',
        'DATA, STATES & QUALITY:',
        '- Skeleton loaders, empty states, and WCAG AA accessibility.',
      ].join('\n'),
      target: 'saas' as const,
      mode: 'balanced' as const,
      tokens: { input: 24, output: 86, savedPercent: 38.4 },
      folder: 'SaaS Specs',
      tags: ['analytics', 'v2'],
    };

    it('formats every smart copy preset cleanly with target metadata and full body', () => {
      expect(SMART_COPY_PRESETS).toHaveLength(4);

      const cursor = formatForPreset('cursorrules', samplePayload);
      expect(cursor).toContain('# .cursorrules — PulseBoard Analytics Workspace');
      expect(cursor).toContain('CONTEXT & STACK:');

      const claude = formatForPreset('claude-projects', samplePayload);
      expect(claude).toContain('<project_instructions>');
      expect(claude).toContain('</project_instructions>');
      expect(claude).toContain('DATA, STATES & QUALITY:');

      const chatgpt = formatForPreset('chatgpt-custom', samplePayload);
      expect(chatgpt).toContain('### What would you like ChatGPT to know about this project?');
      expect(chatgpt).toContain('### How would you like ChatGPT to respond?');

      const builders = formatForPreset('ai-app-builders', samplePayload);
      expect(builders).toContain('BUILD SPECIFICATION — PulseBoard Analytics Workspace');
      expect(builders).toContain('ROUTES & LAYOUT:');
    });

    it('exports valid Markdown frontmatter and structured JSON with comma-heading parsing', () => {
      const md = buildMarkdownExport(samplePayload);
      expect(md.filename).toBe('pulseboard-analytics-workspace.md');
      expect(md.content).toContain('collection: "SaaS Specs"');
      expect(md.content).toContain('tags: ["analytics", "v2"]');
      expect(md.content).toContain('output_tokens: 86');

      const jsonExport = buildJsonExport(samplePayload);
      expect(jsonExport.filename).toBe('pulseboard-analytics-workspace.json');
      const parsed = JSON.parse(jsonExport.content);
      expect(parsed.schema).toBe('promptforge.spec.v1');
      expect(parsed.collection).toBe('SaaS Specs');
      expect(parsed.tags).toEqual(['analytics', 'v2']);
      const headings = parsed.sections.map((s: { heading: string }) => s.heading);
      expect(headings).toContain('CONTEXT & STACK');
      expect(headings).toContain('ROUTES & LAYOUT');
      expect(headings).toContain('DATA, STATES & QUALITY');
    });
  });

  describe('Categorized Playground Constraints', () => {
    it('organizes 16 constraints across 4 categories and compiles included & excluded directives safely under 2000 chars', () => {
      expect(CONSTRAINT_CATEGORIES).toHaveLength(4);
      expect(PLAYGROUND_CONSTRAINTS.length).toBeGreaterThanOrEqual(16);

      for (const cat of CONSTRAINT_CATEGORIES) {
        const items = PLAYGROUND_CONSTRAINTS.filter((c) => c.category === cat.id);
        expect(items.length).toBeGreaterThanOrEqual(3);
      }

      const customDirectives = buildConstraintContextDirectives({
        ...DEFAULT_PLAYGROUND_TOGGLES,
        includeTechStack: false,
        securityHardening: true,
        accessibilityAA: true,
        unitTests: true,
      });

      expect(customDirectives).toContain('Security hardening');
      expect(customDirectives).toContain('WCAG AA accessibility');
      expect(customDirectives).toContain('Automated unit & edge-case tests');
      expect(customDirectives).toContain('Omit excluded clauses');
      expect(customDirectives).toContain('explicit stack');

      const allOnDirectives = buildConstraintContextDirectives(ALL_ON_PLAYGROUND_TOGGLES);
      expect(allOnDirectives).toBeTruthy();
      expect(allOnDirectives!.length).toBeLessThanOrEqual(1980);
    });
  });

  describe('Firebase Blueprint & Firestore Security Rules Integrity', () => {
    it('defines all PromptForge Firestore collections in firebase-blueprint.json and secures every path in firestore.rules', () => {
      const rootDir = process.cwd();
      const blueprint = JSON.parse(
        fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf-8')
      ) as {
        entities: Record<string, { properties: Record<string, unknown>; required?: string[] }>;
        firestore: Record<string, { schema: { $ref: string } }>;
      };

      expect(Object.keys(blueprint.entities)).toEqual([
        'UserProfile',
        'UserPrivateInfo',
        'PromptHistoryItem',
        'SavedPromptItem',
        'PromptFeedbackItem',
      ]);

      const expectedPaths = [
        '/users/{userId}',
        '/users/{userId}/private/info',
        '/users/{userId}/history/{promptId}',
        '/users/{userId}/saved/{savedId}',
        '/users/{userId}/feedback/{promptId}',
      ];
      expect(Object.keys(blueprint.firestore)).toEqual(expectedPaths);

      const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf-8');
      expect(rules).toContain("rules_version = '2';");
      expect(rules).toContain('allow read, write: if false;');
      expect(rules).toContain('function isValidId(id)');
      expect(rules).toContain('match /users/{userId}');
      expect(rules).toContain('match /private/info');
      expect(rules).toContain('match /history/{promptId}');
      expect(rules).toContain('match /saved/{savedId}');
      expect(rules).toContain('match /feedback/{promptId}');
      expect(rules).toContain('isValidUserProfile');
      expect(rules).toContain('isValidUserPrivateInfo');
      expect(rules).toContain('isValidHistoryItem');
      expect(rules).toContain('isValidSavedItem');
      expect(rules).toContain('isValidFeedbackItem');
    });
  });

  describe('Guest Free Prompt Quota', () => {
    it('tracks up to 5 free prompts in memory without localStorage and resets cleanly', () => {
      resetGuestPromptCount();
      expect(GUEST_FREE_PROMPT_LIMIT).toBe(5);
      expect(getGuestPromptCount()).toBe(0);
      expect(getGuestPromptsRemaining()).toBe(5);

      expect(incrementGuestPromptCount()).toBe(1);
      expect(getGuestPromptsRemaining()).toBe(4);
      expect(incrementGuestPromptCount(2)).toBe(3);
      expect(getGuestPromptsRemaining()).toBe(2);
      expect(globalThis.window.localStorage.length).toBe(0);

      expect(incrementGuestPromptCount(10)).toBe(5);
      expect(getGuestPromptCount()).toBe(5);
      expect(getGuestPromptsRemaining()).toBe(0);

      resetGuestPromptCount();
      expect(getGuestPromptCount()).toBe(0);
      expect(getGuestPromptsRemaining()).toBe(5);

      expect(setGuestPromptCount(-4)).toBe(0);
      expect(getGuestPromptsRemaining()).toBe(5);
    });
  });
});
