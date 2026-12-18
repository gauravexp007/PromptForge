import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Braces,
  Check,
  ChevronDown,
  Copy,
  Gauge,
  GitCompareArrows,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Share2,
  Square,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import type { FeedbackReason } from '../../server/types/api';
import { MODE_LABELS, TARGET_LABELS, THINKING_WORDS } from '../data/uiConfig';
import type { GenerationKind, GenerationStatus } from '../hooks/useGeneratePrompt';
import type { ApiError } from '../lib/api';
import type { GeneratePromptResponse, ModeKey, TargetKey } from '../types/prompt';
import {
  appendVersionSnapshot,
  loadPromptVersions,
  savePromptVersions,
  type PromptVersionSnapshot,
} from '../utils/promptDiff';
import {
  applyGapFixes,
  estimatePromptTokens,
  gradePromptQuality,
  type PromptGapFix,
} from '../utils/promptQuality';
import {
  extractPromptVariables,
  insertVariableIntoPrompt,
  loadStoredVariableValues,
  resolvePromptVariables,
  saveStoredVariableValues,
} from '../utils/promptVariables';
import { formatSavedPercent } from '../utils/time';
import { DynamicVariablesPanel, renderLineWithVariables } from './DynamicVariablesPanel';
import { ExportMenuButton } from './ExportMenuButton';
import { getScoreTone, PromptQualityPanel } from './PromptQualityPanel';
import { PromptVersionDiff } from './PromptVersionDiff';

export type PromptReaction = 'like' | 'dislike' | null;

export interface PromptFeedbackEvent {
  promptId: string;
  reaction: PromptReaction;
  reason?: FeedbackReason;
  target?: TargetKey;
  mode?: ModeKey;
  promptSnippet?: string;
  outputTokens?: number;
}

const DISLIKE_REASONS: Array<{ id: FeedbackReason; label: string }> = [
  { id: 'too_verbose', label: 'Too verbose' },
  { id: 'missing_features', label: 'Missing features' },
  { id: 'generic_code', label: 'Too generic' },
  { id: 'wrong_stack', label: 'Wrong stack' },
];

const FEEDBACK_STORAGE_KEY = 'pf-prompt-feedback-v1';

function readStoredReaction(promptId: string | undefined): PromptReaction {
  if (!promptId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FEEDBACK_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, unknown>;
    const val = map[promptId];
    return val === 'like' || val === 'dislike' ? val : null;
  } catch {
    return null;
  }
}

