export interface VariablePreset {
  name: string;
  placeholder: string;
  clauseLabel: string;
  insertTemplate: string;
}

export const SUGGESTED_VARIABLES: VariablePreset[] = [
  {
    name: 'brand',
    placeholder: 'e.g. Acme Studio',
    clauseLabel: 'Brand / Product',
    insertTemplate: '- Brand & product name: {{brand}}',
  },
  {
    name: 'stack',
    placeholder: 'e.g. React + TypeScript + Tailwind',
    clauseLabel: 'Tech Stack',
    insertTemplate: '- Tech stack: {{stack}}',
  },
  {
    name: 'audience',
    placeholder: 'e.g. SaaS founders & product teams',
    clauseLabel: 'Target Audience',
    insertTemplate: '- Primary audience: {{audience}}',
  },
  {
    name: 'theme',
    placeholder: 'e.g. Dark obsidian with indigo accents',
    clauseLabel: 'Visual Theme',
    insertTemplate: '- Visual palette & theme: {{theme}}',
  },
  {
    name: 'database',
    placeholder: 'e.g. PostgreSQL + Prisma',
    clauseLabel: 'Data Layer',
    insertTemplate: '- Persistence & database: {{database}}',
  },
  {
    name: 'api_base',
    placeholder: 'e.g. https://api.example.com/v1',
    clauseLabel: 'API Base URL',
    insertTemplate: '- API base endpoint: {{api_base}}',
  },
];

const VARIABLE_REGEX = /\{\{\s*([a-zA-Z][a-zA-Z0-9_-]{0,31})\s*\}\}/g;
const STORAGE_KEY = 'pf-dynamic-variable-values-v1';

export function sanitizeVariableName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .slice(0, 28)
    .replace(/[_-]+$/, '');
}

export function extractPromptVariables(prompt: string): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  let match: RegExpExecArray | null;
  const rx = new RegExp(VARIABLE_REGEX.source, 'g');
  while ((match = rx.exec(prompt)) !== null) {
    const key = match[1];
    if (key && !seen.has(key)) {
      seen.add(key);
      ordered.push(key);
    }
  }
  return ordered;
}

export function resolvePromptVariables(
  prompt: string,
  values: Record<string, string>
): { resolved: string; filledCount: number; totalCount: number } {
  const detected = extractPromptVariables(prompt);
  if (detected.length === 0) {
    return { resolved: prompt, filledCount: 0, totalCount: 0 };
  }

  let filledCount = 0;
  for (const name of detected) {
    if (values[name]?.trim()) {
      filledCount += 1;
    }
  }

  const resolved = prompt.replace(VARIABLE_REGEX, (fullMatch, name: string) => {
    const val = values[name]?.trim();
    return val ? val : fullMatch;
  });

  return { resolved, filledCount, totalCount: detected.length };
}

export function insertVariableIntoPrompt(prompt: string, rawName: string): string {
  const name = sanitizeVariableName(rawName);
  if (!name) return prompt;

  const existing = extractPromptVariables(prompt);
  if (existing.includes(name)) return prompt;

  const preset = SUGGESTED_VARIABLES.find((v) => v.name === name);
  const lineToInsert = preset ? preset.insertTemplate : `- ${name.replace(/[_-]+/g, ' ')}: {{${name}}}`;

  const trimmed = prompt.trimEnd();
  if (/^VARIABLES:/m.test(trimmed)) {
    return `${trimmed}\n${lineToInsert}`;
  }

  return `${trimmed}\n\nVARIABLES:\n${lineToInsert}`;
}

export interface VariableSegment {
  type: 'text' | 'variable';
  text: string;
  varName?: string;
  filledValue?: string;
}

export function splitLineWithVariables(
  line: string,
  values: Record<string, string>
): VariableSegment[] {
  const segments: VariableSegment[] = [];
  const rx = new RegExp(VARIABLE_REGEX.source, 'g');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = rx.exec(line)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: line.slice(lastIndex, match.index) });
    }
    const varName = match[1];
    const filledValue = values[varName]?.trim() || undefined;
    segments.push({
      type: 'variable',
      text: match[0],
      varName,
      filledValue,
    });
    lastIndex = rx.lastIndex;
  }

  if (lastIndex < line.length) {
    segments.push({ type: 'text', text: line.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ type: 'text', text: line }];
}

export function loadStoredVariableValues(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'string') clean[k] = v.slice(0, 180);
      }
      return clean;
    }
  } catch {
    // Ignore storage errors
  }
  return {};
}

export function saveStoredVariableValues(values: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) {
      const trimmed = v.trim();
      if (trimmed) clean[k] = trimmed.slice(0, 180);
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage errors
  }
}

const SAVED_OVERRIDES_STORAGE_KEY = 'pf-saved-prompt-overrides-v1';

export function loadSavedPromptOverrides(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SAVED_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) clean[k] = v;
      }
      return clean;
    }
  } catch {
    // Ignore storage errors
  }
  return {};
}

export function saveSavedPromptOverride(itemId: string, prompt: string): Record<string, string> {
  const current = loadSavedPromptOverrides();
  const next = { ...current, [itemId]: prompt };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SAVED_OVERRIDES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function removeSavedPromptOverride(itemId: string): Record<string, string> {
  const current = loadSavedPromptOverrides();
  if (!(itemId in current)) return current;
  const next = { ...current };
  delete next[itemId];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SAVED_OVERRIDES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}
