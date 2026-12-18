import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Folder, FolderPlus, Hash, Pin, Plus, Tag, X } from 'lucide-react';
import type { UpdatePromptMetaRequest } from '../types/prompt';

export type CollectionFilterValue = '__all__' | '__pinned__' | string;

const CUSTOM_FOLDERS_KEY = 'pf-custom-collections-v1';
const QUICK_TAG_SUGGESTIONS = ['SaaS', 'Landing', 'UI', 'API', 'Mobile', 'Agent'] as const;

export function loadSavedCollections(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim().slice(0, 40));
  } catch {
    return [];
  }
}

export function saveCustomCollection(name: string): string[] {
  const trimmed = name.trim().slice(0, 40);
  const existing = loadSavedCollections();
  if (!trimmed) return existing;
  if (existing.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
    return existing;
  }
  const next = [...existing, trimmed];
  try {
    window.localStorage.setItem(CUSTOM_FOLDERS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

interface CollectionFilterBarProps {
  totalCount: number;
  pinnedCount: number;
  folders: Array<{ name: string; count: number }>;
  allTags: Array<{ name: string; count: number }>;
  activeCollection: CollectionFilterValue;
  onSelectCollection: (value: CollectionFilterValue) => void;
  activeTag: string | null;
  onSelectTag: (tag: string | null) => void;
  onCreateCollection: (name: string) => void;
}

export const CollectionFilterBar: React.FC<CollectionFilterBarProps> = ({
  totalCount,
  pinnedCount,
  folders,
  allTags,
  activeCollection,
  onSelectCollection,
  activeTag,
  onSelectTag,
  onCreateCollection,
}) => {
  const [creating, setCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (creating) {
      inputRef.current?.focus();
    }
  }, [creating]);

  const handleSubmitFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim().slice(0, 40);
    if (!trimmed) {
      setCreating(false);
      return;
    }
    onCreateCollection(trimmed);
    onSelectCollection(trimmed);
    setNewFolderName('');
    setCreating(false);
  };

  return (
    <div className="mb-6 space-y-2.5">
      {/* Primary Collection Tabs */}
      <div
        role="tablist"
        aria-label="Filter by collection"
        className="flex flex-wrap items-center gap-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeCollection === '__all__'}
          onClick={() => onSelectCollection('__all__')}
          className={`inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] whitespace-nowrap transition-colors ${
            activeCollection === '__all__'
              ? 'bg-slate-900 font-medium text-white dark:bg-white/[0.16] dark:text-white'
              : 'border border-slate-900/[0.08] bg-white/80 text-slate-600 hover:bg-white hover:text-slate-950 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white/92'
          }`}
        >
          <span>All</span>
          <span
            className={`font-mono text-[11px] tabular-nums ${
              activeCollection === '__all__'
                ? 'text-white/75'
                : 'text-slate-400 dark:text-white/35'
            }`}
          >
            {totalCount}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeCollection === '__pinned__'}
          onClick={() => onSelectCollection('__pinned__')}
          className={`inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] whitespace-nowrap transition-colors ${
            activeCollection === '__pinned__'
              ? 'bg-slate-900 font-medium text-white dark:bg-white/[0.16] dark:text-white'
              : 'border border-slate-900/[0.08] bg-white/80 text-slate-600 hover:bg-white hover:text-slate-950 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white/92'
          }`}
        >
          <Pin className="h-3 w-3 shrink-0" />
          <span>Pinned</span>
          <span
            className={`font-mono text-[11px] tabular-nums ${
              activeCollection === '__pinned__'
                ? 'text-white/75'
                : 'text-slate-400 dark:text-white/35'
            }`}
          >
            {pinnedCount}
          </span>
        </button>

        {folders.map((folder) => {
          const active = activeCollection === folder.name;
          return (
            <button
              key={folder.name}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectCollection(folder.name)}
              className={`inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] whitespace-nowrap transition-colors ${
                active
                  ? 'bg-slate-900 font-medium text-white dark:bg-white/[0.16] dark:text-white'
                  : 'border border-slate-900/[0.08] bg-white/80 text-slate-600 hover:bg-white hover:text-slate-950 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white/92'
              }`}
            >
              <Folder className="h-3 w-3 shrink-0" />
              <span className="max-w-[140px] truncate">{folder.name}</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  active ? 'text-white/75' : 'text-slate-400 dark:text-white/35'
                }`}
              >
                {folder.count}
              </span>
            </button>
          );
        })}

        {creating ? (
          <form onSubmit={handleSubmitFolder} className="inline-flex items-center gap-1">
            <input
              ref={inputRef}
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setCreating(false);
                  setNewFolderName('');
                }
              }}
              placeholder="Collection name…"
              maxLength={40}
              aria-label="New collection name"
              className="h-8.5 w-[150px] rounded-full border border-[#7c5cff]/45 bg-white px-3 text-[12.5px] text-slate-900 placeholder:text-slate-400 outline-none dark:bg-[#1a1a20] dark:text-white/92 dark:placeholder:text-white/35"
            />
            <button
              type="submit"
              aria-label="Create collection"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setCreating(false);
                setNewFolderName('');
              }}
              aria-label="Cancel new collection"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-900/10 bg-white/80 text-slate-500 hover:text-slate-900 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/50 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="inline-flex h-8.5 shrink-0 items-center gap-1 rounded-full border border-dashed border-slate-900/18 bg-transparent px-3 text-[12px] font-medium text-slate-600 whitespace-nowrap transition-colors hover:border-slate-900/35 hover:bg-white/70 hover:text-slate-950 dark:border-white/18 dark:text-white/55 dark:hover:border-white/32 dark:hover:bg-white/[0.05] dark:hover:text-white"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>New collection</span>
          </button>
        )}
      </div>

      {/* Tag Filter Strip (only shown when tags exist) */}
      {allTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 inline-flex items-center gap-1 text-[11.5px] text-slate-400 dark:text-white/35">
            <Hash className="h-3 w-3" />
            <span>Tags:</span>
          </span>
          {allTags.map((tag) => {
            const active = activeTag?.toLowerCase() === tag.name.toLowerCase();
            return (
              <button
                key={tag.name}
                type="button"
                onClick={() => onSelectTag(active ? null : tag.name)}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11.5px] whitespace-nowrap transition-colors ${
                  active
                    ? 'border-[#7c5cff]/45 bg-[#7c5cff]/12 font-medium text-[#5b38e6] dark:bg-[#7c5cff]/20 dark:text-[#c4b5fd]'
                    : 'border-slate-900/[0.07] bg-white/70 text-slate-600 hover:border-slate-900/18 hover:text-slate-900 dark:border-white/[0.07] dark:bg-white/[0.025] dark:text-white/55 dark:hover:border-white/18 dark:hover:text-white/90'
                }`}
              >
                <span>#{tag.name}</span>
                <span className="font-mono text-[10.5px] tabular-nums opacity-65">
                  {tag.count}
                </span>
              </button>
            );
          })}
          {activeTag && (
            <button
              type="button"
              onClick={() => onSelectTag(null)}
              className="ml-1 text-[11.5px] text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline dark:text-white/45 dark:hover:text-white"
            >
              Clear tag
            </button>
          )}
        </div>
      )}
    </div>
  );
};