function writeStoredReaction(promptId: string | undefined, reaction: PromptReaction): void {
  if (!promptId || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(FEEDBACK_STORAGE_KEY);
    const map: Record<string, 'like' | 'dislike'> = raw
      ? (JSON.parse(raw) as Record<string, 'like' | 'dislike'>)
      : {};
    if (reaction) {
      map[promptId] = reaction;
    } else {
      delete map[promptId];
    }
    window.localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

type InspectorTab = 'quality' | 'diff' | 'variables' | null;

interface OutputCardProps {
  status: GenerationStatus;
  streamedText: string;
  result: GeneratePromptResponse | null;
  error: ApiError | null;
  isSaved: boolean;
  variant?: 'standalone' | 'chat';
  versionThreadKey?: string;
  versionSeeds?: PromptVersionSnapshot[];
  lastGenerationKind?: GenerationKind | null;
  exportTitle?: string;
  exportIdea?: string;
  exportFolder?: string;
  exportTags?: string[];
  onCopy: (text: string, toastMessage?: string) => void;
  onNotify?: (message: string) => void;
  onShare?: (text: string) => void;
  onFeedback?: (event: PromptFeedbackEvent) => void;
  onRegenerate: () => void;
  onShorten?: (currentPrompt?: string) => void;
  onToggleSave: (currentPrompt?: string) => void;
  onCancel: () => void;
  onRetry: () => void;
}

export const OutputCard: React.FC<OutputCardProps> = ({
  status,
  streamedText,
  result,
  error,
  isSaved,
  variant = 'standalone',
  versionThreadKey,
  versionSeeds,
  lastGenerationKind = null,
  exportTitle,
  exportIdea,
  exportFolder,
  exportTags,
  onCopy,
  onNotify,
  onShare,
  onFeedback,
  onRegenerate,
  onShorten,
  onToggleSave,
  onCancel,
  onRetry,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);
  const [shrunk, setShrunk] = useState(false);
  const [reaction, setReaction] = useState<PromptReaction>(() => readStoredReaction(result?.id));
  const [showDislikeReasons, setShowDislikeReasons] = useState(false);
  const [selectedReason, setSelectedReason] = useState<FeedbackReason | null>(null);
  const [displaySavedPct, setDisplaySavedPct] = useState(0);
  const [thinkingQueue, setThinkingQueue] = useState<string[]>(THINKING_WORDS);
  const [thinkingIdx, setThinkingIdx] = useState(0);

  // Local working prompt (supports gap fixes, inline editing, variable insertion, version restore)
  const [editedPrompt, setEditedPrompt] = useState<string | null>(null);
  const [isEditingPrompt, setIsEditingPrompt] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [activeTab, setActiveTab] = useState<InspectorTab>(null);
  const [versions, setVersions] = useState<PromptVersionSnapshot[]>([]);
  const [varValues, setVarValues] = useState<Record<string, string>>(() =>
    loadStoredVariableValues()
  );

  const editTextareaRef = useRef<HTMLTextAreaElement>(null);
  const threadKey = versionThreadKey || result?.id || '';

  // Reset UI states when switching to a genuinely different prompt thread
  const prevThreadKeyRef = useRef<string>(threadKey);
  useEffect(() => {
    if (threadKey !== prevThreadKeyRef.current) {
      prevThreadKeyRef.current = threadKey;
      setEditedPrompt(null);
      setIsEditingPrompt(false);
      setActiveTab(null);
    }
  }, [threadKey]);

  useEffect(() => {
    setReaction(readStoredReaction(result?.id));
    setShrunk(false);
    setShowDislikeReasons(false);
    setSelectedReason(null);
  }, [result?.id]);

  // Synchronize server result + turn seeds into persistent Version History
  useEffect(() => {
    if (status !== 'success' || !result?.prompt) return;

    const effectiveKey = versionThreadKey || result.id;
    let merged = loadPromptVersions(effectiveKey);

    if (versionSeeds && versionSeeds.length > 0) {
      for (const seed of versionSeeds) {
        if (!merged.some((v) => v.prompt.trim() === seed.prompt.trim())) {
          merged = appendVersionSnapshot(merged, seed);
        }
      }
    }

    const sourceMap: Record<NonNullable<GenerationKind>, PromptVersionSnapshot['source']> = {
      generate: 'initial',
      regenerate: 'regenerated',
      shorten: 'shortened',
      refine: 'refined',
    };
    const labelMap: Record<NonNullable<GenerationKind>, string> = {
      generate: merged.length === 0 ? 'Initial' : 'Generated',
      regenerate: 'Regenerated',
      shorten: 'Shortened',
      refine: 'Refined',
    };

    const nextSource = lastGenerationKind
      ? sourceMap[lastGenerationKind]
      : merged.length === 0
        ? 'initial'
        : 'regenerated';
    const nextLabel = lastGenerationKind
      ? labelMap[lastGenerationKind]
      : merged.length === 0
        ? 'Initial'
        : 'Updated';

    merged = appendVersionSnapshot(merged, {
      label: nextLabel,
      source: nextSource,
      prompt: result.prompt,
      tokens: result.tokens.output,
    });

    setVersions(merged);
    savePromptVersions(effectiveKey, merged);
    setEditedPrompt(null);
    setIsEditingPrompt(false);
  }, [result?.id, result?.prompt, result?.tokens.output, status, versionThreadKey, versionSeeds, lastGenerationKind]);

  useEffect(() => {
    if (!isEditingPrompt) return;
    const el = editTextareaRef.current;
    if (!el) return;
    el.focus();
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 140), 460)}px`;
  }, [isEditingPrompt, editDraft]);

  const isChat = variant === 'chat';
  const wrapperWidthClass = isChat ? 'w-full' : 'w-full max-w-[1000px]';
  const bubbleRadiusClass = isChat ? 'rounded-[22px] rounded-tl-[6px]' : 'rounded-[24px]';
  const isBusyCard = status === 'loading' || status === 'streaming';

  useEffect(() => {
    if (!isBusyCard) return;
    const shuffled = [...THINKING_WORDS];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setThinkingQueue(shuffled);
    setThinkingIdx(0);

    const interval = window.setInterval(() => {
      setThinkingIdx((prev) => (prev + 1) % shuffled.length);
    }, 1450);
    return () => window.clearInterval(interval);
  }, [isBusyCard]);

  // Count up token savings percentage once final result arrives
  useEffect(() => {
    if (status !== 'success' || !result) return;
    const targetPct = result.tokens.savedPercent;

    if (prefersReducedMotion) {
      setDisplaySavedPct(targetPct);
      return;
    }

    setDisplaySavedPct(0);
    const startTime = performance.now();
    const duration = 480;
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplaySavedPct(Math.round(eased * targetPct * 10) / 10);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [result?.id, result?.tokens.savedPercent, status, prefersReducedMotion]);

  const isLoadingSkeleton = status === 'loading' && !streamedText;
  const isStreaming = status === 'streaming' || (status === 'loading' && Boolean(streamedText));
  const isErrorState = status === 'error' && Boolean(error);

  const rawActiveText = isStreaming
    ? streamedText
    : editedPrompt ?? result?.prompt ?? streamedText;

  const qualityReport = useMemo(
    () =>
      !isStreaming && rawActiveText
        ? gradePromptQuality(rawActiveText, result?.meta.target, result?.meta.mode)
        : null,
    [isStreaming, rawActiveText, result?.meta.target, result?.meta.mode]
  );

  const detectedVariables = useMemo(
    () => (!isStreaming && rawActiveText ? extractPromptVariables(rawActiveText) : []),
    [isStreaming, rawActiveText]
  );

  const resolvedOutput = useMemo(
    () => resolvePromptVariables(rawActiveText, varValues),
    [rawActiveText, varValues]
  );

  const activeTokenCount = useMemo(() => {
    if (editedPrompt !== null) return estimatePromptTokens(editedPrompt);
    return result?.tokens.output ?? estimatePromptTokens(rawActiveText);
  }, [editedPrompt, result?.tokens.output, rawActiveText]);

  if (status === 'idle') return null;

  const showCardGlow = (isLoadingSkeleton || isStreaming) && !isErrorState;

  const commitLocalVersion = (
    nextText: string,
    label: string,
    source: PromptVersionSnapshot['source']
  ) => {
    setEditedPrompt(nextText);
    const updated = appendVersionSnapshot(versions, {
      label,
      source,
      prompt: nextText,
    });
    setVersions(updated);
    if (threadKey) {
      savePromptVersions(threadKey, updated);
    }
  };

  const handleApplyGapFix = (fix: PromptGapFix) => {
    const patched = applyGapFixes(rawActiveText, [fix]);
    commitLocalVersion(patched, `+ ${fix.shortLabel}`, 'gap-fix');
    onNotify?.(`Added ${fix.label.toLowerCase()} (+${fix.pointsGain} pts)`);
  };

  const handleApplyAllGapFixes = (fixes: PromptGapFix[]) => {
    if (fixes.length === 0) return;
    const patched = applyGapFixes(rawActiveText, fixes);
    commitLocalVersion(patched, `Fixed ${fixes.length} gaps`, 'gap-fix');
    onNotify?.(`Added ${fixes.length} missing essentials`);
  };

  const handleRestoreVersion = (version: PromptVersionSnapshot) => {
    const idx = versions.findIndex((v) => v.id === version.id);
    const vNum = idx >= 0 ? idx + 1 : 1;
    commitLocalVersion(version.prompt, `Restored v${vNum}`, 'restored');
    onNotify?.(`Restored v${vNum} (${version.label})`);
  };

  const handleVarValueChange = (name: string, nextVal: string) => {
    setVarValues((prev) => {
      const updated = { ...prev, [name]: nextVal };
      saveStoredVariableValues(updated);
      return updated;
    });
  };

  const handleClearVarValues = () => {
    setVarValues((prev) => {
      const next = { ...prev };
      for (const name of detectedVariables) {
        delete next[name];
      }
      saveStoredVariableValues(next);
      return next;
    });
  };

  const handleInsertVariable = (name: string) => {
    const nextPrompt = insertVariableIntoPrompt(rawActiveText, name);
    if (nextPrompt === rawActiveText) {
      onNotify?.(`{{${name}}} is already in this prompt`);
      return;
    }
    commitLocalVersion(nextPrompt, `+ {{${name}}}`, 'edited');
    onNotify?.(`Inserted {{${name}}} placeholder`);
  };

  const handleStartEdit = () => {
    setEditDraft(rawActiveText);
    setIsEditingPrompt(true);
    setShrunk(false);
  };

  const handleSaveInlineEdit = () => {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    setIsEditingPrompt(false);
    if (trimmed !== rawActiveText.trim()) {
      commitLocalVersion(trimmed, 'Manual edit', 'edited');
      onNotify?.('Prompt updated and saved to version history');
    }
  };

  // Error state with Retry button
  if (isErrorState && error) {
    return (
      <motion.section
        role="alert"
        aria-label="Prompt optimization error"
        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className={`${wrapperWidthClass} ${bubbleRadiusClass} border border-red-500/25 bg-red-50/95 p-5 sm:p-6 dark:bg-[#221417]/95`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
            <div>
              <div className="text-[14.5px] font-medium text-red-800 dark:text-red-100">
                {error.message}
              </div>
              <div className="mt-1 font-mono text-[11.5px] text-red-700/70 dark:text-red-200/60">
                {error.code}
                {error.retryAfterSeconds ? ` · Retry in ${error.retryAfterSeconds}s` : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 text-[13px] font-medium text-red-800 transition-colors hover:bg-red-500/20 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/70 dark:border-red-400/25 dark:bg-red-500/15 dark:text-red-100 dark:hover:bg-red-500/25"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </motion.section>
    );
  }

  const lines = rawActiveText.split('\n');
  const exportableText = resolvedOutput.resolved;

  const handleCopy = () => {
    if (!exportableText) return;
    const toastMsg =
      resolvedOutput.filledCount > 0
        ? `Copied prompt with ${resolvedOutput.filledCount} ${
            resolvedOutput.filledCount === 1 ? 'variable' : 'variables'
          } filled`
        : undefined;
    onCopy(exportableText, toastMsg);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = () => {
    if (!exportableText) return;
    if (onShare) {
      onShare(exportableText);
    } else {
      onCopy(exportableText);
    }
    setShared(true);
    window.setTimeout(() => setShared(false), 1800);
  };

  const handleReaction = (next: 'like' | 'dislike') => {
    const resolved: PromptReaction = reaction === next ? null : next;
    setReaction(resolved);
    writeStoredReaction(result?.id, resolved);

    if (resolved === 'dislike') {
      setShowDislikeReasons(true);
      setSelectedReason(null);
    } else {
      setShowDislikeReasons(false);
      setSelectedReason(null);
    }

    const promptId = result?.id ?? `local_${rawActiveText.slice(0, 24)}`;
    onFeedback?.({
      promptId,
      reaction: resolved,
      target: result?.meta.target,
      mode: result?.meta.mode,
      promptSnippet: rawActiveText.slice(0, 850),
      outputTokens: activeTokenCount,
    });
  };

  const handleSelectDislikeReason = (reason: FeedbackReason) => {
    setSelectedReason(reason);
    setShowDislikeReasons(false);
    const promptId = result?.id ?? `local_${rawActiveText.slice(0, 24)}`;
    onFeedback?.({
      promptId,
      reaction: 'dislike',
      reason,
      target: result?.meta.target,
      mode: result?.meta.mode,
      promptSnippet: rawActiveText.slice(0, 850),
      outputTokens: activeTokenCount,
    });
  };

  const toggleTab = (tab: Exclude<InspectorTab, null>) => {
    setActiveTab((prev) => (prev === tab ? null : tab));
  };

  const glowEnterEase = [0.22, 1, 0.36, 1] as const;
  const glowExitFadeEase = [0.4, 0, 0.2, 1] as const;
  const glowExitGlideEase = [0.32, 0, 0.14, 1] as const;

  const scoreTone = qualityReport ? getScoreTone(qualityReport.overall) : null;

  return (
    <div
      className={`pf-prompt-shell ${wrapperWidthClass}`}
      data-loading={showCardGlow ? 'true' : 'false'}
      data-variant={isChat ? 'chat-card' : 'card'}
    >
      {/* Diffused glow & border rim that smoothly expand and glide off-screen when generation finishes */}
      <AnimatePresence initial={false}>
        {showCardGlow && (
          <motion.div
            key="pf-card-glow-spread"
            aria-hidden="true"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: { duration: prefersReducedMotion ? 0 : 0.52, ease: glowEnterEase },
            }}
            exit={{
              opacity: 0,
              scale: prefersReducedMotion ? 1 : 1.28,
              y: prefersReducedMotion ? 0 : -72,
              transition: {
                opacity: { duration: prefersReducedMotion ? 0 : 1.12, ease: glowExitFadeEase },
                scale: { duration: prefersReducedMotion ? 0 : 1.28, ease: glowExitGlideEase },
                y: { duration: prefersReducedMotion ? 0 : 1.28, ease: glowExitGlideEase },
              },
            }}
            className="pointer-events-none absolute inset-0 z-0"
          >
            <div className="pf-prompt-spread-glow">
              <div className="pf-glow-clip">
                <div className="pf-conic-disc" />
                <div className="pf-conic-disc-mix" />
              </div>
            </div>
          </motion.div>
        )}

        {showCardGlow && (
          <motion.div
            key="pf-card-glow-rim"
            aria-hidden="true"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.992, y: 0 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: { duration: prefersReducedMotion ? 0 : 0.45, ease: glowEnterEase },
            }}
            exit={{
              opacity: 0,
              scale: prefersReducedMotion ? 1 : 1.055,
              y: prefersReducedMotion ? 0 : -26,
              transition: {
                opacity: { duration: prefersReducedMotion ? 0 : 0.94, ease: glowExitFadeEase },
                scale: { duration: prefersReducedMotion ? 0 : 1.08, ease: glowExitGlideEase },
                y: { duration: prefersReducedMotion ? 0 : 1.08, ease: glowExitGlideEase },
              },
            }}
            className="pointer-events-none absolute inset-0 z-[2]"
          >
            <div className="pf-prompt-border-mask">
              <div className="pf-conic-disc" />
              <div className="pf-conic-disc-mix" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isLoadingSkeleton ? (
        <motion.section
          key="pf-loading-skeleton"
          aria-label="Generating optimized prompt"
          aria-busy="true"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: glowEnterEase }}
          className={`relative z-10 w-full ${bubbleRadiusClass} border border-slate-900/[0.08] bg-white/[0.97] p-5 shadow-[0_10px_30px_rgba(15,23,42,0.06)] dark:border-white/[0.08] dark:bg-[#161619]/[0.97] dark:shadow-none`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-[13px] font-medium text-slate-800 dark:text-white/80">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#3b82f6]" />
              </span>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={thinkingQueue[thinkingIdx] ?? 'Concocting…'}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -5 }}
                  transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
                  className="inline-block"
                >
                  {thinkingQueue[thinkingIdx] ?? 'Concocting…'}
                </motion.span>
              </AnimatePresence>
            </span>
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-900/10 bg-slate-900/[0.04] px-3 text-[12.5px] text-slate-700 transition-colors hover:bg-slate-900/[0.09] hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/75 dark:hover:bg-white/[0.1] dark:hover:text-white"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Cancel</span>
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="pf-shimmer-line h-3.5 w-[82%] rounded-lg" />
            <div className="pf-shimmer-line h-3.5 w-[68%] rounded-lg" />
            <div className="pf-shimmer-line h-3.5 w-[91%] rounded-lg" />
            <div className="pf-shimmer-line h-3.5 w-[56%] rounded-lg" />
          </div>
        </motion.section>
      ) : (
        <motion.section
          key="pf-output-body"
          aria-label="Optimized build prompt"
          aria-busy={isStreaming}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12, scale: 0.994 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={
            prefersReducedMotion
              ? { duration: 0.14 }
              : { type: 'spring', stiffness: 340, damping: 30, mass: 0.85 }
          }
          className={`relative z-10 w-full overflow-hidden ${bubbleRadiusClass} border border-slate-900/10 bg-white/[0.97] shadow-[0_10px_32px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-[#161619]/[0.97] dark:shadow-[0_18px_48px_rgba(0,0,0,0.4)]`}
        >
          {/* Top Action & Metrics Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-900/[0.07] px-4.5 py-2.5 sm:px-5 dark:border-white/[0.07]">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-500 dark:text-white/45">
              {isStreaming ? (
                <span className="inline-flex items-center gap-2 text-[12.5px] font-medium text-slate-700 dark:text-white/80">
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-[#3b82f6]" />
                  </span>
                  <span className="relative inline-flex h-4.5 items-center overflow-hidden">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={thinkingQueue[thinkingIdx] ?? 'Synthesizing…'}
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
                        className="inline-block"
                      >
                        {thinkingQueue[thinkingIdx] ?? 'Synthesizing…'}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                </span>
              ) : (
                result && (
                  <>
                    <span className="font-mono font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                      -{formatSavedPercent(displaySavedPct)}% tokens
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{TARGET_LABELS[result.meta.target]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{MODE_LABELS[result.meta.mode]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-700 dark:text-white/65">
                      {activeTokenCount}t
                    </span>
                  </>
                )
              )}
            </div>

            {isStreaming ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onCancel}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-900/10 bg-slate-900/[0.05] px-3 text-[12.5px] font-medium text-slate-900 transition-colors hover:bg-slate-900/[0.1] dark:border-white/10 dark:bg-white/[0.06] dark:text-white/90 dark:hover:bg-white/[0.12]"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop</span>
                </button>
              </div>
            ) : (
              rawActiveText && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Quality Score button */}
                  {qualityReport && scoreTone && (
                    <button
                      type="button"
                      onClick={() => toggleTab('quality')}
                      aria-expanded={activeTab === 'quality'}
                      title="Inspect prompt quality score & one-click gap fixes"
                      className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11.5px] font-medium transition-colors ${
                        activeTab === 'quality'
                          ? scoreTone.badge
                          : 'border-slate-900/[0.09] bg-slate-900/[0.025] text-slate-700 hover:border-slate-900/18 hover:bg-slate-900/[0.06] dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-white/75 dark:hover:border-white/18 dark:hover:bg-white/[0.07]'
                      }`}
                    >
                      <Gauge className={`h-3.5 w-3.5 ${scoreTone.text}`} />
                      <span className={`font-mono font-semibold tabular-nums ${scoreTone.text}`}>
                        {qualityReport.overall}/100
                      </span>
                      {qualityReport.gaps.length > 0 && (
                        <span className="hidden text-[10.5px] opacity-70 sm:inline">
                          · {qualityReport.gaps.length} {qualityReport.gaps.length === 1 ? 'fix' : 'fixes'}
                        </span>
                      )}
                    </button>
                  )}

                  {/* Dynamic Variables toggle */}
                  <button
                    type="button"
                    onClick={() => toggleTab('variables')}
                    aria-expanded={activeTab === 'variables'}
                    title="Manage dynamic {{variables}} placeholders"
                    className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11.5px] font-medium transition-colors ${
                      activeTab === 'variables' || detectedVariables.length > 0
                        ? 'border-[#7c5cff]/30 bg-[#7c5cff]/[0.08] text-[#5b38e6] hover:bg-[#7c5cff]/[0.14] dark:border-[#7c5cff]/35 dark:bg-[#7c5cff]/[0.14] dark:text-[#d0c1ff]'
                        : 'border-slate-900/[0.09] bg-slate-900/[0.025] text-slate-600 hover:border-slate-900/18 hover:bg-slate-900/[0.06] hover:text-slate-950 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-white/65 dark:hover:border-white/18 dark:hover:bg-white/[0.07] dark:hover:text-white'
                    }`}
                  >
                    <Braces className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Vars</span>
                    {detectedVariables.length > 0 && (
                      <span className="font-mono text-[10.5px] tabular-nums">
                        {resolvedOutput.filledCount}/{detectedVariables.length}
                      </span>
                    )}
                  </button>

                  {/* Version History & Diff toggle */}
                  <button
                    type="button"
                    onClick={() => toggleTab('diff')}
                    aria-expanded={activeTab === 'diff'}
                    title="View version history & side-by-side diff"
                    className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11.5px] font-medium transition-colors ${
                      activeTab === 'diff'
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-[#7c5cff] dark:bg-[#7c5cff] dark:text-white'
                        : 'border-slate-900/[0.09] bg-slate-900/[0.025] text-slate-600 hover:border-slate-900/18 hover:bg-slate-900/[0.06] hover:text-slate-950 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-white/65 dark:hover:border-white/18 dark:hover:bg-white/[0.07] dark:hover:text-white'
                    }`}
                  >
                    <GitCompareArrows className="h-3.5 w-3.5" />
                    <span className="font-mono text-[11px] tabular-nums">
                      v{Math.max(1, versions.length)}
                    </span>
                    {versions.length >= 2 && (
                      <span className="hidden text-[10.5px] opacity-80 sm:inline">Diff</span>
                    )}
                  </button>
                </div>
              )
            )}
          </div>

          {/* Slim one-click gap fix quick bar when gaps exist and drawer is closed */}
          {!isStreaming &&
            qualityReport &&
            qualityReport.gaps.length > 0 &&
            activeTab === null && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-900/[0.05] bg-slate-900/[0.015] px-4.5 py-2 sm:px-5 dark:border-white/[0.05] dark:bg-white/[0.015]">
                <span className="mr-0.5 text-[11px] font-medium text-slate-500 dark:text-white/45">
                  Quick add:
                </span>
                {qualityReport.gaps.slice(0, 3).map((gap) => (
                  <button
                    key={gap.id}
                    type="button"
                    onClick={() => handleApplyGapFix(gap)}
                    title={gap.description}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-900/10 bg-white/90 px-2 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-[#7c5cff]/40 hover:bg-[#7c5cff]/[0.07] hover:text-[#5b38e6] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/75 dark:hover:border-[#7c5cff]/45 dark:hover:bg-[#7c5cff]/[0.14] dark:hover:text-[#d0c1ff]"
                  >
                    <Plus className="h-2.5 w-2.5 text-[#6d4aff] dark:text-[#a892ff]" />
                    <span>{gap.shortLabel}</span>
                  </button>
                ))}
                {qualityReport.gaps.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('quality')}
                    className="px-1.5 text-[11px] font-medium text-[#5b38e6] hover:underline dark:text-[#b49dff]"
                  >
                    +{qualityReport.gaps.length - 3} more
                  </button>
                )}
              </div>
            )}

          {/* Expandable Inspector Panels (Quality Audit | Version Diff | Dynamic Variables) */}
          <AnimatePresence initial={false} mode="wait">
            {!isStreaming && activeTab === 'quality' && qualityReport && (
              <PromptQualityPanel
                key="panel-quality"
                report={qualityReport}
                onApplyFix={handleApplyGapFix}
                onApplyAllFixes={handleApplyAllGapFixes}
                onClose={() => setActiveTab(null)}
              />
            )}

            {!isStreaming && activeTab === 'diff' && (
              <PromptVersionDiff
                key="panel-diff"
                versions={versions}
                activePrompt={rawActiveText}
                onRestoreVersion={handleRestoreVersion}
                onClose={() => setActiveTab(null)}
              />
            )}

            {!isStreaming && activeTab === 'variables' && (
              <DynamicVariablesPanel
                key="panel-variables"
                detectedVariables={detectedVariables}
                values={varValues}
                onChangeValue={handleVarValueChange}
                onClearValues={handleClearVarValues}
                onInsertVariable={handleInsertVariable}
                onClose={() => setActiveTab(null)}
              />
            )}
          </AnimatePresence>

          {/* Live Monospace Prompt Block OR Inline Editor */}
          <div className="relative px-4.5 py-4.5 sm:px-5.5 sm:py-5">
            {isEditingPrompt ? (
              <div className="space-y-2.5">
                <textarea
                  ref={editTextareaRef}
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setIsEditingPrompt(false);
                    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      handleSaveInlineEdit();
                    }
                  }}
                  aria-label="Edit generated prompt"
                  className="w-full resize-none rounded-xl border border-[#7c5cff]/40 bg-slate-50/90 p-3 font-mono text-[13px] leading-[1.68] text-slate-900 outline-none focus:border-[#7c5cff] dark:bg-[#111114] dark:text-white/92"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] text-slate-500 dark:text-white/45">
                    Tip: Type <code className="font-mono text-[#5b38e6] dark:text-[#c4b5fd]">{'{{variable}}'}</code> anywhere to create dynamic placeholders.
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsEditingPrompt(false)}
                      className="inline-flex h-8 items-center rounded-xl border border-slate-900/12 bg-slate-900/[0.04] px-3 text-[12px] font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.09] dark:border-white/12 dark:bg-white/[0.05] dark:text-white/75 dark:hover:bg-white/[0.1]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveInlineEdit}
                      disabled={!editDraft.trim()}
                      className="inline-flex h-8 items-center gap-1 rounded-xl bg-slate-900 px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-45 dark:bg-[#7c5cff] dark:hover:bg-[#6d4aff]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Save v{versions.length + 1}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div
                  className={`transition-[max-height] duration-300 ease-out ${
                    shrunk && !isStreaming ? 'max-h-[148px] overflow-hidden' : 'max-h-none'
                  }`}
                >
                  <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[13.5px] leading-[1.72] text-slate-800 dark:text-white/88">
                    {lines.map((line, index) => {
                      const trimmedLine = line.trim();
                      const isHeader =
                        /^[A-Z][A-Z0-9 ,&/-]{2,42}:/.test(trimmedLine) ||
                        /^[A-Z][A-Za-z0-9 ,&/—–-]{2,54}:$/.test(trimmedLine);
                      const isLast = index === lines.length - 1;
                      return (
                        <span
                          key={`line-${index}`}
                          className={`block min-h-[1.2em] ${
                            isHeader
                              ? 'font-semibold text-slate-950 dark:font-medium dark:text-white'
                              : 'text-slate-700 dark:text-white/80'
                          }`}
                        >
                          {isStreaming
                            ? line || '\u00A0'
                            : renderLineWithVariables(line, varValues, () =>
                                setActiveTab('variables')
                              )}
                          {isStreaming && isLast && (
                            <span
                              aria-hidden="true"
                              className="ml-0.5 inline-block h-[15px] w-[2px] animate-pulse rounded-full bg-[#7c5cff] align-middle"
                            />
                          )}
                        </span>
                      );
                    })}
                  </pre>
                </div>

                {shrunk && !isStreaming && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-center bg-gradient-to-t from-white/[0.98] via-white/80 to-transparent pb-2.5 dark:from-[#161619]/[0.98] dark:via-[#161619]/80">
                    <button
                      type="button"
                      onClick={() => setShrunk(false)}
                      className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-slate-900/10 bg-white/95 px-2.5 py-1 text-[11.5px] font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 hover:text-slate-950 dark:border-white/12 dark:bg-[#1e1e24]/95 dark:text-white/75 dark:hover:bg-[#272730] dark:hover:text-white"
                    >
                      <ChevronDown className="h-3 w-3" />
                      <span>Expand full response</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Bottom-left icon action bar once generation finishes */}
          {!isStreaming && rawActiveText && (
            <div className="border-t border-slate-900/[0.06] dark:border-white/[0.06]">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 sm:px-4.5">
                <div className="flex items-center gap-1">
                  {/* Like */}
                  <button
                    type="button"
                    onClick={() => handleReaction('like')}
                    aria-label={reaction === 'like' ? 'Remove like' : 'Like prompt'}
                    aria-pressed={reaction === 'like'}
                    title={reaction === 'like' ? 'Liked' : 'Like'}
                    className={`group relative inline-flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                      reaction === 'like'
                        ? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400'
                        : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white'
                    }`}
                  >
                    <ThumbsUp className={`h-4 w-4 ${reaction === 'like' ? 'fill-current' : ''}`} />
                    <span className="pointer-events-none absolute bottom-full left-0 mb-1.5 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                      {reaction === 'like' ? 'Liked' : 'Like'}
                    </span>
                  </button>

                  {/* Dislike */}
                  <button
                    type="button"
                    onClick={() => handleReaction('dislike')}
                    aria-label={reaction === 'dislike' ? 'Remove dislike' : 'Dislike prompt'}
                    aria-pressed={reaction === 'dislike'}
                    title={reaction === 'dislike' ? 'Disliked' : 'Dislike'}
                    className={`group relative inline-flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                      reaction === 'dislike'
                        ? 'bg-rose-500/12 text-rose-600 dark:bg-rose-500/18 dark:text-rose-400'
                        : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white'
                    }`}
                  >
                    <ThumbsDown
                      className={`h-4 w-4 ${reaction === 'dislike' ? 'fill-current' : ''}`}
                    />
                    <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                      {reaction === 'dislike' ? 'Disliked' : 'Dislike'}
                    </span>
                  </button>

                  {/* Copy (substitutes filled dynamic variables) */}
                  <button
                    type="button"
                    onClick={handleCopy}
                    aria-label={copied ? 'Prompt copied' : 'Copy prompt'}
                    title={
                      resolvedOutput.filledCount > 0
                        ? `Copy with ${resolvedOutput.filledCount} filled variables`
                        : 'Copy'
                    }
                    className={`group relative inline-flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                      copied
                        ? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400'
                        : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white'
                    }`}
                  >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                      {copied ? 'Copied' : resolvedOutput.filledCount > 0 ? 'Copy filled' : 'Copy'}
                    </span>
                  </button>

                  {/* Inline Edit */}
                  <button
                    type="button"
                    onClick={handleStartEdit}
                    aria-label="Edit prompt inline"
                    aria-pressed={isEditingPrompt}
                    title="Edit prompt (saves new version)"
                    className={`group relative inline-flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                      isEditingPrompt
                        ? 'bg-[#7c5cff]/14 text-[#6d4aff] dark:bg-[#7c5cff]/20 dark:text-[#a78bfa]'
                        : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                      Edit
                    </span>
                  </button>

                  {/* Regenerate */}
                  <button
                    type="button"
                    onClick={onRegenerate}
                    aria-label="Regenerate prompt"
                    title="Regenerate"
                    className="group relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-all duration-150 hover:bg-slate-900/[0.06] hover:text-slate-900 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                      Regenerate
                    </span>
                  </button>

                  {/* Compress tokens (actual token-shortening version) */}
                  {onShorten && (
                    <button
                      type="button"
                      onClick={() => onShorten(rawActiveText)}
                      aria-label="Shorten prompt tokens"
                      title="Shorten prompt tokens (saves new version)"
                      className="group relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-all duration-150 hover:bg-slate-900/[0.06] hover:text-slate-900 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                        Shorten tokens
                      </span>
                    </button>
                  )}

                  {/* Save (saves template with {{variables}} intact) */}
                  <button
                    type="button"
                    onClick={() => onToggleSave(rawActiveText)}
                    aria-label={isSaved ? 'Remove from saved' : 'Save prompt'}
                    aria-pressed={isSaved}
                    title={isSaved ? 'Saved' : 'Save'}
                    className={`group relative inline-flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                      isSaved
                        ? 'bg-[#7c5cff]/14 text-[#6d4aff] dark:bg-[#7c5cff]/20 dark:text-[#a78bfa]'
                        : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white'
                    }`}
                  >
                    {isSaved ? (
                      <BookmarkCheck className="h-4 w-4" />
                    ) : (
                      <Bookmark className="h-4 w-4" />
                    )}
                    <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                      {isSaved ? 'Saved' : 'Save'}
                    </span>
                  </button>

                  {/* Collapse / Expand response view */}
                  <button
                    type="button"
                    onClick={() => setShrunk((prev) => !prev)}
                    aria-label={shrunk ? 'Expand response' : 'Collapse response'}
                    aria-pressed={shrunk}
                    title={shrunk ? 'Expand response' : 'Collapse view'}
                    className={`group relative inline-flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                      shrunk
                        ? 'bg-[#7c5cff]/14 text-[#6d4aff] dark:bg-[#7c5cff]/20 dark:text-[#a78bfa]'
                        : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white'
                    }`}
                  >
                    {shrunk ? (
                      <Maximize2 className="h-4 w-4" />
                    ) : (
                      <Minimize2 className="h-4 w-4" />
                    )}
                    <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                      {shrunk ? 'Expand' : 'Collapse'}
                    </span>
                  </button>

                  {/* Share */}
                  <button
                    type="button"
                    onClick={handleShare}
                    aria-label={shared ? 'Prompt shared' : 'Share prompt'}
                    title={shared ? 'Shared' : 'Share'}
                    className={`group relative inline-flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                      shared
                        ? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400'
                        : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white'
                    }`}
                  >
                    {shared ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                    <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                      {shared ? 'Shared' : 'Share'}
                    </span>
                  </button>

                  {/* Smart Export Presets (substitutes filled dynamic variables) */}
                  <ExportMenuButton
                    variant="icon"
                    align="left"
                    direction="up"
                    payload={{
                      title: exportTitle,
                      idea: exportIdea,
                      prompt: exportableText,
                      target: result?.meta.target,
                      mode: result?.meta.mode,
                      tokens: result?.tokens,
                      folder: exportFolder,
                      tags: exportTags,
                    }}
                    onCopyFormatted={(text, toastMsg) => onCopy(text, toastMsg)}
                    onNotify={onNotify}
                  />
                </div>

                {resolvedOutput.filledCount > 0 && (
                  <span className="hidden text-[11px] font-medium text-emerald-700 sm:inline dark:text-emerald-400">
                    {resolvedOutput.filledCount} {resolvedOutput.filledCount === 1 ? 'var' : 'vars'} active on copy
                  </span>
                )}
              </div>

              {/* Optional 1-click feedback reason strip when user clicks Dislike to train future prompts */}
              <AnimatePresence initial={false}>
                {showDislikeReasons && (
                  <motion.div
                    key="dislike-feedback-bar"
                    initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{
                      duration: prefersReducedMotion ? 0 : 0.2,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="overflow-hidden border-t border-slate-900/[0.05] bg-slate-900/[0.02] dark:border-white/[0.05] dark:bg-white/[0.02]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-[11.5px] text-slate-500 dark:text-white/45">
                          Help improve next time:
                        </span>
                        {DISLIKE_REASONS.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectDislikeReason(item.id)}
                            className={`rounded-md border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                              selectedReason === item.id
                                ? 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                                : 'border-slate-900/10 bg-white/80 text-slate-600 hover:border-slate-900/20 hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/65 dark:hover:border-white/20 dark:hover:text-white'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDislikeReasons(false)}
                        aria-label="Dismiss feedback options"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-700 dark:text-white/40 dark:hover:bg-white/[0.08] dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </motion.section>
      )}
    </div>
  );
};
