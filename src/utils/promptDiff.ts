import { estimatePromptTokens } from './promptQuality';

export interface PromptVersionSnapshot {
  id: string;
  label: string;
  source: 'initial' | 'regenerated' | 'shortened' | 'refined' | 'gap-fix' | 'edited' | 'restored';
  prompt: string;
  tokens: number;
  createdAt: string;
}

export interface WordDiffSpan {
  type: 'equal' | 'add' | 'remove';
  text: string;
}

export interface DiffRow {
  type: 'equal' | 'add' | 'remove' | 'modify';
  leftLineNumber: number | null;
  rightLineNumber: number | null;
  leftText: string;
  rightText: string;
  leftSpans?: WordDiffSpan[];
  rightSpans?: WordDiffSpan[];
}

export interface PromptDiffResult {
  rows: DiffRow[];
  addedLines: number;
  removedLines: number;
  baseTokens: number;
  compareTokens: number;
  tokenDelta: number;
  tokenDeltaPercent: number;
}

const VERSION_STORAGE_KEY = 'pf-prompt-versions-v1';
const MAX_THREADS = 36;
const MAX_VERSIONS_PER_THREAD = 14;

type StoredVersionMap = Record<string, PromptVersionSnapshot[]>;

function readVersionMap(): StoredVersionMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VERSION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as StoredVersionMap;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function writeVersionMap(map: StoredVersionMap): void {
  if (typeof window === 'undefined') return;
  try {
    const keys = Object.keys(map);
    if (keys.length > MAX_THREADS) {
      for (const k of keys.slice(0, keys.length - MAX_THREADS)) {
        delete map[k];
      }
    }
    window.localStorage.setItem(VERSION_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPromptVersions(threadKey: string): PromptVersionSnapshot[] {
  if (!threadKey) return [];
  const map = readVersionMap();
  return Array.isArray(map[threadKey]) ? map[threadKey] : [];
}

export function savePromptVersions(
  threadKey: string,
  versions: PromptVersionSnapshot[]
): void {
  if (!threadKey) return;
  const map = readVersionMap();
  map[threadKey] = versions.slice(-MAX_VERSIONS_PER_THREAD);
  writeVersionMap(map);
}

export function appendVersionSnapshot(
  existing: PromptVersionSnapshot[],
  candidate: Omit<PromptVersionSnapshot, 'id' | 'tokens' | 'createdAt'> & {
    id?: string;
    tokens?: number;
    createdAt?: string;
  }
): PromptVersionSnapshot[] {
  const normalizedPrompt = candidate.prompt.trim();
  if (!normalizedPrompt) return existing;

  // Avoid duplicate consecutive snapshots with identical text
  const last = existing[existing.length - 1];
  if (last && last.prompt.trim() === normalizedPrompt) {
    return existing;
  }

  const next: PromptVersionSnapshot = {
    id: candidate.id ?? `ver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: candidate.label,
    source: candidate.source,
    prompt: candidate.prompt,
    tokens: candidate.tokens ?? estimatePromptTokens(candidate.prompt),
    createdAt: candidate.createdAt ?? new Date().toISOString(),
  };

  return [...existing, next].slice(-MAX_VERSIONS_PER_THREAD);
}

/**
 * Copies existing version snapshots from an origin prompt thread into a newly
 * generated prompt thread (for example, when Regenerate or Shorten creates a
 * new server history ID) so side-by-side diff & restore work seamlessly.
 */
export function carryOverPromptVersions(
  fromKey: string | null | undefined,
  toKey: string,
  fallbackSeed?: { prompt: string; label?: string; tokens?: number }
): void {
  if (!toKey || fromKey === toKey) return;
  const map = readVersionMap();
  const existingTarget = Array.isArray(map[toKey]) ? map[toKey] : [];
  if (existingTarget.length > 0) return;

  let sourceVersions = fromKey && Array.isArray(map[fromKey]) ? [...map[fromKey]] : [];
  if (sourceVersions.length === 0 && fallbackSeed?.prompt.trim()) {
    sourceVersions = appendVersionSnapshot([], {
      label: fallbackSeed.label ?? 'Initial',
      source: 'initial',
      prompt: fallbackSeed.prompt,
      tokens: fallbackSeed.tokens,
    });
  }

  if (sourceVersions.length > 0) {
    map[toKey] = sourceVersions.slice(-MAX_VERSIONS_PER_THREAD);
    writeVersionMap(map);
  }
}

function diffWordsInline(
  leftLine: string,
  rightLine: string
): { leftSpans: WordDiffSpan[]; rightSpans: WordDiffSpan[] } {
  const leftTokens = leftLine.split(/(\s+)/).filter((t) => t.length > 0);
  const rightTokens = rightLine.split(/(\s+)/).filter((t) => t.length > 0);

  // Guard very long lines so LCS stays instant
  if (leftTokens.length * rightTokens.length > 16000) {
    return {
      leftSpans: [{ type: 'remove', text: leftLine }],
      rightSpans: [{ type: 'add', text: rightLine }],
    };
  }

  const m = leftTokens.length;
  const n = rightTokens.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (leftTokens[i] === rightTokens[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const leftSpans: WordDiffSpan[] = [];
  const rightSpans: WordDiffSpan[] = [];

  const pushSpan = (arr: WordDiffSpan[], type: WordDiffSpan['type'], text: string) => {
    const prev = arr[arr.length - 1];
    if (prev && prev.type === type) {
      prev.text += text;
    } else {
      arr.push({ type, text });
    }
  };

  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (leftTokens[i] === rightTokens[j]) {
      pushSpan(leftSpans, 'equal', leftTokens[i]);
      pushSpan(rightSpans, 'equal', rightTokens[j]);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      pushSpan(leftSpans, 'remove', leftTokens[i]);
      i += 1;
    } else {
      pushSpan(rightSpans, 'add', rightTokens[j]);
      j += 1;
    }
  }
  while (i < m) {
    pushSpan(leftSpans, 'remove', leftTokens[i]);
    i += 1;
  }
  while (j < n) {
    pushSpan(rightSpans, 'add', rightTokens[j]);
    j += 1;
  }

  return { leftSpans, rightSpans };
}

export function computePromptDiff(
  baseText: string,
  compareText: string,
  baseTokensOverride?: number,
  compareTokensOverride?: number
): PromptDiffResult {
  const aLines = baseText.replace(/\r\n/g, '\n').split('\n');
  const bLines = compareText.replace(/\r\n/g, '\n').split('\n');

  const m = aLines.length;
  const n = bLines.length;

  // Compute LCS table over lines
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (aLines[i] === bLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  type RawOp = { type: 'equal' | 'remove' | 'add'; line: string; lineNo: number };
  const ops: RawOp[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (aLines[i] === bLines[j]) {
      ops.push({ type: 'equal', line: aLines[i], lineNo: i + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'remove', line: aLines[i], lineNo: i + 1 });
      i += 1;
    } else {
      ops.push({ type: 'add', line: bLines[j], lineNo: j + 1 });
      j += 1;
    }
  }
  while (i < m) {
    ops.push({ type: 'remove', line: aLines[i], lineNo: i + 1 });
    i += 1;
  }
  while (j < n) {
    ops.push({ type: 'add', line: bLines[j], lineNo: j + 1 });
    j += 1;
  }

  // Pair contiguous remove/add blocks into side-by-side rows with inline word diffs
  const rows: DiffRow[] = [];
  let leftCursor = 1;
  let rightCursor = 1;
  let addedLines = 0;
  let removedLines = 0;

  let idx = 0;
  while (idx < ops.length) {
    if (ops[idx].type === 'equal') {
      rows.push({
        type: 'equal',
        leftLineNumber: leftCursor,
        rightLineNumber: rightCursor,
        leftText: ops[idx].line,
        rightText: ops[idx].line,
      });
      leftCursor += 1;
      rightCursor += 1;
      idx += 1;
      continue;
    }

    const removedBlock: string[] = [];
    const addedBlock: string[] = [];
    while (idx < ops.length && ops[idx].type !== 'equal') {
      if (ops[idx].type === 'remove') {
        removedBlock.push(ops[idx].line);
      } else {
        addedBlock.push(ops[idx].line);
      }
      idx += 1;
    }

    const maxLen = Math.max(removedBlock.length, addedBlock.length);
    for (let k = 0; k < maxLen; k += 1) {
      const hasLeft = k < removedBlock.length;
      const hasRight = k < addedBlock.length;

      if (hasLeft && hasRight) {
        const { leftSpans, rightSpans } = diffWordsInline(removedBlock[k], addedBlock[k]);
        rows.push({
          type: 'modify',
          leftLineNumber: leftCursor,
          rightLineNumber: rightCursor,
          leftText: removedBlock[k],
          rightText: addedBlock[k],
          leftSpans,
          rightSpans,
        });
        leftCursor += 1;
        rightCursor += 1;
        removedLines += 1;
        addedLines += 1;
      } else if (hasLeft) {
        rows.push({
          type: 'remove',
          leftLineNumber: leftCursor,
          rightLineNumber: null,
          leftText: removedBlock[k],
          rightText: '',
        });
        leftCursor += 1;
        removedLines += 1;
      } else if (hasRight) {
        rows.push({
          type: 'add',
          leftLineNumber: null,
          rightLineNumber: rightCursor,
          leftText: '',
          rightText: addedBlock[k],
        });
        rightCursor += 1;
        addedLines += 1;
      }
    }
  }

  const baseTokens = baseTokensOverride ?? estimatePromptTokens(baseText);
  const compareTokens = compareTokensOverride ?? estimatePromptTokens(compareText);
  const tokenDelta = compareTokens - baseTokens;
  const tokenDeltaPercent =
    baseTokens > 0 ? Math.round((tokenDelta / baseTokens) * 100) : 0;

  return {
    rows,
    addedLines,
    removedLines,
    baseTokens,
    compareTokens,
    tokenDelta,
    tokenDeltaPercent,
  };
}
