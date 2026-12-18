export type ShortcutActionId =
  | 'optimizePrompt'
  | 'insertNewline'
  | 'quickSearch'
  | 'toggleSidebar'
  | 'closeDialog';

export interface ShortcutBinding {
  key: string;
  mod: boolean;
  shift: boolean;
  alt: boolean;
}

export type ShortcutMap = Record<ShortcutActionId, ShortcutBinding>;

export interface ShortcutDefinition {
  id: ShortcutActionId;
  label: string;
}

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  { id: 'optimizePrompt', label: 'Generate prompt' },
  { id: 'insertNewline', label: 'Insert newline' },
  { id: 'quickSearch', label: 'Quick search templates & My Prompts' },
  { id: 'toggleSidebar', label: 'Toggle sidebar' },
  { id: 'closeDialog', label: 'Close dialog or dropdown' },
];

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  optimizePrompt: { key: 'Enter', mod: false, shift: false, alt: false },
  insertNewline: { key: 'Enter', mod: false, shift: true, alt: false },
  quickSearch: { key: 'k', mod: true, shift: false, alt: false },
  toggleSidebar: { key: 'b', mod: true, shift: false, alt: false },
  closeDialog: { key: 'Escape', mod: false, shift: false, alt: false },
};

const STORAGE_KEY = 'pf-shortcuts-v1';

const MODIFIER_ONLY_KEYS = new Set([
  'Control',
  'Shift',
  'Alt',
  'Meta',
  'OS',
  'AltGraph',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Dead',
  'Process',
  'Unidentified',
]);

function normalizeKey(rawKey: string): string {
  if (rawKey === ' ') return 'Space';
  if (rawKey.length === 1) return rawKey.toLowerCase();
  if (rawKey === 'Esc') return 'Escape';
  return rawKey;
}

function isValidBinding(val: unknown): val is ShortcutBinding {
  if (!val || typeof val !== 'object') return false;
  const candidate = val as Record<string, unknown>;
  return (
    typeof candidate.key === 'string' &&
    candidate.key.length > 0 &&
    typeof candidate.mod === 'boolean' &&
    typeof candidate.shift === 'boolean' &&
    typeof candidate.alt === 'boolean'
  );
}

export function loadShortcuts(): ShortcutMap {
  if (typeof window === 'undefined') return { ...DEFAULT_SHORTCUTS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SHORTCUTS };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const merged: ShortcutMap = { ...DEFAULT_SHORTCUTS };
    for (const def of SHORTCUT_DEFINITIONS) {
      const stored = parsed[def.id];
      if (isValidBinding(stored)) {
        merged[def.id] = {
          key: normalizeKey(stored.key),
          mod: stored.mod,
          shift: stored.shift,
          alt: stored.alt,
        };
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_SHORTCUTS };
  }
}

export function saveShortcuts(map: ShortcutMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage failures in private browsing modes
  }
}

export function areShortcutsEqual(a: ShortcutBinding, b: ShortcutBinding): boolean {
  return (
    normalizeKey(a.key) === normalizeKey(b.key) &&
    a.mod === b.mod &&
    a.shift === b.shift &&
    a.alt === b.alt
  );
}

export function hasCustomShortcuts(map: ShortcutMap): boolean {
  return SHORTCUT_DEFINITIONS.some(
    (def) => !areShortcutsEqual(map[def.id], DEFAULT_SHORTCUTS[def.id])
  );
}

export function matchesShortcut(
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>,
  binding: ShortcutBinding
): boolean {
  const pressedKey = normalizeKey(e.key);
  const targetKey = normalizeKey(binding.key);
  const pressedMod = Boolean(e.metaKey || e.ctrlKey);
  return (
    pressedKey === targetKey &&
    pressedMod === binding.mod &&
    Boolean(e.shiftKey) === binding.shift &&
    Boolean(e.altKey) === binding.alt
  );
}

export function eventToShortcutBinding(e: KeyboardEvent): ShortcutBinding | null {
  if (MODIFIER_ONLY_KEYS.has(e.key)) return null;

  // Prefer physical letter/digit code when Option/Alt transforms e.key on macOS
  let resolvedKey = e.key;
  if (e.altKey && e.code) {
    if (e.code.startsWith('Key') && e.code.length === 4) {
      resolvedKey = e.code.slice(3).toLowerCase();
    } else if (e.code.startsWith('Digit') && e.code.length === 6) {
      resolvedKey = e.code.slice(5);
    }
  }

  return {
    key: normalizeKey(resolvedKey),
    mod: Boolean(e.metaKey || e.ctrlKey),
    shift: Boolean(e.shiftKey),
    alt: Boolean(e.altKey),
  };
}

function formatKeyLabel(key: string): string {
  const normalized = normalizeKey(key);
  switch (normalized) {
    case 'Escape':
      return 'Esc';
    case 'Enter':
      return 'Enter';
    case 'Space':
      return 'Space';
    case 'Backspace':
      return '⌫';
    case 'Delete':
      return 'Del';
    case 'Tab':
      return 'Tab';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    default:
      return normalized.length === 1 ? normalized.toUpperCase() : normalized;
  }
}

export function formatShortcutKeys(binding: ShortcutBinding): string[] {
  const keys: string[] = [];
  if (binding.mod) keys.push('⌘');
  if (binding.alt) keys.push('Alt');
  if (binding.shift) keys.push('Shift');
  keys.push(formatKeyLabel(binding.key));
  return keys;
}

export function formatShortcutInline(binding: ShortcutBinding): string {
  return formatShortcutKeys(binding).join('+');
}

export function insertNewlineAtCursor(
  textarea: HTMLTextAreaElement,
  value: string,
  onChange: (next: string) => void
): void {
  const start = textarea.selectionStart ?? value.length;
  const end = textarea.selectionEnd ?? value.length;
  const next = `${value.slice(0, start)}\n${value.slice(end)}`;
  onChange(next);
  window.requestAnimationFrame(() => {
    textarea.selectionStart = start + 1;
    textarea.selectionEnd = start + 1;
  });
}
