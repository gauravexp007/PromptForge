import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Layers,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { MODE_LABELS, TARGET_LABELS } from '../data/uiConfig';
import type { GenerationKind, GenerationStatus } from '../hooks/useGeneratePrompt';
import { useOverscrollBounce } from '../hooks/useOverscrollBounce';
import type { ApiError } from '../lib/api';
import type {
  CanvasArchitectureDTO,
  GeneratePromptResponse,
  HistoryItemDTO,
  ModeKey,
  PromptTurnDTO,
  TargetKey,
  UpdatePromptMetaRequest,
} from '../types/prompt';
import { formatPromptHeading, getPromptLogo } from '../utils/promptHeading';
import {
  DEFAULT_SHORTCUTS,
  insertNewlineAtCursor,
  matchesShortcut,
  type ShortcutMap,
} from '../utils/shortcuts';
import { formatRelativeTime, formatSavedPercent, useNowTick } from '../utils/time';
import { BrandLogo } from './BrandLogo';
import {
  CanvasArchitectureModal,
  type CanvasArchitectureViewerData,
} from './CanvasArchitectureModal';
import { ExportMenuButton } from './ExportMenuButton';
import {
  CollectionFilterBar,
  loadSavedCollections,
  PromptOrganizePopover,
  saveCustomCollection,
  type CollectionFilterValue,
} from './OrganizationControls';
import type { PromptVersionSnapshot } from '../utils/promptDiff';
import { OutputCard, type PromptFeedbackEvent } from './OutputCard';

export interface ActiveDraftPrompt {
  idea: string;
  target: TargetKey;
  mode: ModeKey;
  canvasArchitecture?: CanvasArchitectureDTO;
}

export interface PendingFollowUp {
  promptId: string;
  instruction: string;
}

const AssistantAvatar: React.FC<{ thinking?: boolean }> = ({ thinking = false }) => (
  <span
    aria-hidden="true"
    className="mt-5 hidden shrink-0 items-center justify-center sm:flex"
  >
    <BrandLogo width={28} glow="subtle" thinking={thinking} />
  </span>
);

interface SentMessageBubbleProps {
  text: string;
  label: string;
  target?: TargetKey;
  mode?: ModeKey;
  timestamp?: string;
  showSpecMeta?: boolean;
  animateRise?: boolean;
  disableEdit?: boolean;
  onCopyMessage?: (text: string) => void;
  onEditMessage?: (updatedText: string) => void;
}