interface PromptOrganizePopoverProps {
  pinned?: boolean;
  folder?: string;
  tags?: string[];
  availableFolders: string[];
  onUpdateMeta: (patch: UpdatePromptMetaRequest) => void;
  onRegisterFolder?: (name: string) => void;
  variant?: 'card' | 'floating' | 'icon';
}

const POPOVER_WIDTH = 276;
const POPOVER_ESTIMATED_HEIGHT = 310;

export const PromptOrganizePopover: React.FC<PromptOrganizePopoverProps> = ({
  pinned = false,
  folder,
  tags = [],
  availableFolders,
  onUpdateMeta,
  onRegisterFolder,
  variant = 'card',
}) => {
  const [open, setOpen] = useState(false);
  const [folderDraft, setFolderDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [coords, setCoords] = useState<{ top: number; left: number; placedUp: boolean } | null>(
    null
  );

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const pad = 12;

    const spaceBelow = window.innerHeight - rect.bottom - pad;
    const spaceAbove = rect.top - pad;
    const placedUp = spaceBelow < POPOVER_ESTIMATED_HEIGHT && spaceAbove > spaceBelow;
    const menuHeight = menuRef.current?.offsetHeight ?? POPOVER_ESTIMATED_HEIGHT;

    const rawTop = placedUp ? rect.top - menuHeight - 8 : rect.bottom + 8;
    const top = Math.max(pad, Math.min(window.innerHeight - menuHeight - pad, rawTop));

    const rawLeft = rect.right - POPOVER_WIDTH;
    const left = Math.max(pad, Math.min(window.innerWidth - POPOVER_WIDTH - pad, rawLeft));

    setCoords({ top, left, placedUp });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const node = e.target as Node;
      if (triggerRef.current?.contains(node) || menuRef.current?.contains(node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleAssignFolder = (name: string | null) => {
    const clean = name ? name.trim().slice(0, 40) : null;
    if (clean) {
      onRegisterFolder?.(clean);
    }
    onUpdateMeta({ folder: clean });
  };

  const handleCreateAndAssignFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = folderDraft.trim().slice(0, 40);
    if (!trimmed) return;
    handleAssignFolder(trimmed);
    setFolderDraft('');
  };

  const handleAddTag = (rawTag: string) => {
    const clean = rawTag.replace(/^#/, '').trim().slice(0, 28);
    if (!clean) return;
    if (tags.some((t) => t.toLowerCase() === clean.toLowerCase())) return;
    if (tags.length >= 10) return;
    onUpdateMeta({ tags: [...tags, clean] });
  };

  const handleRemoveTag = (targetTag: string) => {
    onUpdateMeta({ tags: tags.filter((t) => t !== targetTag) });
  };

  const hasOrg = Boolean(folder || tags.length > 0);

  const triggerClass =
    variant === 'floating'
      ? `pointer-events-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-2xl border px-3 text-[12.5px] font-medium whitespace-nowrap shadow-[0_4px_16px_rgba(15,23,42,0.07)] backdrop-blur-md transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]/70 active:scale-[0.97] dark:shadow-[0_6px_20px_rgba(0,0,0,0.4)] ${
          open || hasOrg
            ? 'border-[#7c5cff]/35 bg-white/[0.94] text-[#5b38e6] dark:border-[#7c5cff]/40 dark:bg-[#1a1826]/[0.92] dark:text-[#c4b5fd]'
            : 'border-slate-900/12 bg-white/[0.9] text-slate-700 hover:bg-white hover:text-slate-950 dark:border-white/12 dark:bg-[#16161a]/[0.88] dark:text-white/75 dark:hover:bg-[#1f1f25] dark:hover:text-white'
        }`
      : variant === 'icon'
        ? `flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
            open || hasOrg
              ? 'border-[#7c5cff]/35 bg-[#7c5cff]/10 text-[#5b38e6] dark:border-[#7c5cff]/40 dark:bg-[#7c5cff]/16 dark:text-[#c4b5fd]'
              : 'border-slate-900/10 bg-slate-900/[0.03] text-slate-600 hover:bg-slate-900/[0.08] hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/65 dark:hover:bg-white/[0.09] dark:hover:text-white'
          }`
        : `flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
            open || hasOrg
              ? 'bg-[#7c5cff]/12 text-[#5b38e6] opacity-100 dark:bg-[#7c5cff]/18 dark:text-[#c4b5fd]'
              : 'text-slate-400 opacity-0 hover:bg-slate-900/[0.07] hover:text-slate-900 focus-visible:opacity-100 group-hover:opacity-100 dark:text-white/35 dark:hover:bg-white/[0.08] dark:hover:text-white'
          }`;

  const popoverPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && coords && (
              <motion.div
                ref={menuRef}
                role="dialog"
                aria-label="Organize collection and tags"
                initial={
                  prefersReducedMotion
                    ? false
                    : { opacity: 0, y: coords.placedUp ? 6 : -6, scale: 0.97 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: coords.placedUp ? 4 : -4, scale: 0.97 }
                }
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  position: 'fixed',
                  top: coords.top,
                  left: coords.left,
                  width: POPOVER_WIDTH,
                }}
                onClick={(e) => e.stopPropagation()}
                className="z-[90] rounded-2xl border border-slate-900/12 bg-white/[0.98] p-3 text-left shadow-[0_14px_38px_rgba(15,23,42,0.16)] backdrop-blur-xl dark:border-white/12 dark:bg-[#18181d]/[0.98] dark:shadow-[0_18px_46px_rgba(0,0,0,0.68)]"
              >
                {/* Pin toggle row */}
                <div className="mb-2.5 flex items-center justify-between border-b border-slate-900/[0.07] pb-2.5 dark:border-white/[0.07]">
                  <span className="text-[12px] font-medium text-slate-800 dark:text-white/85">
                    Pin to top
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={pinned}
                    onClick={() => onUpdateMeta({ pinned: !pinned })}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11.5px] font-medium transition-colors ${
                      pinned
                        ? 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-300'
                        : 'border-slate-900/10 bg-slate-50 text-slate-600 hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/60 dark:hover:text-white'
                    }`}
                  >
                    <Pin className={`h-3 w-3 ${pinned ? 'fill-current' : ''}`} />
                    <span>{pinned ? 'Pinned' : 'Pin'}</span>
                  </button>
                </div>

                {/* Collection selector */}
                <div className="mb-3">
                  <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400 dark:text-white/35">
                    Collection
                  </div>

                  <div className="mb-2 flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => handleAssignFolder(null)}
                      className={`inline-flex h-7 items-center rounded-lg border px-2 text-[11.5px] transition-colors ${
                        !folder
                          ? 'border-slate-900 bg-slate-900 font-medium text-white dark:border-white/25 dark:bg-white/[0.18] dark:text-white'
                          : 'border-slate-900/10 bg-slate-50 text-slate-600 hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60 dark:hover:text-white'
                      }`}
                    >
                      Unfiled
                    </button>
                    {availableFolders.map((name) => {
                      const active = folder === name;
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => handleAssignFolder(active ? null : name)}
                          className={`inline-flex h-7 max-w-[140px] items-center gap-1 rounded-lg border px-2 text-[11.5px] transition-colors ${
                            active
                              ? 'border-[#7c5cff]/45 bg-[#7c5cff]/14 font-medium text-[#5b38e6] dark:bg-[#7c5cff]/22 dark:text-[#c4b5fd]'
                              : 'border-slate-900/10 bg-slate-50 text-slate-600 hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60 dark:hover:text-white'
                          }`}
                        >
                          <Folder className="h-3 w-3 shrink-0" />
                          <span className="truncate">{name}</span>
                        </button>
                      );
                    })}
                  </div>

                  <form onSubmit={handleCreateAndAssignFolder} className="flex gap-1.5">
                    <input
                      type="text"
                      value={folderDraft}
                      onChange={(e) => setFolderDraft(e.target.value)}
                      placeholder="New collection…"
                      maxLength={40}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-slate-900/12 bg-slate-50 px-2.5 text-[12px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#7c5cff] dark:border-white/12 dark:bg-white/[0.04] dark:text-white/90 dark:placeholder:text-white/35"
                    />
                    <button
                      type="submit"
                      disabled={!folderDraft.trim()}
                      className="inline-flex h-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 px-2.5 text-[11.5px] font-medium text-white disabled:opacity-40 dark:bg-white dark:text-slate-950"
                    >
                      Set
                    </button>
                  </form>
                </div>

                {/* Tags editor */}
                <div>
                  <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400 dark:text-white/35">
                    Tags ({tags.length}/10)
                  </div>

                  {tags.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1">
                      {tags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex h-6.5 items-center gap-1 rounded-md border border-[#7c5cff]/30 bg-[#7c5cff]/10 pl-2 pr-1 text-[11.5px] font-medium text-[#5b38e6] dark:bg-[#7c5cff]/18 dark:text-[#c4b5fd]"
                        >
                          <span>#{tag}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveTag(tag)}
                            aria-label={`Remove tag ${tag}`}
                            className="flex h-4 w-4 items-center justify-center rounded hover:bg-[#7c5cff]/20"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAddTag(tagDraft);
                      setTagDraft('');
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      placeholder="Add tag…"
                      maxLength={28}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-slate-900/12 bg-slate-50 px-2.5 text-[12px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#7c5cff] dark:border-white/12 dark:bg-white/[0.04] dark:text-white/90 dark:placeholder:text-white/35"
                    />
                    <button
                      type="submit"
                      disabled={!tagDraft.trim() || tags.length >= 10}
                      aria-label="Add tag"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white disabled:opacity-40 dark:bg-white dark:text-slate-950"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </form>

                  {/* Quick tag suggestions */}
                  <div className="mt-2 flex flex-wrap gap-1">
                    {QUICK_TAG_SUGGESTIONS.filter(
                      (s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase())
                    )
                      .slice(0, 5)
                      .map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => handleAddTag(suggestion)}
                          className="rounded-md border border-slate-900/[0.08] bg-transparent px-1.5 py-0.5 text-[11px] text-slate-500 transition-colors hover:border-slate-900/20 hover:text-slate-900 dark:border-white/[0.08] dark:text-white/45 dark:hover:border-white/20 dark:hover:text-white"
                        >
                          +{suggestion}
                        </button>
                      ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Organize collection and tags"
        title="Collection & tags"
        className={triggerClass}
      >
        <Tag className="h-3.5 w-3.5 shrink-0" />
        {variant === 'floating' && (
          <span className="hidden sm:inline">
            {folder ? folder : tags.length > 0 ? `${tags.length} tags` : 'Organize'}
          </span>
        )}
      </button>
      {popoverPortal}
    </>
  );
};
