import type { ModeKey } from '../types/api.ts';
import { getModeSpec } from './modes.ts';

const PREAMBLE_PATTERNS: RegExp[] = [
  /^(sure|certainly|absolutely|of course|here(?:'s| is)|great idea|below is)[^\n]*\n+/i,
  /^i(?:'ve| have)\s+(?:optimized|rewritten|created|generated)[^\n]*\n+/i,
  /^apologies[^\n]*\n+/i,
];

const TRAILING_FLUFF_PATTERNS: RegExp[] = [
  /\n+(?:hope this helps|let me know if|feel free to|happy coding|good luck)[^\n]*$/i,
  /\n+(?:note:|explanation:)[\s\S]*$/i,
];

const BUILD_SECTION_HEADERS = new Set([
  'ROLE',
  'GOAL',
  'STACK',
  'TECH STACK',
  'REQUIREMENTS',
  'CONSTRAINTS',
  'DELIVERABLES',
  'ARCHITECTURE',
  'ARCHITECTURE & STACK',
  'STATES',
  'EDGE CASES',
  'VERIFICATION',
  'PROJECT BRIEF',
  'VISUAL DIRECTION',
  'PAGE SECTIONS',
  'INTERACTIONS & RESPONSIVE',
  'STOREFRONT BRIEF',
  'BRAND & VISUAL DIRECTION',
  'CATALOG & FILTERING',
  'CART & CHECKOUT FLOW',
  'STACK & STATES',
  'WORKFLOWS & DATA',
  'UI STATES & CONSTRAINTS',
  'SYSTEM OVERVIEW',
  'ROLES & DATA MODEL',
  'CORE WORKFLOWS',
  'SECURITY & EDGE CASES',
  'GAME CONCEPT',
  'CORE LOOP & CONTROLS',
  'VISUALS & AUDIO',
  'PROGRESSION & SCORING',
  'AGENT MISSION',
  'TOOLS & SCHEMAS',
  'EXECUTION LOOP',
  'GUARDRAILS',
  'APP BRIEF',
  'SCREENS & NAVIGATION',
  'CORE FEATURES',
  'TOUCH & OFFLINE UX',
  'MOBILE STACK',
  'DESKTOP BRIEF',
  'WINDOW & MENUS',
  'LOCAL STORAGE & SHORTCUTS',
  'DESKTOP STACK',
  'EXTENSION BRIEF',
  'MANIFEST & PERMISSIONS',
  'POPUP & CONTENT SCRIPTS',
  'STORAGE & MESSAGING',
  'CLI MISSION',
  'COMMANDS & FLAGS',
  'INPUT & OUTPUT CONTRACT',
  'ERRORS & EXIT CODES',
  'PAAS BRIEF',
  'CONTROL & DATA PLANE',
  'PROVISIONING & DEPLOY',
  'TENANCY & SECRETS',
  'OBSERVABILITY & SCALING',
  'CONTEXT & STACK',
  'ROUTES & LAYOUT',
  'CORE MODULES & FLOWS',
  'DATA & API CONTRACTS',
  'DESIGN, STATES & CONSTRAINTS',
  'PROJECT BRIEF & STACK',
  'PAGES & SURFACES',
  'ESSENTIAL FEATURES & WORKFLOWS',
  'DATA, STATES & QUALITY',
]);

export interface PostProcessOptions {
  mode: ModeKey;
  countTokens: (text: string) => number;
  maxTokensOverride?: number;
}

function isStandaloneSectionHeader(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('- ') || /^\d+\.\s+/.test(trimmed)) return false;
  const candidate = trimmed.replace(/:$/, '').toUpperCase();
  if (BUILD_SECTION_HEADERS.has(candidate)) return true;
  // Recognize uppercase section labels (e.g. "DATA, STATES & QUALITY:")
  if (/^[A-Z][A-Z0-9 ,&/-]{2,42}:$/.test(trimmed)) return true;
  // Recognize Title Case or Phased headings ending in ":" (e.g. "Phase 1 — Visual System:", "Core Capabilities:")
  return /^[A-Z][A-Za-z0-9 ,&/—–-]{2,54}:$/.test(trimmed);
}

function isBulletLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('- ') || /^\d+\.\s+/.test(trimmed);
}

function stripMarkdownNoise(line: string): string {
  const cleaned = line
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[*•]\s+/, '- ')
    .trimEnd();

  return cleaned;
}