const SentMessageBubble: React.FC<SentMessageBubbleProps> = ({
  text,
  label,
  target,
  mode,
  timestamp,
  showSpecMeta = false,
  animateRise = false,
  disableEdit = false,
  onCopyMessage,
  onEditMessage,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const shouldRise = animateRise && !prefersReducedMotion;
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState(text);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraftText(text);
  }, [text]);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!editing) return;
    const el = editTextareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 64), 220)}px`;
  }, [editing]);

  useEffect(() => {
    if (!editing) return;
    const el = editTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 64), 220)}px`;
  }, [draftText, editing]);

  const handleCopyClick = () => {
    onCopyMessage?.(text);
    setCopied(true);
    setMenuOpen(false);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleStartEdit = () => {
    if (disableEdit || !onEditMessage) return;
    setDraftText(text);
    setMenuOpen(false);
    setEditing(true);
  };

  const handleSaveEdit = () => {
    const trimmed = draftText.trim();
    if (!trimmed) return;
    setEditing(false);
    if (trimmed !== text.trim()) {
      onEditMessage?.(trimmed);
    }
  };

  const handleEditKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setEditing(false);
      setDraftText(text);
      return;
    }
    if (e.key === 'Enter' && (!e.shiftKey || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSaveEdit();
    }
  };

  return (
    <motion.div
      initial={shouldRise ? { opacity: 0, y: 42, scale: 0.95 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={
        shouldRise
          ? { type: 'spring', stiffness: 320, damping: 28, mass: 0.85 }
          : { duration: 0 }
      }
      className="flex w-full justify-end will-change-transform"
    >
      <div
        className={`flex flex-col items-end ${
          editing
            ? 'w-full max-w-[92%] sm:max-w-[78%] lg:max-w-[68%]'
            : 'max-w-[86%] sm:max-w-[72%] lg:max-w-[62%]'
        }`}
      >
        <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[11.5px] text-slate-500 dark:text-white/40">
          <span className="font-medium text-slate-700 dark:text-white/65">You</span>
          <span aria-hidden="true">·</span>
          <span>{label}</span>
          {timestamp && (
            <>
              <span aria-hidden="true">·</span>
              <span>{timestamp}</span>
            </>
          )}
        </div>

        {editing ? (
          <div className="w-full rounded-[22px] rounded-tr-[6px] border border-[#7c5cff]/40 bg-white p-3.5 shadow-[0_10px_28px_rgba(15,23,42,0.12)] dark:border-[#7c5cff]/45 dark:bg-[#1a1f2e] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
            <textarea
              ref={editTextareaRef}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onKeyDown={handleEditKeyDown}
              rows={2}
              aria-label="Edit sent message"
              className="w-full resize-none bg-transparent text-[14.5px] leading-[1.55] text-slate-900 outline-none placeholder:text-slate-400 dark:text-white/95 dark:placeholder:text-white/40"
            />
            <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-slate-900/[0.07] pt-2.5 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setDraftText(text);
                }}
                className="inline-flex h-8 items-center rounded-xl border border-slate-900/12 bg-slate-900/[0.04] px-3 text-[12px] font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.09] hover:text-slate-950 dark:border-white/12 dark:bg-white/[0.05] dark:text-white/75 dark:hover:bg-white/[0.1] dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={!draftText.trim()}
                className="inline-flex h-8 items-center rounded-xl bg-slate-900 px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-45 dark:bg-white dark:text-[#0b0b0d] dark:hover:bg-white/90"
              >
                Save &amp; Send
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-[22px] rounded-tr-[6px] bg-slate-900 px-4.5 py-3 text-[14.5px] leading-[1.6] text-white shadow-[0_8px_24px_rgba(15,23,42,0.12)] dark:border dark:border-[#3b82f6]/25 dark:bg-[#1a2236] dark:text-white/95 dark:shadow-none">
              <p className="whitespace-pre-wrap break-words">{text}</p>
              {showSpecMeta && target && mode && (
                <div className="mt-2 flex items-center justify-end gap-1.5 text-[11px] text-white/55">
                  <span>{TARGET_LABELS[target]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{MODE_LABELS[mode]}</span>
                </div>
              )}
            </div>

            {/* 3-dot action menu tucked neatly below the user's sent message */}
            <div ref={menuRef} className="relative mt-1 flex items-center justify-end pr-0.5">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="Message options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                title="Message options"
                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                  menuOpen
                    ? 'bg-slate-900/[0.08] text-slate-900 dark:bg-white/[0.12] dark:text-white'
                    : 'text-slate-400 hover:bg-slate-900/[0.06] hover:text-slate-800 dark:text-white/40 dark:hover:bg-white/[0.08] dark:hover:text-white/90'
                }`}
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    role="menu"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: -4, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.96 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.14, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute right-0 top-full z-30 mt-1 w-36 overflow-hidden rounded-xl border border-slate-900/12 bg-white/[0.96] p-1 shadow-[0_10px_28px_rgba(15,23,42,0.14)] backdrop-blur-md dark:border-white/12 dark:bg-[#1b1b22]/[0.96] dark:shadow-[0_12px_32px_rgba(0,0,0,0.5)]"
                  >
                    {onEditMessage && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={disableEdit}
                        onClick={handleStartEdit}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-40 dark:text-white/80 dark:hover:bg-white/[0.08] dark:hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5 text-slate-500 dark:text-white/55" />
                        <span>Edit</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleCopyClick}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-950 dark:text-white/80 dark:hover:bg-white/[0.08] dark:hover:text-white"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-white/55" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </>
        )}
      </div>
    </motion.div>
  );
};

interface EarlierTurnThreadProps {
  turn: PromptTurnDTO;
  turnIndex: number;
  target: TargetKey;
  mode: ModeKey;
  nowMs: number;
  isSaved: boolean;
  disableEdit?: boolean;
  onCopy: (text: string, toastMessage?: string) => void;
  onNotify?: (message: string) => void;
  onCopyMessage?: (text: string) => void;
  onEditMessage?: (updatedText: string) => void;
  onShare?: (text: string) => void;
  onFeedback?: (event: PromptFeedbackEvent) => void;
  onRegenerate: () => void;
  onToggleSave: () => void;
}

const EarlierTurnThread: React.FC<EarlierTurnThreadProps> = ({
  turn,
  turnIndex,
  target,
  mode,
  nowMs,
  isSaved,
  disableEdit = false,
  onCopy,
  onNotify,
  onCopyMessage,
  onEditMessage,
  onShare,
  onFeedback,
  onRegenerate,
  onToggleSave,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);
  const [reaction, setReaction] = useState<'like' | 'dislike' | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem('pf-prompt-feedback-v1');
      if (!raw) return null;
      const map = JSON.parse(raw) as Record<string, unknown>;
      const val = map[turn.id];
      return val === 'like' || val === 'dislike' ? val : null;
    } catch {
      return null;
    }
  });

  const handleCopy = () => {
    onCopy(turn.prompt);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleShare = () => {
    if (onShare) {
      onShare(turn.prompt);
    } else {
      onCopy(turn.prompt);
    }
    setShared(true);
    window.setTimeout(() => setShared(false), 1600);
  };

  const handleReaction = (next: 'like' | 'dislike') => {
    const resolved = reaction === next ? null : next;
    setReaction(resolved);
    try {
      const raw = window.localStorage.getItem('pf-prompt-feedback-v1');
      const map: Record<string, 'like' | 'dislike'> = raw
        ? (JSON.parse(raw) as Record<string, 'like' | 'dislike'>)
        : {};
      if (resolved) map[turn.id] = resolved;
      else delete map[turn.id];
      window.localStorage.setItem('pf-prompt-feedback-v1', JSON.stringify(map));
    } catch {
      // Ignore storage errors
    }
    onFeedback?.({
      promptId: turn.id,
      reaction: resolved,
      target,
      mode,
      promptSnippet: turn.prompt.slice(0, 850),
      outputTokens: turn.tokens.output,
    });
  };

  return (
    <div className="space-y-4">
      {/* Sent message on RIGHT */}
      <SentMessageBubble
        text={turn.instruction}
        label={turnIndex === 0 ? 'Initial prompt' : `Add-on #${turnIndex}`}
        target={target}
        mode={mode}
        timestamp={formatRelativeTime(turn.createdAt, nowMs)}
        showSpecMeta={turnIndex === 0}
        disableEdit={disableEdit}
        onCopyMessage={onCopyMessage ?? onCopy}
        onEditMessage={onEditMessage}
      />

      {/* Received message on LEFT */}
      <div className="flex w-full justify-start">
        <div className="flex w-full max-w-[96%] items-start gap-3 sm:max-w-[88%] lg:max-w-[84%]">
          <AssistantAvatar />
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[11.5px] text-slate-500 dark:text-white/40">
              <span className="font-medium text-slate-700 dark:text-white/70">PromptForge</span>
              <span aria-hidden="true">·</span>
              <span>v{turnIndex + 1}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{turn.tokens.output}t</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                -{formatSavedPercent(turn.tokens.savedPercent)}%
              </span>
            </div>

            <div className="overflow-hidden rounded-[22px] rounded-tl-[6px] border border-slate-900/10 bg-white/[0.97] shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-[#161619]/[0.97] dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-900/[0.07] px-4.5 py-2.5 dark:border-white/[0.06]">
                <span className="text-[12px] text-slate-500 dark:text-white/45">
                  Earlier version · {formatRelativeTime(turn.createdAt, nowMs)}
                </span>

                <button
                  type="button"
                  onClick={() => setExpanded((e) => !e)}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-900/[0.09] bg-slate-900/[0.03] px-2.5 text-[11.5px] text-slate-600 transition-colors hover:bg-slate-900/[0.08] hover:text-slate-950 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white/90"
                >
                  <span>{expanded ? 'Collapse' : 'Expand'}</span>
                  {expanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              <pre
                className={`px-4.5 py-3.5 font-mono text-[12.5px] leading-relaxed text-slate-700 whitespace-pre-wrap break-words dark:text-white/65 ${
                  expanded ? '' : 'max-h-[130px] overflow-hidden'
                }`}
              >
                {turn.prompt}
              </pre>

              <div className="flex items-center justify-start gap-1 border-t border-slate-900/[0.06] px-3.5 py-2 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => handleReaction('like')}
                  aria-label="Like earlier prompt"
                  aria-pressed={reaction === 'like'}
                  title={reaction === 'like' ? 'Liked' : 'Like'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] ${
                    reaction === 'like'
                      ? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400'
                      : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white'
                  }`}
                >
                  <ThumbsUp className={`h-3.5 w-3.5 ${reaction === 'like' ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => handleReaction('dislike')}
                  aria-label="Dislike earlier prompt"
                  aria-pressed={reaction === 'dislike'}
                  title={reaction === 'dislike' ? 'Disliked' : 'Dislike'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] ${
                    reaction === 'dislike'
                      ? 'bg-rose-500/12 text-rose-600 dark:bg-rose-500/18 dark:text-rose-400'
                      : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white'
                  }`}
                >
                  <ThumbsDown
                    className={`h-3.5 w-3.5 ${reaction === 'dislike' ? 'fill-current' : ''}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label={`Copy prompt v${turnIndex + 1}`}
                  title={copied ? 'Copied' : 'Copy'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] ${
                    copied
                      ? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400'
                      : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white'
                  }`}
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={onRegenerate}
                  aria-label={`Regenerate prompt v${turnIndex + 1}`}
                  title="Regenerate"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-all duration-150 hover:bg-slate-900/[0.06] hover:text-slate-900 active:scale-[0.92] dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onToggleSave}
                  aria-label={isSaved ? 'Remove from saved' : 'Save prompt'}
                  aria-pressed={isSaved}
                  title={isSaved ? 'Saved' : 'Save'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] ${
                    isSaved
                      ? 'bg-[#7c5cff]/14 text-[#6d4aff] dark:bg-[#7c5cff]/20 dark:text-[#a78bfa]'
                      : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white'
                  }`}
                >
                  {isSaved ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setExpanded((e) => !e)}
                  aria-label={expanded ? 'Shrink response' : 'Expand response'}
                  aria-pressed={!expanded}
                  title={expanded ? 'Shrink response' : 'Expand response'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] ${
                    !expanded
                      ? 'bg-[#7c5cff]/14 text-[#6d4aff] dark:bg-[#7c5cff]/20 dark:text-[#a78bfa]'
                      : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white'
                  }`}
                >
                  {expanded ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label={`Share prompt v${turnIndex + 1}`}
                  title={shared ? 'Shared' : 'Share'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] ${
                    shared
                      ? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400'
                      : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white'
                  }`}
                >
                  {shared ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                </button>
                <ExportMenuButton
                  variant="icon-sm"
                  align="left"
                  direction="up"
                  payload={{
                    title: turn.instruction,
                    idea: turn.instruction,
                    prompt: turn.prompt,
                    target,
                    mode,
                    tokens: turn.tokens,
                  }}
                  onCopyFormatted={(text, toastMsg) => onCopy(text, toastMsg)}
                  onNotify={onNotify}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface MyPromptsViewProps {
  items: HistoryItemDTO[];
  selectedPromptId: string | null;
  isFocusedChat: boolean;
  onOpenChat: (id: string) => void;
  onBackToAllChats: () => void;
  activeDraft: ActiveDraftPrompt | null;
  pendingFollowUp: PendingFollowUp | null;
  isBackgroundGenerating?: boolean;
  backgroundDraft?: ActiveDraftPrompt | null;
  onOpenBackgroundChat?: () => void;
  generationStatus: GenerationStatus;
  generationKind: GenerationKind | null;
  streamedText: string;
  generatedResult: GeneratePromptResponse | null;
  generationError: ApiError | null;
  savedPromptIds: Set<string>;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  onRetryList: () => void;
  onLoadMore: () => void;
  onCopy: (text: string, toastMessage?: string) => void;
  onNotify?: (message: string) => void;
  onCopyMessage?: (text: string) => void;
  onShare?: (text: string) => void;
  onFeedback?: (event: PromptFeedbackEvent) => void;
  onUpdateItemMeta?: (id: string, patch: UpdatePromptMetaRequest) => void;
  onSendFollowUp: (params: {
    id: string;
    instruction: string;
    currentPrompt: string;
    idea: string;
    target: TargetKey;
    mode: ModeKey;
  }) => void;
  onRegeneratePrompt: (item: {
    id?: string;
    idea: string;
    target: TargetKey;
    mode: ModeKey;
  }) => void;
  onShortenPrompt: (item: {
    prompt: string;
    target: TargetKey;
    mode: ModeKey;
    idea: string;
  }) => void;
  onToggleSavePrompt: (item: {
    id: string;
    idea: string;
    prompt: string;
    target: TargetKey;
    mode: ModeKey;
  }) => void;
  onCancelGeneration: () => void;
  onRetryGeneration: () => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
  onCreateNew: () => void;
  onEditCanvasArchitecture?: (payload: {
    idea: string;
    target: TargetKey;
    mode: ModeKey;
    architecture: CanvasArchitectureDTO;
  }) => void;
  shortcuts?: ShortcutMap;
}

export const MyPromptsView: React.FC<MyPromptsViewProps> = ({
  items,
  selectedPromptId,
  isFocusedChat,
  onOpenChat,
  onBackToAllChats,
  activeDraft,
  pendingFollowUp,
  isBackgroundGenerating = false,
  backgroundDraft = null,
  onOpenBackgroundChat,
  generationStatus,
  generationKind,
  streamedText,
  generatedResult,
  generationError,
  savedPromptIds,
  loading,
  loadingMore,
  hasMore,
  error,
  onRetryList,
  onLoadMore,
  onCopy,
  onNotify,
  onCopyMessage,
  onShare,
  onFeedback,
  onUpdateItemMeta,
  onSendFollowUp,
  onRegeneratePrompt,
  onShortenPrompt,
  onToggleSavePrompt,
  onCancelGeneration,
  onRetryGeneration,
  onDeleteItem,
  onClearAll,
  onCreateNew,
  onEditCanvasArchitecture,
  shortcuts = DEFAULT_SHORTCUTS,
}) => {
  const [query, setQuery] = useState('');
  const [activeCollection, setActiveCollection] = useState<CollectionFilterValue>('__all__');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [customFolders, setCustomFolders] = useState<string[]>(() => loadSavedCollections());
  const [followUpText, setFollowUpText] = useState('');
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [launchingMessage, setLaunchingMessage] = useState<{ id: number; text: string } | null>(
    null
  );
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);
  const [architectureModalData, setArchitectureModalData] =
    useState<CanvasArchitectureViewerData | null>(null);
  const nowMs = useNowTick(30_000);
  const prefersReducedMotion = useReducedMotion();

  const followUpInputRef = useRef<HTMLTextAreaElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const activeTurnRef = useRef<HTMLDivElement>(null);
  const launchTimerRef = useRef<number | null>(null);

  const chatOverscroll = useOverscrollBounce({
    enabled: isFocusedChat && !prefersReducedMotion,
    externalScrollRef: chatScrollRef,
    maxPull: 56,
  });

  useEffect(() => {
    return () => {
      if (launchTimerRef.current) {
        window.clearTimeout(launchTimerRef.current);
      }
    };
  }, []);

  const isBusy = generationStatus === 'loading' || generationStatus === 'streaming';
  const isLiveSessionActive = (isBusy || generationStatus === 'error') && !isBackgroundGenerating;

  const selectedItem = useMemo(() => {
    if (!selectedPromptId) return null;
    return items.find((i) => i.id === selectedPromptId) ?? null;
  }, [items, selectedPromptId]);

  const isRefiningThisPrompt =
    isLiveSessionActive &&
    generationKind === 'refine' &&
    Boolean(pendingFollowUp) &&
    (!selectedItem || pendingFollowUp?.promptId === selectedItem.id);

  const isGeneratingInitialPrompt = isLiveSessionActive && !isRefiningThisPrompt;

  const handleRegisterFolder = useCallback((name: string) => {
    setCustomFolders(saveCustomCollection(name));
  }, []);

  const organizationSummary = useMemo(() => {
    const folderCounts = new Map<string, number>();
    for (const custom of customFolders) {
      folderCounts.set(custom, 0);
    }
    const tagCounts = new Map<string, number>();
    let pinnedCount = 0;

    for (const item of items) {
      if (item.pinned) pinnedCount += 1;
      if (item.folder) {
        folderCounts.set(item.folder, (folderCounts.get(item.folder) ?? 0) + 1);
      }
      if (item.tags) {
        for (const tag of item.tags) {
          tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
        }
      }
    }

    const folders = Array.from(folderCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const allTags = Array.from(tagCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    return {
      pinnedCount,
      folders,
      availableFolderNames: folders.map((f) => f.name),
      allTags,
    };
  }, [items, customFolders]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (activeCollection === '__pinned__' && !item.pinned) return false;
      if (
        activeCollection !== '__all__' &&
        activeCollection !== '__pinned__' &&
        item.folder !== activeCollection
      ) {
        return false;
      }
      if (activeTag) {
        const hasTag = (item.tags ?? []).some(
          (t) => t.toLowerCase() === activeTag.toLowerCase()
        );
        if (!hasTag) return false;
      }
      if (!q) return true;
      const heading = formatPromptHeading(item.idea).toLowerCase();
      return (
        heading.includes(q) ||
        item.idea.toLowerCase().includes(q) ||
        item.prompt.toLowerCase().includes(q) ||
        (item.folder?.toLowerCase().includes(q) ?? false) ||
        (item.tags?.some((t) => t.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [items, query, activeCollection, activeTag]);

  // Build chronological completed turns for the currently opened chat
  const completedTurns = useMemo<PromptTurnDTO[]>(() => {
    if (!selectedItem) return [];
    if (selectedItem.turns && selectedItem.turns.length > 0) {
      return selectedItem.turns;
    }
    return [
      {
        id: `${selectedItem.id}_t1`,
        instruction: selectedItem.idea,
        prompt: selectedItem.prompt,
        tokens: selectedItem.tokens,
        model: selectedItem.model,
        latencyMs: selectedItem.latencyMs,
        createdAt: selectedItem.createdAt,
      },
    ];
  }, [selectedItem]);

  const turnVersionSeeds = useMemo<PromptVersionSnapshot[]>(() => {
    return completedTurns.map((turn, idx) => ({
      id: turn.id,
      label: idx === 0 ? 'Initial' : `Add-on #${idx}`,
      source: idx === 0 ? 'initial' : 'refined',
      prompt: turn.prompt,
      tokens: turn.tokens.output,
      createdAt: turn.createdAt,
    }));
  }, [completedTurns]);

  const activeIdeaText = isGeneratingInitialPrompt
    ? activeDraft?.idea ?? selectedItem?.idea ?? ''
    : selectedItem?.idea ?? activeDraft?.idea ?? '';

  const activeHeading = useMemo(
    () => formatPromptHeading(activeIdeaText || 'Untitled Prompt'),
    [activeIdeaText]
  );

  const activeTarget: TargetKey = isGeneratingInitialPrompt
    ? activeDraft?.target ?? selectedItem?.target ?? 'web'
    : selectedItem?.target ?? activeDraft?.target ?? 'web';

  const activeMode: ModeKey = isGeneratingInitialPrompt
    ? activeDraft?.mode ?? selectedItem?.mode ?? 'balanced'
    : selectedItem?.mode ?? activeDraft?.mode ?? 'balanced';

  const activeCardStatus: GenerationStatus = isLiveSessionActive
    ? generationStatus
    : selectedItem || generatedResult
      ? 'success'
      : generationStatus;

  const activeCardResult: GeneratePromptResponse | null = isLiveSessionActive
    ? generatedResult
    : selectedItem
      ? {
          id: selectedItem.id,
          prompt: selectedItem.prompt,
          tokens: selectedItem.tokens,
          meta: {
            target: selectedItem.target,
            mode: selectedItem.mode,
            model: selectedItem.model,
            latencyMs: selectedItem.latencyMs,
          },
        }
      : generatedResult;

  const activeCardText = isLiveSessionActive
    ? streamedText
    : selectedItem?.prompt ?? generatedResult?.prompt ?? streamedText;

  const activeCanvasArchitecture: CanvasArchitectureDTO | null =
    selectedItem?.canvasArchitecture ??
    generatedResult?.canvasArchitecture ??
    activeDraft?.canvasArchitecture ??
    null;

  const isActiveSaved = activeCardResult ? savedPromptIds.has(activeCardResult.id) : false;

  const activePromptForFollowUp = useMemo(() => {
    if (selectedItem) {
      return {
        id: selectedItem.id,
        idea: selectedItem.idea,
        prompt: selectedItem.prompt,
        target: selectedItem.target,
        mode: selectedItem.mode,
      };
    }
    if (generatedResult && !isGeneratingInitialPrompt) {
      return {
        id: generatedResult.id,
        idea: activeDraft?.idea ?? 'Prompt chat',
        prompt: generatedResult.prompt,
        target: generatedResult.meta.target,
        mode: generatedResult.meta.mode,
      };
    }
    return null;
  }, [selectedItem, generatedResult, isGeneratingInitialPrompt, activeDraft]);

  const showBottomComposer =
    isFocusedChat && Boolean(activePromptForFollowUp) && !isGeneratingInitialPrompt;

  // Auto-resize compact follow-up textarea
  useEffect(() => {
    const el = followUpInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [followUpText]);

  const handleChatScroll = useCallback(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 140;
    setShowScrollBottomBtn(!nearBottom && el.scrollTop > 80 && el.scrollHeight > el.clientHeight + 200);
  }, []);

  const scrollChatToBottom = useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      const el = chatScrollRef.current;
      if (!el) return;
      setShowScrollBottomBtn(false);
      el.scrollTo({
        top: el.scrollHeight,
        behavior: prefersReducedMotion ? 'auto' : behavior,
      });
    },
    [prefersReducedMotion]
  );

  // Keep focus anchored at the start (top) when generating the initial prompt
  useEffect(() => {
    if (!isFocusedChat || !isGeneratingInitialPrompt) return;
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = 0;
    }
    setShowScrollBottomBtn(false);
  }, [isFocusedChat, isGeneratingInitialPrompt]);

  // When sending a follow-up add-on, frame the start of the new turn at the top and hold focus there
  useEffect(() => {
    if (isFocusedChat && isRefiningThisPrompt) {
      const raf = window.requestAnimationFrame(() => {
        activeTurnRef.current?.scrollIntoView({
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
          block: 'start',
        });
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [isFocusedChat, isRefiningThisPrompt, pendingFollowUp?.instruction, prefersReducedMotion]);

  // Reset scroll position to the start when opening or switching chats
  useEffect(() => {
    if (!isFocusedChat) return;
    setShowScrollBottomBtn(false);
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = 0;
    }
  }, [isFocusedChat, selectedPromptId]);

  const handleFollowUpSubmit = () => {
    if (!activePromptForFollowUp || isBusy) return;
    const trimmed = followUpText.trim();
    if (!trimmed) {
      followUpInputRef.current?.focus();
      return;
    }
    if (trimmed.length > 2000) {
      setFollowUpError('Follow-up message must be 2,000 characters or fewer.');
      return;
    }

    setFollowUpError(null);
    if (!prefersReducedMotion) {
      if (launchTimerRef.current) {
        window.clearTimeout(launchTimerRef.current);
      }
      const launchId = Date.now();
      setLaunchingMessage({ id: launchId, text: trimmed });
      launchTimerRef.current = window.setTimeout(() => {
        setLaunchingMessage((curr) => (curr?.id === launchId ? null : curr));
      }, 460);
    }
    setFollowUpText('');
    onSendFollowUp({
      id: activePromptForFollowUp.id,
      instruction: trimmed,
      currentPrompt: activePromptForFollowUp.prompt,
      idea: activePromptForFollowUp.idea,
      target: activePromptForFollowUp.target,
      mode: activePromptForFollowUp.mode,
    });
  };

  const handleFollowUpKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (matchesShortcut(e, shortcuts.optimizePrompt)) {
      e.preventDefault();
      handleFollowUpSubmit();
      return;
    }
    if (matchesShortcut(e, shortcuts.insertNewline)) {
      const isNativeEnterNewline =
        e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey;
      if (!isNativeEnterNewline) {
        e.preventDefault();
        insertNewlineAtCursor(e.currentTarget, followUpText, setFollowUpText);
      }
    }
  };

  const earlierTurns = useMemo(() => {
    if (isGeneratingInitialPrompt) return [];
    if (isRefiningThisPrompt) return completedTurns;
    return completedTurns.length > 1 ? completedTurns.slice(0, -1) : [];
  }, [isGeneratingInitialPrompt, isRefiningThisPrompt, completedTurns]);

  const latestCompletedTurn =
    completedTurns.length > 0 ? completedTurns[completedTurns.length - 1] : null;
  const activeTurnIndex = isRefiningThisPrompt
    ? completedTurns.length
    : Math.max(0, completedTurns.length - 1);

  const activeLogo = useMemo(
    () => getPromptLogo(activeIdeaText, activeTarget),
    [activeIdeaText, activeTarget]
  );
  const ActiveLogoIcon = activeLogo.icon;

  const flowEase = [0.4, 0, 0.2, 1] as const;

  const activeSentText =
    isRefiningThisPrompt && pendingFollowUp
      ? pendingFollowUp.instruction
      : activeTurnIndex > 0 && latestCompletedTurn
        ? latestCompletedTurn.instruction
        : activeIdeaText;

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
      {isFocusedChat ? (
        // =========================================================================
        // FULL-VIEWPORT FOCUSED CHAT VIEW
        // - Back button pinned at top-left corner
        // - Chat logo + name aligned at the starting margin
        // - Sent messages on RIGHT, received messages on LEFT
        // - Smooth dedicated chat scroll viewport + docked bottom composer
        // =========================================================================
        <motion.div
          key="focused-chat"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.26, ease: flowEase }}
          className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden"
        >
          {/* Floating Compact Separate Rounded Controls (No full-width nav bar) */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2.5 px-3.5 pt-3 sm:px-5 sm:pt-3.5">
            {/* Left Group: Separate Compact Back Chip + Separate Compact Title Chip */}
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={onBackToAllChats}
                className="pointer-events-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-2xl border border-slate-900/12 bg-white/[0.9] px-3 text-[13px] font-medium text-slate-800 shadow-[0_4px_16px_rgba(15,23,42,0.07)] backdrop-blur-md transition-all duration-150 whitespace-nowrap hover:bg-white hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]/70 active:scale-[0.97] dark:border-white/12 dark:bg-[#16161a]/[0.88] dark:text-white/85 dark:shadow-[0_6px_20px_rgba(0,0,0,0.4)] dark:hover:bg-[#1f1f25] dark:hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span>Back</span>
              </button>

              <div className="pointer-events-auto flex h-9 min-w-0 max-w-[min(420px,50vw)] items-center gap-2 rounded-2xl border border-slate-900/12 bg-white/[0.9] pl-1.5 pr-3.5 shadow-[0_4px_16px_rgba(15,23,42,0.07)] backdrop-blur-md dark:border-white/12 dark:bg-[#16161a]/[0.88] dark:shadow-[0_6px_20px_rgba(0,0,0,0.4)]">
                <span
                  aria-hidden="true"
                  className={`flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-xl border ${activeLogo.badgeClass}`}
                >
                  <ActiveLogoIcon className={`h-3.5 w-3.5 ${activeLogo.iconColor}`} />
                </span>

                <h1 className="font-display truncate text-[17.5px] font-semibold leading-none tracking-[-0.01em] text-slate-900 sm:text-[19px] dark:text-white/95">
                  {activeHeading}
                </h1>
              </div>
            </div>

            {/* Right: Floating Architecture, Pin, Organize (Collection & Tags), and Delete Chips */}
            {!isLiveSessionActive && (selectedItem || activeCanvasArchitecture) && (
              <div className="flex shrink-0 items-center gap-1.5">
                {activeCanvasArchitecture && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setArchitectureModalData({
                          title: activeHeading,
                          idea: activeIdeaText,
                          target: activeTarget,
                          mode: activeMode,
                          architecture: activeCanvasArchitecture,
                        })
                      }
                      title="View blocks architecture diagram"
                      className="pointer-events-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-2xl border border-[#7c5cff]/30 bg-white/[0.92] px-3 text-[12.5px] font-medium text-[#5c3aff] shadow-[0_4px_16px_rgba(15,23,42,0.07)] backdrop-blur-md transition-all duration-150 whitespace-nowrap hover:border-[#7c5cff]/55 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 active:scale-[0.97] dark:border-[#7c5cff]/35 dark:bg-[#181624]/[0.92] dark:text-[#c4b5fd] dark:shadow-[0_6px_20px_rgba(0,0,0,0.4)] dark:hover:bg-[#221d33]"
                    >
                      <Layers className="h-3.5 w-3.5 shrink-0" />
                      <span className="hidden sm:inline">View Architecture</span>
                    </button>

                    {onEditCanvasArchitecture && (
                      <button
                        type="button"
                        onClick={() =>
                          onEditCanvasArchitecture({
                            idea: activeIdeaText,
                            target: activeTarget,
                            mode: activeMode,
                            architecture: activeCanvasArchitecture,
                          })
                        }
                        title="Edit blocks in Visual Canvas to generate a new prompt"
                        className="pointer-events-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-2xl bg-slate-900 px-3 text-[12.5px] font-medium text-white shadow-[0_4px_16px_rgba(15,23,42,0.14)] backdrop-blur-md transition-all duration-150 whitespace-nowrap hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 active:scale-[0.97] dark:bg-[#7c5cff] dark:hover:bg-[#6d4aff]"
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0" />
                        <span className="hidden md:inline">Edit in Canvas</span>
                      </button>
                    )}
                  </>
                )}

                {selectedItem && onUpdateItemMeta && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateItemMeta(selectedItem.id, { pinned: !selectedItem.pinned })
                      }
                      aria-label={selectedItem.pinned ? 'Unpin chat' : 'Pin chat to top'}
                      aria-pressed={Boolean(selectedItem.pinned)}
                      title={selectedItem.pinned ? 'Pinned' : 'Pin to top'}
                      className={`pointer-events-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border shadow-[0_4px_16px_rgba(15,23,42,0.07)] backdrop-blur-md transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]/70 active:scale-[0.96] dark:shadow-[0_6px_20px_rgba(0,0,0,0.4)] ${
                        selectedItem.pinned
                          ? 'border-amber-500/35 bg-amber-50/[0.94] text-amber-600 dark:border-amber-400/40 dark:bg-[#231e14]/[0.92] dark:text-amber-300'
                          : 'border-slate-900/12 bg-white/[0.9] text-slate-500 hover:bg-white hover:text-slate-950 dark:border-white/12 dark:bg-[#16161a]/[0.88] dark:text-white/55 dark:hover:bg-[#1f1f25] dark:hover:text-white'
                      }`}
                    >
                      <Pin
                        className={`h-3.5 w-3.5 ${selectedItem.pinned ? 'fill-current' : ''}`}
                      />
                    </button>

                    <PromptOrganizePopover
                      variant="floating"
                      pinned={selectedItem.pinned}
                      folder={selectedItem.folder}
                      tags={selectedItem.tags}
                      availableFolders={organizationSummary.availableFolderNames}
                      onRegisterFolder={handleRegisterFolder}
                      onUpdateMeta={(patch) => onUpdateItemMeta(selectedItem.id, patch)}
                    />
                  </>
                )}

                {selectedItem && (
                  <button
                    type="button"
                    onClick={() => onDeleteItem(selectedItem.id)}
                    aria-label="Delete this prompt chat"
                    title="Delete this prompt chat"
                    className="pointer-events-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-slate-900/12 bg-white/[0.9] text-slate-500 shadow-[0_4px_16px_rgba(15,23,42,0.07)] backdrop-blur-md transition-all duration-150 hover:border-red-500/30 hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]/70 active:scale-[0.96] dark:border-white/12 dark:bg-[#16161a]/[0.88] dark:text-white/50 dark:shadow-[0_6px_20px_rgba(0,0,0,0.4)] dark:hover:border-red-400/35 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Smoothly Scrolling Conversational Chat Viewport */}
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              ref={chatOverscroll.scrollRef}
              onScroll={handleChatScroll}
              className="flex-1 overflow-y-auto overscroll-contain [transform:translateZ(0)]"
            >
              <div
                ref={chatOverscroll.contentRef}
                className="mx-auto flex w-full max-w-[1260px] flex-col gap-7 px-4 pt-16 pb-6 sm:px-6 sm:pt-[72px] sm:pb-8 lg:px-8"
              >
                {/* Earlier turns (Sent right -> Received left) */}
                {earlierTurns.map((turn, idx) => (
                  <EarlierTurnThread
                    key={turn.id}
                    turn={turn}
                    turnIndex={idx}
                    target={activeTarget}
                    mode={activeMode}
                    nowMs={nowMs}
                    isSaved={savedPromptIds.has(turn.id)}
                    disableEdit={isBusy}
                    onCopy={onCopy}
                    onNotify={onNotify}
                    onCopyMessage={onCopyMessage ?? onCopy}
                    onEditMessage={(updatedText) => {
                      if (idx === 0) {
                        onRegeneratePrompt({
                          id: selectedItem?.id,
                          idea: updatedText,
                          target: activeTarget,
                          mode: activeMode,
                        });
                      } else if (activePromptForFollowUp) {
                        const prevPrompt =
                          completedTurns[idx - 1]?.prompt ?? activePromptForFollowUp.prompt;
                        onSendFollowUp({
                          id: activePromptForFollowUp.id,
                          instruction: updatedText,
                          currentPrompt: prevPrompt,
                          idea: activeIdeaText,
                          target: activeTarget,
                          mode: activeMode,
                        });
                      }
                    }}
                    onShare={onShare}
                    onFeedback={onFeedback}
                    onRegenerate={() =>
                      onRegeneratePrompt({
                        id: selectedItem?.id,
                        idea: turn.instruction || activeIdeaText,
                        target: activeTarget,
                        mode: activeMode,
                      })
                    }
                    onToggleSave={() =>
                      onToggleSavePrompt({
                        id: turn.id,
                        idea: turn.instruction || activeIdeaText,
                        prompt: turn.prompt,
                        target: activeTarget,
                        mode: activeMode,
                      })
                    }
                  />
                ))}

                {/* Latest / Active Turn Pair */}
                <div ref={activeTurnRef} className="scroll-mt-6 space-y-4">
                  {/* Sent Message on RIGHT */}
                  {activeSentText && (
                    <SentMessageBubble
                      key={`${selectedPromptId ?? 'draft'}-${activeTurnIndex}-${activeSentText.slice(0, 48)}`}
                      text={activeSentText}
                      label={
                        isRefiningThisPrompt
                          ? `Add-on #${activeTurnIndex}`
                          : activeTurnIndex > 0
                            ? `Add-on #${activeTurnIndex}`
                            : 'Initial prompt'
                      }
                      target={activeTarget}
                      mode={activeMode}
                      timestamp={
                        !isLiveSessionActive && latestCompletedTurn
                          ? formatRelativeTime(latestCompletedTurn.createdAt, nowMs)
                          : 'Just now'
                      }
                      showSpecMeta={activeTurnIndex === 0}
                      animateRise={isLiveSessionActive || Boolean(launchingMessage)}
                      disableEdit={isBusy}
                      onCopyMessage={onCopyMessage ?? onCopy}
                      onEditMessage={(updatedText) => {
                        if (activeTurnIndex === 0 || !activePromptForFollowUp) {
                          onRegeneratePrompt({
                            id: selectedItem?.id,
                            idea: updatedText,
                            target: activeTarget,
                            mode: activeMode,
                          });
                        } else {
                          const prevPrompt =
                            completedTurns[activeTurnIndex - 1]?.prompt ??
                            activePromptForFollowUp.prompt;
                          onSendFollowUp({
                            id: activePromptForFollowUp.id,
                            instruction: updatedText,
                            currentPrompt: prevPrompt,
                            idea: activeIdeaText,
                            target: activeTarget,
                            mode: activeMode,
                          });
                        }
                      }}
                    />
                  )}

                  {/* Received Prompt Message on LEFT */}
                  <div className="flex w-full justify-start">
                    <div className="flex w-full max-w-[96%] items-start gap-3 sm:max-w-[88%] lg:max-w-[84%]">
                      <AssistantAvatar thinking={isLiveSessionActive && isBusy} />
                      <div className="min-w-0 flex-1">
                        <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[11.5px] text-slate-500 dark:text-white/40">
                          <span className="font-medium text-slate-700 dark:text-white/70">
                            PromptForge
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isLiveSessionActive
                              ? 'Generating response'
                              : `Prompt v${activeTurnIndex + 1}`}
                          </span>
                        </div>

                        <OutputCard
                          variant="chat"
                          status={activeCardStatus}
                          streamedText={activeCardText}
                          result={activeCardResult}
                          error={generationError}
                          isSaved={isActiveSaved}
                          versionThreadKey={selectedItem?.id ?? activeCardResult?.id}
                          versionSeeds={turnVersionSeeds}
                          lastGenerationKind={generationKind}
                          exportTitle={activeHeading}
                          exportIdea={activeIdeaText}
                          exportFolder={selectedItem?.folder}
                          exportTags={selectedItem?.tags}
                          onCopy={onCopy}
                          onNotify={onNotify}
                          onShare={onShare}
                          onFeedback={onFeedback}
                          onRegenerate={() => {
                            if (!activeIdeaText) return;
                            onRegeneratePrompt({
                              id: selectedItem?.id,
                              idea: activeIdeaText,
                              target: activeTarget,
                              mode: activeMode,
                            });
                          }}
                          onShorten={(currentPrompt) => {
                            if (!activeCardResult) return;
                            onShortenPrompt({
                              prompt: currentPrompt ?? activeCardResult.prompt,
                              target: activeCardResult.meta.target,
                              mode: 'concise',
                              idea: activeIdeaText,
                            });
                          }}
                          onToggleSave={(currentPrompt) => {
                            if (!activeCardResult) return;
                            onToggleSavePrompt({
                              id: activeCardResult.id,
                              idea: activeIdeaText,
                              prompt: currentPrompt ?? activeCardResult.prompt,
                              target: activeCardResult.meta.target,
                              mode: activeCardResult.meta.mode,
                            });
                          }}
                          onCancel={onCancelGeneration}
                          onRetry={onRetryGeneration}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Subtle Jump-to-Latest Scroll Button tucked cleanly at bottom-right */}
            <AnimatePresence>
              {showScrollBottomBtn && !isBusy && (
                <motion.button
                  type="button"
                  onClick={() => scrollChatToBottom('smooth')}
                  aria-label="Scroll to latest message"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.16 }}
                  className="absolute bottom-4 right-5 z-20 inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-900/12 bg-white px-3.5 text-[12px] font-medium text-slate-800 shadow-[0_6px_20px_rgba(15,23,42,0.12)] transition-colors hover:bg-slate-50 sm:right-6 dark:border-white/14 dark:bg-[#1e1e24] dark:text-white/90 dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] dark:hover:bg-[#272730]"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                  <span>Jump to latest</span>
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          {/* Docked Bottom Follow-Up / Add-on Composer */}
          {showBottomComposer && (
            <div className="relative shrink-0 border-t border-slate-900/[0.08] bg-[#f4f5f8]/[0.88] backdrop-blur-md dark:border-white/[0.07] dark:bg-[#0b0b0d]/[0.86]">
              {/* Smooth upward message lift-off capsule gliding from the text box toward sent messages */}
              <AnimatePresence>
                {launchingMessage && (
                  <motion.div
                    key={launchingMessage.id}
                    aria-hidden="true"
                    initial={{ opacity: 0.96, y: 42, scale: 0.94 }}
                    animate={{
                      opacity: [0.98, 0.94, 0],
                      y: -112,
                      scale: 1,
                    }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: 0.44,
                      ease: [0.22, 1, 0.36, 1],
                      opacity: { times: [0, 0.55, 1], duration: 0.44 },
                    }}
                    className="pointer-events-none absolute inset-x-0 bottom-full z-30 mx-auto flex w-full max-w-[1260px] justify-end px-4 sm:px-6 lg:px-8"
                  >
                    <div className="max-w-[82%] truncate rounded-[22px] rounded-tr-[6px] bg-slate-900 px-4.5 py-3 text-[14.5px] leading-[1.5] text-white shadow-[0_12px_30px_rgba(37,99,235,0.22)] sm:max-w-[68%] lg:max-w-[58%] dark:border dark:border-[#3b82f6]/35 dark:bg-[#1a2236] dark:text-white/95 dark:shadow-[0_12px_32px_rgba(37,99,235,0.25)]">
                      {launchingMessage.text}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="mx-auto w-full max-w-[1260px] px-4 py-3 sm:px-6 sm:py-3.5 lg:px-8">
                {followUpError && (
                  <div className="mb-2 flex items-center gap-1.5 px-2 text-[12px] text-red-700 dark:text-red-300">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{followUpError}</span>
                  </div>
                )}

                <div className="flex items-end gap-2.5 rounded-[22px] border border-slate-900/12 bg-white px-4 py-2 shadow-[0_6px_22px_rgba(15,23,42,0.06)] transition-colors focus-within:border-slate-900/25 dark:border-white/[0.12] dark:bg-[#161619] dark:shadow-none dark:focus-within:border-white/[0.24]">
                  <textarea
                    ref={followUpInputRef}
                    rows={1}
                    value={followUpText}
                    onChange={(e) => {
                      setFollowUpText(e.target.value);
                      if (followUpError) setFollowUpError(null);
                    }}
                    onKeyDown={handleFollowUpKeyDown}
                    disabled={isBusy}
                    placeholder="Ask for changes or add-ons in this chat…"
                    aria-label="Follow-up add-on message"
                    className="max-h-[120px] min-h-[24px] flex-1 resize-none bg-transparent py-1.5 text-[14.5px] leading-[1.45] text-slate-900 placeholder:text-slate-400 outline-none disabled:opacity-55 dark:text-white/92 dark:placeholder:text-white/40"
                  />

                  <div className="flex shrink-0 items-center gap-2 pb-0.5">
                    <span className="hidden text-[11px] text-slate-400 sm:inline dark:text-white/30">
                      Enter to send
                    </span>

                    {isBusy ? (
                      <button
                        type="button"
                        onClick={onCancelGeneration}
                        aria-label="Stop generating follow-up"
                        title="Stop generating"
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-red-500/30 bg-red-500/10 text-red-700 transition-colors hover:bg-red-500/20 active:scale-[0.96] dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-200 dark:hover:bg-red-500/25"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                      </button>
                    ) : (
                      <motion.button
                        type="button"
                        onClick={handleFollowUpSubmit}
                        disabled={!followUpText.trim()}
                        whileHover={
                          !prefersReducedMotion && followUpText.trim()
                            ? { y: -1, scale: 1.03 }
                            : undefined
                        }
                        whileTap={
                          !prefersReducedMotion && followUpText.trim()
                            ? { y: -2, scale: 0.92 }
                            : undefined
                        }
                        transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                        aria-label="Send follow-up add-on"
                        title="Send follow-up"
                        className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]/70 ${
                          followUpText.trim()
                            ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-[#0b0b0d] dark:hover:bg-white/90'
                            : 'bg-slate-900/[0.07] text-slate-400 cursor-not-allowed dark:bg-white/[0.08] dark:text-white/30'
                        }`}
                      >
                        <ArrowUp className="h-4 w-4 stroke-[2.25]" />
                      </motion.button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      ) : (
        // =========================================================================
        // ALL PROMPT CHATS LIST VIEW (contextual logo + short main heading per chat)
        // =========================================================================
        <motion.div
          key="prompts-list"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12, scale: 0.992 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.992 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: flowEase }}
          className="mx-auto w-full max-w-[1000px] pt-6 pb-16"
        >
          {/* Top Bar */}
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-[38px] font-medium leading-[1.08] tracking-[-0.02em] text-slate-900 sm:text-[46px] dark:text-white/95">
                My Prompts
              </h1>
              <p className="mt-1.5 text-[14.5px] text-slate-500 dark:text-white/50">
                Select a prompt chat to open it in full view.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {items.length > 0 && (
                <div className="relative w-full sm:w-[220px]">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-white/35" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search prompts…"
                    aria-label="Search my prompts"
                    className="h-10 w-full rounded-2xl border border-slate-900/10 bg-white/90 pl-10 pr-4 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-slate-900/25 dark:border-white/10 dark:bg-[#18181b] dark:text-white/90 dark:placeholder:text-white/35 dark:focus:border-white/25"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-slate-900/12 bg-slate-900 px-4 text-[13px] font-medium text-white transition-colors whitespace-nowrap hover:bg-slate-800 active:scale-[0.97] dark:border-white/12 dark:bg-white/[0.08] dark:text-white/95 dark:hover:bg-white/[0.14]"
              >
                <Plus className="h-4 w-4" />
                <span>New prompt</span>
              </button>

              {items.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAll}
                  className="h-10 rounded-full border border-slate-900/10 bg-white/80 px-3.5 text-[13px] text-slate-600 transition-colors whitespace-nowrap hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60 dark:hover:text-red-200"
                >
                  Clear all
                </button>
              )}
            </div>
          </div>

          {/* Collections, Pinned & Tags Filter Bar */}
          {items.length > 0 && (
            <CollectionFilterBar
              totalCount={items.length}
              pinnedCount={organizationSummary.pinnedCount}
              folders={organizationSummary.folders}
              allTags={organizationSummary.allTags}
              activeCollection={activeCollection}
              onSelectCollection={setActiveCollection}
              activeTag={activeTag}
              onSelectTag={setActiveTag}
              onCreateCollection={handleRegisterFolder}
            />
          )}

          {/* Fetch Error Banner */}
          {error && (
            <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-red-500/25 bg-red-500/[0.07] p-5 text-[13.5px] text-red-800 dark:text-red-200">
              <span className="flex items-center gap-2.5">
                <AlertCircle className="h-4.5 w-4.5 shrink-0 text-red-600 dark:text-red-400" />
                <span>{error}</span>
              </span>
              <button
                type="button"
                onClick={onRetryList}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-500/25 bg-red-500/10 px-3 text-[12.5px] font-medium text-red-800 hover:bg-red-500/20 dark:border-red-400/25 dark:bg-red-500/15 dark:text-red-100 dark:hover:bg-red-500/25"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Loading Skeleton */}
          {loading && items.length === 0 && !isBackgroundGenerating ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="flex items-center gap-3.5 rounded-[20px] border border-slate-900/[0.08] bg-white/85 px-4.5 py-4 dark:border-white/[0.08] dark:bg-[#161618]/85"
                >
                  <div className="pf-shimmer-line h-9 w-9 shrink-0 rounded-xl" />
                  <div className="pf-shimmer-line h-5 w-44 rounded-md" />
                </div>
              ))}
            </div>
          ) : items.length === 0 && !isBackgroundGenerating ? (
            /* Empty State */
            <div className="flex flex-col items-center justify-center rounded-[28px] border border-slate-900/[0.08] bg-white/[0.95] px-6 py-20 text-center shadow-[0_10px_30px_rgba(15,23,42,0.05)] dark:border-white/[0.08] dark:bg-[#161618]/[0.94] dark:shadow-none">
              <p className="max-w-md text-[15.5px] leading-relaxed text-slate-600 dark:text-white/60">
                No prompts generated yet. Enter an idea in{' '}
                <span className="font-medium text-slate-900 dark:text-white/90">New prompt</span> to
                start your first prompt chat.
              </p>
              <button
                type="button"
                onClick={onCreateNew}
                className="mt-6 inline-flex h-10 items-center gap-2 rounded-full border border-slate-900/12 bg-slate-900 px-5 text-[13.5px] font-medium text-white transition-colors hover:bg-slate-800 dark:border-white/12 dark:bg-white/[0.09] dark:text-white/95 dark:hover:bg-white/[0.15]"
              >
                <span>Go to New prompt</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : filteredItems.length === 0 && !isBackgroundGenerating ? (
            <div className="rounded-[24px] border border-slate-900/[0.08] bg-white/[0.95] px-6 py-16 text-center text-[14.5px] text-slate-500 dark:border-white/[0.08] dark:bg-[#161618]/[0.94] dark:text-white/55">
              {query
                ? `No prompt chats match “${query}”.`
                : activeCollection === '__pinned__'
                  ? 'No pinned chats yet. Click the pin icon on any chat to keep it at the top.'
                  : activeTag
                    ? `No prompt chats tagged #${activeTag} in this view.`
                    : `No prompt chats in “${activeCollection}” yet. Use the tag icon on any chat to assign it here.`}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {isBackgroundGenerating && backgroundDraft && (() => {
                  const bgHeading = formatPromptHeading(backgroundDraft.idea);
                  const bgLogo = getPromptLogo(backgroundDraft.idea, backgroundDraft.target);
                  const BgLogoIcon = bgLogo.icon;
                  return (
                    <button
                      type="button"
                      onClick={onOpenBackgroundChat}
                      className="group relative flex items-center justify-between gap-3 rounded-[20px] border border-[#7c5cff]/35 bg-violet-50/95 px-4.5 py-4 text-left transition-all duration-200 ease-in-out hover:border-[#7c5cff]/55 hover:bg-violet-100/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:bg-[#1a1626]/95 dark:hover:bg-[#221c33]/95"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          aria-hidden="true"
                          className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${bgLogo.badgeClass}`}
                        >
                          <BgLogoIcon className={`h-4.5 w-4.5 ${bgLogo.iconColor}`} />
                          <span className="absolute -right-1 -top-1 flex h-2.5 w-2.5">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#9c82ff] opacity-75" />
                            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#7c5cff]" />
                          </span>
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[15.5px] font-medium tracking-[-0.01em] text-slate-900 dark:text-white">
                            {bgHeading}
                          </div>
                          <div className="mt-0.5 text-[12px] text-[#5b38e6] dark:text-[#c4b5fd]">
                            Generating in background… click to view live
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#6d4aff]/80 transition-transform duration-200 ease-in-out group-hover:translate-x-0.5 group-hover:text-[#5b38e6] dark:text-[#c4b5fd]/75 dark:group-hover:text-white" />
                    </button>
                  );
                })()}

                {filteredItems.map((item) => {
                  const heading = formatPromptHeading(item.idea);
                  const logo = getPromptLogo(item.idea, item.target);
                  const LogoIcon = logo.icon;
                  const metaParts: string[] = [];
                  if (item.canvasArchitecture) {
                    metaParts.push(
                      `Visual Canvas · ${item.canvasArchitecture.nodes.length} blocks`
                    );
                  }
                  if (item.folder) metaParts.push(item.folder);
                  if (item.tags && item.tags.length > 0) {
                    metaParts.push(item.tags.slice(0, 3).map((t) => `#${t}`).join(' '));
                  }

                  return (
                    <div
                      key={item.id}
                      className={`group relative flex items-center justify-between gap-1 rounded-[20px] border bg-white/[0.95] shadow-[0_6px_22px_rgba(15,23,42,0.05)] transition-all duration-200 ease-in-out hover:border-slate-900/20 hover:bg-white dark:bg-[#161618]/[0.94] dark:shadow-none dark:hover:border-white/[0.2] dark:hover:bg-[#1d1d22] ${
                        item.pinned
                          ? 'border-amber-500/30 dark:border-amber-400/25'
                          : 'border-slate-900/[0.08] dark:border-white/[0.08]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenChat(item.id)}
                        className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-[20px] py-3.5 pl-4 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70"
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span
                            aria-hidden="true"
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-transform duration-200 ease-in-out group-hover:scale-[1.04] ${logo.badgeClass}`}
                          >
                            <LogoIcon className={`h-4.5 w-4.5 ${logo.iconColor}`} />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[15px] font-medium tracking-[-0.01em] text-slate-900 group-hover:text-slate-950 dark:text-white/92 dark:group-hover:text-white">
                              {heading}
                            </div>
                            {metaParts.length > 0 && (
                              <div className="mt-0.5 truncate text-[11.5px] text-slate-500 dark:text-white/45">
                                {metaParts.join(' · ')}
                              </div>
                            )}
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ease-in-out group-hover:translate-x-0.5 group-hover:text-slate-700 dark:text-white/30 dark:group-hover:text-white/75" />
                      </button>

                      <div className="mr-2.5 flex shrink-0 items-center gap-0.5">
                        {onUpdateItemMeta && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateItemMeta(item.id, { pinned: !item.pinned });
                              }}
                              aria-label={item.pinned ? `Unpin ${heading}` : `Pin ${heading}`}
                              aria-pressed={Boolean(item.pinned)}
                              title={item.pinned ? 'Pinned' : 'Pin to top'}
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-all focus-visible:opacity-100 ${
                                item.pinned
                                  ? 'text-amber-600 opacity-100 hover:bg-amber-500/12 dark:text-amber-300'
                                  : 'text-slate-400 opacity-0 hover:bg-slate-900/[0.07] hover:text-slate-900 group-hover:opacity-100 dark:text-white/30 dark:hover:bg-white/[0.08] dark:hover:text-white'
                              }`}
                            >
                              <Pin className={`h-3.5 w-3.5 ${item.pinned ? 'fill-current' : ''}`} />
                            </button>

                            <PromptOrganizePopover
                              variant="card"
                              pinned={item.pinned}
                              folder={item.folder}
                              tags={item.tags}
                              availableFolders={organizationSummary.availableFolderNames}
                              onRegisterFolder={handleRegisterFolder}
                              onUpdateMeta={(patch) => onUpdateItemMeta(item.id, patch)}
                            />
                          </>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteItem(item.id);
                          }}
                          aria-label={`Delete ${heading}`}
                          title="Delete prompt chat"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 opacity-0 transition-all hover:bg-red-500/15 hover:text-red-600 focus-visible:opacity-100 group-hover:opacity-100 dark:text-white/30 dark:hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {hasMore && (
                <div className="flex justify-center pt-4">
                  <button
                    type="button"
                    onClick={onLoadMore}
                    disabled={loadingMore}
                    className="h-10 rounded-full border border-slate-900/10 bg-white/85 px-5 text-[13px] font-medium text-slate-800 transition-colors hover:bg-white disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/85 dark:hover:bg-white/[0.1]"
                  >
                    {loadingMore ? 'Loading more…' : 'Load more'}
                  </button>
                </div>
              )}
            </div>
          )}
        </motion.div>
      )}
      </AnimatePresence>

      <CanvasArchitectureModal
        data={architectureModalData}
        onClose={() => setArchitectureModalData(null)}
        onEditInCanvas={
          onEditCanvasArchitecture
            ? (viewerData) => {
                onEditCanvasArchitecture({
                  idea: viewerData.idea,
                  target: viewerData.target,
                  mode: viewerData.mode,
                  architecture: viewerData.architecture,
                });
              }
            : undefined
        }
      />
    </>
  );
};