function removeEmptySectionHeaders(lines: string[]): string[] {
  const result = [...lines];

  // Iteratively strip any standalone section header that has no content line below it
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = result.length - 1; i >= 0; i -= 1) {
      const current = result[i].trim();
      if (!current) continue;

      if (isStandaloneSectionHeader(current)) {
        // Look ahead for the next non-blank line
        let nextNonBlankIdx = i + 1;
        while (nextNonBlankIdx < result.length && result[nextNonBlankIdx].trim() === '') {
          nextNonBlankIdx += 1;
        }
        const hasContent =
          nextNonBlankIdx < result.length && !isStandaloneSectionHeader(result[nextNonBlankIdx]);
        if (!hasContent) {
          result.splice(i, 1);
          changed = true;
        }
      }
    }

    // Collapse duplicate/leading/trailing blank lines
    for (let i = result.length - 1; i >= 0; i -= 1) {
      if (
        result[i].trim() === '' &&
        (i === 0 || i === result.length - 1 || result[i - 1].trim() === '')
      ) {
        result.splice(i, 1);
        changed = true;
      }
    }
  }

  return result;
}

/**
 * Finds the best bullet line to trim when enforcing a hard token ceiling.
 * Prefers trimming from whichever section currently has the MOST bullets (> 2),
 * so every section—especially DELIVERABLES—retains its core bullet items.
 */
function findBalancedDropIndex(lines: string[]): number {
  const sectionBullets: Array<{ indices: number[] }> = [];
  let currentGroup: number[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (isStandaloneSectionHeader(trimmed)) {
      if (currentGroup.length > 0) {
        sectionBullets.push({ indices: currentGroup });
      }
      currentGroup = [];
    } else if (isBulletLine(trimmed)) {
      currentGroup.push(i);
    }
  }
  if (currentGroup.length > 0) {
    sectionBullets.push({ indices: currentGroup });
  }

  // Pick the last bullet from the largest section that still has > 2 bullets
  let widestGroup: number[] | null = null;
  for (const group of sectionBullets) {
    if (group.indices.length > 2) {
      if (!widestGroup || group.indices.length > widestGroup.length) {
        widestGroup = group.indices;
      }
    }
  }
  if (widestGroup) {
    return widestGroup[widestGroup.length - 1];
  }

  // Next, allow trimming from any section with > 1 bullet (never emptying a section completely)
  for (const group of sectionBullets) {
    if (group.indices.length > 1) {
      if (!widestGroup || group.indices.length > widestGroup.length) {
        widestGroup = group.indices;
      }
    }
  }
  if (widestGroup) {
    return widestGroup[widestGroup.length - 1];
  }

  return -1;
}

export function postProcessPrompt(raw: string, options: PostProcessOptions): string {
  let text = raw.replace(/\r\n/g, '\n').trim();

  // Strip surrounding fenced code blocks if LLM wrapped the output
  const fenceMatch = text.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  } else {
    text = text.replace(/^```[a-zA-Z0-9_-]*\n?/gm, '').replace(/\n?```$/gm, '').trim();
  }

  // Strip conversational greetings/preambles
  for (const pattern of PREAMBLE_PATTERNS) {
    text = text.replace(pattern, '').trim();
  }

  // Strip trailing pleasantries/explanations
  for (const pattern of TRAILING_FLUFF_PATTERNS) {
    text = text.replace(pattern, '').trim();
  }

  // Clean markdown noise and deduplicate requirement lines
  const rawLines = text.split('\n');
  const seenBullets = new Set<string>();
  let cleanedLines: string[] = [];
  let consecutiveBlanks = 0;

  for (const rawLine of rawLines) {
    const cleaned = stripMarkdownNoise(rawLine);
    const trimmed = cleaned.trim();

    if (!trimmed) {
      if (cleanedLines.length > 0 && consecutiveBlanks === 0) {
        cleanedLines.push('');
        consecutiveBlanks += 1;
      }
      continue;
    }

    consecutiveBlanks = 0;

    if (isBulletLine(trimmed)) {
      const normalized = trimmed
        .replace(/^(-\s+|\d+\.\s+)/, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      if (normalized && seenBullets.has(normalized)) {
        continue;
      }
      seenBullets.add(normalized);
    }

    let finalLine = cleaned;
    if (
      !isBulletLine(trimmed) &&
      !trimmed.endsWith(':') &&
      BUILD_SECTION_HEADERS.has(trimmed.toUpperCase())
    ) {
      finalLine = `${trimmed.toUpperCase()}:`;
    }

    cleanedLines.push(finalLine);
  }

  // Apply generous adaptive headroom so full whole-website specs are never clipped;
  // use exact maxTokensOverride for /shorten or adaptive ceiling from PromptEngineService.
  const modeSpec = getModeSpec(options.mode);
  const hardCeiling =
    options.maxTokensOverride ?? Math.max(Math.round(modeSpec.maxTokens * 2.0), 1200);

  while (cleanedLines.length > 3) {
    const candidate = cleanedLines.join('\n').trim();
    if (options.countTokens(candidate) <= hardCeiling) {
      break;
    }

    const dropIndex = findBalancedDropIndex(cleanedLines);
    if (dropIndex < 0) {
      break;
    }
    cleanedLines.splice(dropIndex, 1);
  }

  cleanedLines = removeEmptySectionHeaders(cleanedLines);
  return cleanedLines.join('\n').trim();
}
