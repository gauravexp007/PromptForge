import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Check,
  Columns2,
  Copy,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Trophy,
} from 'lucide-react';
import {
  ALL_ON_PLAYGROUND_TOGGLES,
  buildConstraintContextDirectives,
  LEAN_PLAYGROUND_TOGGLES,
} from '../data/playgroundConstraints';
import { MODE_LABELS, TARGET_LABELS, TARGET_OPTIONS } from '../data/uiConfig';
import { useGeneratePrompt } from '../hooks/useGeneratePrompt';
import type {
  ContextAttachment,
  GeneratePromptResponse,
  ModeKey,
  PlaygroundToggles,
  TargetKey,
} from '../types/prompt';
import { formatSavedPercent } from '../utils/time';
import { ExportMenuButton } from './ExportMenuButton';
import {
  AnimatedNumber,
  MOTION_EASE_IN,
  MOTION_EASE_OUT,
  SPRING_GENTLE,
  SPRING_TACTILE,
  SpotlightCard,
} from './MotionPrimitives';

interface VariantConfig {
  target: TargetKey;
  mode: ModeKey;
  toggles: PlaygroundToggles;
}

interface ComparePreset {
  id: string;
  label: string;
  desc: string;
  apply: (currentTarget: TargetKey) => { a: VariantConfig; b: VariantConfig };
}

const ALL_ON_TOGGLES: PlaygroundToggles = { ...ALL_ON_PLAYGROUND_TOGGLES };

const LEAN_TOGGLES: PlaygroundToggles = { ...LEAN_PLAYGROUND_TOGGLES };

const COMPARE_PRESETS: ReadonlyArray<ComparePreset> = [
  {
    id: 'concise-vs-detailed',
    label: 'Concise vs. Full-Spec',
    desc: 'Token-lean vs. exhaustive architecture',
    apply: (t) => ({
      a: { target: t, mode: 'concise', toggles: { ...LEAN_TOGGLES } },
      b: { target: t, mode: 'detailed', toggles: { ...ALL_ON_TOGGLES } },
    }),
  },
  {
    id: 'web-vs-mobile',
    label: 'Web vs. Mobile',
    desc: 'Compare browser vs. native app specs',
    apply: () => ({
      a: { target: 'web', mode: 'balanced', toggles: { ...ALL_ON_TOGGLES } },
      b: { target: 'mobile', mode: 'balanced', toggles: { ...ALL_ON_TOGGLES } },
    }),
  },
  {
    id: 'saas-vs-agent',
    label: 'SaaS vs. AI Agent',
    desc: 'Compare product workflow vs. agentic spec',
    apply: () => ({
      a: { target: 'saas', mode: 'detailed', toggles: { ...ALL_ON_TOGGLES } },
      b: { target: 'agent', mode: 'detailed', toggles: { ...ALL_ON_TOGGLES } },
    }),
  },
  {
    id: 'lean-vs-strict',
    label: 'Minimal vs. Strict Clauses',
    desc: 'Same mode, contrasting guardrails',
    apply: (t) => ({
      a: { target: t, mode: 'balanced', toggles: { ...LEAN_TOGGLES } },
      b: { target: t, mode: 'balanced', toggles: { ...ALL_ON_TOGGLES } },
    }),
  },
];

const SHORT_TOGGLES: ReadonlyArray<{ key: keyof PlaygroundToggles; label: string }> = [
  { key: 'includeTechStack', label: 'Stack' },
  { key: 'strictTypes', label: 'Types' },
  { key: 'responsiveSpec', label: 'Responsive' },
  { key: 'edgeStates', label: 'UI States' },
  { key: 'accessibilityAA', label: 'A11y' },
  { key: 'securityHardening', label: 'Security' },
  { key: 'unitTests', label: 'Tests' },
  { key: 'zeroBoilerplate', label: 'No fluff' },
];

const MODE_KEYS: ReadonlyArray<ModeKey> = ['concise', 'balanced', 'detailed'];

function buildVariantContextSummary(
  attachments: ContextAttachment[],
  toggles: PlaygroundToggles
): string | undefined {
  const parts: string[] = [];
  if (attachments.length > 0) {
    parts.push(attachments.map((a) => `${a.name}: ${a.summary}`).join('; '));
  }
  const constraintBlock = buildConstraintContextDirectives(toggles);
  if (constraintBlock) {
    parts.push(constraintBlock);
  }
  return parts.length > 0 ? parts.join(' | ').slice(0, 1980) : undefined;
}

function estimateLiveTokens(text: string, exactResult: GeneratePromptResponse | null): number {
  if (exactResult) return exactResult.tokens.output;
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

interface PlaygroundCompareProps {
  idea: string;
  onIdeaChange: (val: string) => void;
  defaultTarget: TargetKey;
  attachments: ContextAttachment[];
  savedPromptIds: Set<string>;
  onCopy: (text: string, toastMessage?: string) => void;
  onNotify: (message: string) => void;
  onToggleSavePrompt: (item: {
    id: string;
    idea: string;
    prompt: string;
    target: TargetKey;
    mode: ModeKey;
  }) => void;
  onRefreshHistory: () => void;
  onCanGenerate?: (count?: number) => boolean;
  onConsumeGuestPrompt?: () => void;
  onPromptGenerated?: (result: GeneratePromptResponse, idea: string) => void;
  onPromoteWinner?: (result: GeneratePromptResponse, idea: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

export const PlaygroundCompare: React.FC<PlaygroundCompareProps> = ({
  idea,
  onIdeaChange,
  defaultTarget,
  attachments,
  savedPromptIds,
  onCopy,
  onNotify,
  onToggleSavePrompt,
  onRefreshHistory,
  onCanGenerate,
  onConsumeGuestPrompt,
  onPromptGenerated,
  onPromoteWinner,
  onBusyChange,
}) => {
  const prefersReducedMotion = useReducedMotion();

  const [configA, setConfigA] = useState<VariantConfig>(() => ({
    target: defaultTarget,
    mode: 'concise',
    toggles: { ...LEAN_TOGGLES },
  }));
  const [configB, setConfigB] = useState<VariantConfig>(() => ({
    target: defaultTarget,
    mode: 'detailed',
    toggles: { ...ALL_ON_TOGGLES },
  }));
  const [activePresetId, setActivePresetId] = useState<string>('concise-vs-detailed');
  const [winner, setWinner] = useState<'A' | 'B' | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [copiedVariant, setCopiedVariant] = useState<'A' | 'B' | null>(null);

  const genA = useGeneratePrompt({
    onSuccess: (res) => {
      onConsumeGuestPrompt?.();
      onPromptGenerated?.(res, idea.trim() || 'Compared prompt A');
      onRefreshHistory();
    },
  });
  const genB = useGeneratePrompt({
    onSuccess: (res) => {
      onConsumeGuestPrompt?.();
      onPromptGenerated?.(res, idea.trim() || 'Compared prompt B');
      onRefreshHistory();
    },
  });

  const isEitherBusy = genA.isBusy || genB.isBusy;
  const hasAnyOutput = genA.status !== 'idle' || genB.status !== 'idle';

  useEffect(() => {
    onBusyChange?.(isEitherBusy);
    return () => onBusyChange?.(false);
  }, [isEitherBusy, onBusyChange]);

  const handleApplyPreset = (preset: ComparePreset) => {
    const next = preset.apply(defaultTarget);
    setConfigA(next.a);
    setConfigB(next.b);
    setActivePresetId(preset.id);
    setWinner(null);
  };

  const handleRunCompare = useCallback(() => {
    const trimmed = idea.trim();
    if (!trimmed) {
      setValidationError('Describe your app or prompt idea before running an A/B comparison.');
      return;
    }
    if (trimmed.length > 4000) {
      setValidationError('Idea exceeds the 4,000 character limit.');
      return;
    }

    if (onCanGenerate && !onCanGenerate(2)) {
      return;
    }

    setValidationError(null);
    setWinner(null);

    void genA.generate({
      idea: trimmed,
      target: configA.target,
      mode: configA.mode,
      contextSummary: buildVariantContextSummary(attachments, configA.toggles),
    });

    void genB.generate({
      idea: trimmed,
      target: configB.target,
      mode: configB.mode,
      contextSummary: buildVariantContextSummary(attachments, configB.toggles),
    });
  }, [idea, configA, configB, attachments, genA, genB, onCanGenerate]);

  const handleCancelBoth = useCallback(() => {
    genA.cancel();
    genB.cancel();
  }, [genA, genB]);

  const tokensA = estimateLiveTokens(genA.streamedText, genA.result);
  const tokensB = estimateLiveTokens(genB.streamedText, genB.result);

  const comparisonStats = useMemo(() => {
    if (tokensA === 0 && tokensB === 0) return null;
    const total = Math.max(1, tokensA + tokensB);
    const ratioA = Math.round((tokensA / total) * 100);
    const ratioB = 100 - ratioA;
    const diff = Math.abs(tokensA - tokensB);
    const maxTokens = Math.max(tokensA, tokensB, 1);
    const pctLeaner = Math.round((diff / maxTokens) * 100);
    const leanerSide: 'A' | 'B' | 'tie' =
      tokensA === tokensB ? 'tie' : tokensA < tokensB ? 'A' : 'B';

    return {
      ratioA,
      ratioB,
      diff,
      pctLeaner,
      leanerSide,
    };
  }, [tokensA, tokensB]);

  const renderConfigCard = (
    label: 'A' | 'B',
    config: VariantConfig,
    setConfig: React.Dispatch<React.SetStateAction<VariantConfig>>
  ) => {
    const accentBadge =
      label === 'A'
        ? 'bg-sky-500/12 text-sky-700 border-sky-500/25 dark:bg-sky-500/18 dark:text-sky-300 dark:border-sky-400/25'
        : 'bg-[#7c5cff]/12 text-[#5b38e6] border-[#7c5cff]/25 dark:bg-[#7c5cff]/20 dark:text-[#c4b5fd] dark:border-[#7c5cff]/30';

    return (
      <motion.div
        initial={
          prefersReducedMotion
            ? false
            : { opacity: 0, x: label === 'A' ? -10 : 10, y: 6 }
        }
        animate={{
          opacity: 1,
          x: 0,
          y: 0,
          transition: {
            duration: 0.28,
            delay: label === 'A' ? 0.08 : 0.13,
            ease: MOTION_EASE_OUT,
          },
        }}
      >
        <SpotlightCard
          hoverLift={false}
          className="rounded-[20px] border border-slate-900/[0.08] bg-white/[0.96] p-4 shadow-[0_6px_20px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-900/14 dark:border-white/[0.08] dark:bg-[#161618]/[0.95] dark:shadow-none dark:hover:border-white/[0.14]"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-6 items-center rounded-md border px-2 font-mono text-[11.5px] font-semibold ${accentBadge}`}
              >
                Variant {label}
              </span>
              <span className="text-[12px] text-slate-500 dark:text-white/45">
                {TARGET_LABELS[config.target]} · {MODE_LABELS[config.mode]}
              </span>
            </div>

            <select
              aria-label={`Variant ${label} target tool`}
              value={config.target}
              onChange={(e) => {
                setActivePresetId('');
                setConfig((prev) => ({ ...prev, target: e.target.value as TargetKey }));
              }}
              className="h-8 rounded-lg border border-slate-900/12 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-800 outline-none transition-colors hover:border-slate-900/22 focus:border-[#7c5cff] dark:border-white/12 dark:bg-[#1e1e23] dark:text-white/90"
            >
              {TARGET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Mode selector with smooth sliding spring pill */}
          <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl border border-slate-900/[0.07] bg-slate-100/80 p-1 dark:border-white/[0.07] dark:bg-white/[0.03]">
            {MODE_KEYS.map((m) => {
              const active = config.mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setActivePresetId('');
                    setConfig((prev) => ({ ...prev, mode: m }));
                  }}
                  className={`relative h-7.5 rounded-lg text-[12px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-white/55 dark:hover:text-white/90'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={`pf-compare-mode-${label}`}
                      transition={prefersReducedMotion ? { duration: 0 } : SPRING_TACTILE}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-lg bg-slate-900 shadow-xs dark:bg-white/[0.16]"
                    />
                  )}
                  <span className="relative z-10">{MODE_LABELS[m]}</span>
                </button>
              );
            })}
          </div>

          {/* Structural toggles */}
          <div className="flex flex-wrap gap-1.5">
            {SHORT_TOGGLES.map((t) => {
              const on = config.toggles[t.key];
              return (
                <motion.button
                  key={t.key}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                  onClick={() => {
                    setActivePresetId('');
                    setConfig((prev) => ({
                      ...prev,
                      toggles: { ...prev.toggles, [t.key]: !prev.toggles[t.key] },
                    }));
                  }}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors duration-200 ${
                    on
                      ? 'border-[#7c5cff]/40 bg-[#7c5cff]/[0.09] text-slate-900 dark:border-[#7c5cff]/45 dark:bg-[#7c5cff]/[0.14] dark:text-white'
                      : 'border-slate-900/[0.08] bg-transparent text-slate-500 hover:border-slate-900/18 hover:text-slate-800 dark:border-white/[0.08] dark:text-white/45 dark:hover:border-white/18 dark:hover:text-white/80'
                  }`}
                >
                  <motion.span
                    aria-hidden="true"
                    animate={prefersReducedMotion ? undefined : { scale: on ? 1.15 : 0.85 }}
                    transition={SPRING_TACTILE}
                    className={`h-1.5 w-1.5 rounded-full transition-colors duration-200 ${
                      on ? 'bg-[#7c5cff]' : 'bg-slate-300 dark:bg-white/20'
                    }`}
                  />
                  <span>{t.label}</span>
                </motion.button>
              );
            })}
          </div>
        </SpotlightCard>
      </motion.div>
    );
  };

  const renderResultCard = (
    label: 'A' | 'B',
    config: VariantConfig,
    gen: ReturnType<typeof useGeneratePrompt>,
    tokenCount: number
  ) => {
    const isSelectedWinner = winner === label;
    const isSaved = gen.result ? savedPromptIds.has(gen.result.id) : false;
    const displayText = gen.streamedText || gen.result?.prompt || '';
    const words = countWords(displayText);
    const accentDot = label === 'A' ? 'bg-sky-500' : 'bg-[#7c5cff]';

    return (
      <motion.section
        layout={!prefersReducedMotion}
        initial={
          prefersReducedMotion
            ? false
            : { opacity: 0, y: 14, x: label === 'A' ? -8 : 8, scale: 0.99 }
        }
        animate={{
          opacity: 1,
          y: 0,
          x: 0,
          scale: 1,
          transition: {
            duration: 0.3,
            delay: label === 'A' ? 0 : 0.06,
            ease: MOTION_EASE_OUT,
          },
        }}
        className={`flex min-w-0 flex-col rounded-[22px] border bg-white/[0.97] shadow-[0_10px_28px_rgba(15,23,42,0.05)] transition-all duration-200 dark:bg-[#161619]/[0.97] dark:shadow-none ${
          isSelectedWinner
            ? 'border-emerald-500/55 ring-1 ring-emerald-500/25 dark:border-emerald-400/50 dark:ring-emerald-400/20'
            : 'border-slate-900/[0.09] dark:border-white/[0.09]'
        }`}
      >
        {/* Card Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-900/[0.07] px-4 py-3 dark:border-white/[0.07]">
          <div className="flex min-w-0 items-center gap-2 text-[12px]">
            <span className={`h-2 w-2 shrink-0 rounded-full ${accentDot}`} aria-hidden="true" />
            <span className="font-semibold text-slate-900 dark:text-white/95">
              Variant {label}
            </span>
            <span className="text-slate-400 dark:text-white/30" aria-hidden="true">
              ·
            </span>
            <span className="truncate text-slate-600 dark:text-white/60">
              {TARGET_LABELS[gen.result?.meta.target ?? config.target]} ·{' '}
              {MODE_LABELS[gen.result?.meta.mode ?? config.mode]}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2 font-mono text-[11.5px] tabular-nums">
            {tokenCount > 0 && (
              <span className="font-medium text-slate-800 dark:text-white/85">
                <AnimatedNumber value={tokenCount} suffix="t" />
              </span>
            )}
            {gen.result && (
              <span className="text-emerald-700 dark:text-emerald-400">
                -{formatSavedPercent(gen.result.tokens.savedPercent)}%
              </span>
            )}
            <AnimatePresence>
              {isSelectedWinner && (
                <motion.span
                  key="picked-badge"
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.82 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={SPRING_TACTILE}
                  className="inline-flex items-center gap-1 font-sans text-[11.5px] font-medium text-emerald-700 dark:text-emerald-400"
                >
                  <Trophy className="h-3 w-3" />
                  <span>Picked</span>
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 p-4">
          {gen.status === 'error' && gen.error ? (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-red-500/25 bg-red-500/[0.06] p-4 text-[13px] text-red-800 dark:text-red-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>{gen.error.message}</span>
              </div>
              <button
                type="button"
                onClick={() => void gen.retry()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 text-[12px] font-medium text-red-800 hover:bg-red-500/20 dark:text-red-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry Variant {label}</span>
              </button>
            </div>
          ) : gen.status === 'loading' ? (
            <div className="space-y-2.5 py-2">
              <div className="pf-shimmer-line h-3.5 w-[78%] rounded-md" />
              <div className="pf-shimmer-line h-3.5 w-[92%] rounded-md" />
              <div className="pf-shimmer-line h-3.5 w-[64%] rounded-md" />
              <div className="pf-shimmer-line h-3.5 w-[86%] rounded-md" />
            </div>
          ) : (
            <pre className="max-h-[420px] overflow-y-auto font-mono text-[12.5px] leading-[1.65] text-slate-800 whitespace-pre-wrap break-words dark:text-white/85">
              {displayText}
              {gen.isStreaming && (
                <span
                  aria-hidden="true"
                  className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-[#7c5cff] align-middle"
                />
              )}
            </pre>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/[0.06] px-4 py-2.5 dark:border-white/[0.06]">
          <div className="flex items-center gap-1 text-[11.5px] text-slate-500 dark:text-white/40">
            {gen.isBusy ? (
              <button
                type="button"
                onClick={gen.cancel}
                className="inline-flex h-7.5 items-center gap-1.5 rounded-lg border border-slate-900/10 bg-slate-900/[0.04] px-2.5 text-[12px] font-medium text-slate-800 hover:bg-slate-900/[0.08] dark:border-white/10 dark:bg-white/[0.05] dark:text-white/85"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              displayText && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onCopy(displayText, `Variant ${label} copied to clipboard`);
                      setCopiedVariant(label);
                      window.setTimeout(
                        () => setCopiedVariant((prev) => (prev === label ? null : prev)),
                        1500
                      );
                    }}
                    aria-label={`Copy Variant ${label}`}
                    title="Copy"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-900 active:scale-[0.93] dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    {copiedVariant === label ? (
                      <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>

                  <ExportMenuButton
                    variant="icon"
                    align="left"
                    direction="up"
                    payload={{
                      title: `${idea.trim().slice(0, 56)} (Variant ${label})`,
                      idea: idea.trim(),
                      prompt: displayText,
                      target: gen.result?.meta.target ?? config.target,
                      mode: gen.result?.meta.mode ?? config.mode,
                      tokens: gen.result?.tokens,
                    }}
                    onCopyFormatted={(text, toastMsg) => onCopy(text, toastMsg)}
                    onNotify={onNotify}
                  />

                  {gen.result && (
                    <button
                      type="button"
                      onClick={() =>
                        onToggleSavePrompt({
                          id: gen.result!.id,
                          idea: idea.trim() || `Variant ${label}`,
                          prompt: gen.result!.prompt,
                          target: gen.result!.meta.target,
                          mode: gen.result!.meta.mode,
                        })
                      }
                      aria-label={isSaved ? 'Remove from saved' : `Save Variant ${label}`}
                      title={isSaved ? 'Saved' : 'Save'}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors active:scale-[0.93] ${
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
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (onCanGenerate && !onCanGenerate(1)) return;
                      const trimmed = idea.trim();
                      if (trimmed) {
                        setWinner((prev) => (prev === label ? null : prev));
                        void gen.generate({
                          idea: trimmed,
                          target: config.target,
                          mode: config.mode,
                          contextSummary: buildVariantContextSummary(attachments, config.toggles),
                        });
                      } else {
                        void gen.retry();
                      }
                    }}
                    aria-label={`Regenerate Variant ${label}`}
                    title="Re-run variant with current settings"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-900 active:scale-[0.93] dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>

                  <span className="ml-1 hidden font-mono tabular-nums text-slate-400 sm:inline dark:text-white/35">
                    {words}w
                  </span>
                </>
              )
            )}
          </div>

          {!gen.isBusy && gen.result && (
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { y: -1 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              onClick={() => {
                setWinner(label);
                onNotify(`Picked Variant ${label} (${gen.result!.tokens.output}t)`);
                if (onPromoteWinner && isSelectedWinner) {
                  onPromoteWinner(gen.result!, idea.trim());
                }
              }}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                isSelectedWinner
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400'
                  : 'border border-slate-900/12 bg-slate-900/[0.04] text-slate-800 hover:bg-slate-900 hover:text-white dark:border-white/12 dark:bg-white/[0.06] dark:text-white/90 dark:hover:bg-white dark:hover:text-slate-950'
              }`}
            >
              {isSelectedWinner ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>{onPromoteWinner ? 'Open in chat' : 'Picked winner'}</span>
                </>
              ) : (
                <>
                  <Trophy className="h-3.5 w-3.5" />
                  <span>Pick Variant {label}</span>
                </>
              )}
            </motion.button>
          )}
        </div>
      </motion.section>
    );
  };

  return (
    <div className="flex w-full max-w-[1000px] flex-col gap-5">
      {/* Quick A/B Presets with smooth sliding active pill */}
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
        className="flex flex-wrap items-center gap-2"
      >
        <span className="mr-1 inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-500 dark:text-white/45">
          <Columns2 className="h-3.5 w-3.5 text-[#6d4aff] dark:text-[#a78bfa]" />
          <span>Split presets:</span>
        </span>
        {COMPARE_PRESETS.map((preset) => {
          const active = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleApplyPreset(preset)}
              title={preset.desc}
              className={`relative h-8 rounded-full px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'text-white'
                  : 'border border-slate-900/10 bg-white/80 text-slate-700 hover:border-slate-900/20 hover:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white/70 dark:hover:bg-white/[0.08] dark:hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="pf-compare-preset-pill"
                  transition={prefersReducedMotion ? { duration: 0 } : SPRING_TACTILE}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-slate-900 shadow-xs dark:bg-white/[0.16]"
                />
              )}
              <span className="relative z-10">{preset.label}</span>
            </button>
          );
        })}
      </motion.div>

      {/* Shared Idea Composer */}
      <motion.div
        data-theme-section="textbox"
        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.26, delay: 0.04, ease: MOTION_EASE_OUT }}
        className="rounded-[24px] border border-slate-900/[0.1] bg-white/[0.97] p-4 shadow-[0_8px_28px_rgba(15,23,42,0.05)] transition-all duration-200 focus-within:border-[#7c5cff]/45 focus-within:shadow-[0_10px_32px_rgba(124,92,255,0.09)] dark:border-white/[0.1] dark:bg-[#161619]/[0.96] dark:shadow-none dark:focus-within:border-[#7c5cff]/45"
      >
        <textarea
          rows={3}
          value={idea}
          onChange={(e) => {
            onIdeaChange(e.target.value);
            if (validationError) setValidationError(null);
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              if (!isEitherBusy) handleRunCompare();
            }
          }}
          placeholder="Describe the app, workflow, or prompt you want to benchmark side by side…"
          aria-label="Prompt idea for A/B split comparison"
          className="w-full resize-none bg-transparent text-[14.5px] leading-relaxed text-slate-900 placeholder:text-slate-400 outline-none dark:text-white/92 dark:placeholder:text-white/38"
        />

        <AnimatePresence>
          {validationError && (
            <motion.div
              key="compare-validation-err"
              initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="mt-2 flex items-center gap-1.5 text-[12px] text-red-700 dark:text-red-300"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{validationError}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-900/[0.06] pt-3 dark:border-white/[0.06]">
          <span className="text-[12px] text-slate-500 dark:text-white/45">
            Streams Variant A and Variant B in parallel ·{' '}
            <span className="font-mono">⌘/Ctrl + Enter</span>
          </span>

          <div data-theme-section="buttons" className="flex items-center gap-2">
            <AnimatePresence>
              {isEitherBusy && (
                <motion.button
                  key="stop-both-btn"
                  type="button"
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={{ duration: 0.16 }}
                  onClick={handleCancelBoth}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-3.5 text-[12.5px] font-medium text-red-700 whitespace-nowrap transition-colors hover:bg-red-500/18 dark:text-red-200"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop both</span>
                </motion.button>
              )}
            </AnimatePresence>

            <motion.button
              type="button"
              onClick={handleRunCompare}
              disabled={isEitherBusy}
              whileHover={!prefersReducedMotion && !isEitherBusy ? { y: -1 } : undefined}
              whileTap={!prefersReducedMotion && !isEitherBusy ? { scale: 0.97 } : undefined}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-slate-900 px-4 text-[13px] font-medium text-white whitespace-nowrap transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-55 dark:bg-white dark:text-slate-950 dark:hover:bg-white/90"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isEitherBusy ? 'Comparing…' : 'Compare A & B'}</span>
            </motion.button>
          </div>
        </div>
      </motion.div>

      {/* Independent Variant A & B Configuration Panels */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {renderConfigCard('A', configA, setConfigA)}
        {renderConfigCard('B', configB, setConfigB)}
      </div>

      {/* Live Token Comparison Bar with fluid spring-animated ratio bar */}
      <AnimatePresence>
        {comparisonStats && (
          <motion.div
            key="live-token-compare-bar"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 10, scale: 0.99 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { duration: 0.26, ease: MOTION_EASE_OUT },
            }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -6, transition: { duration: 0.16, ease: MOTION_EASE_IN } }
            }
            className="rounded-[20px] border border-slate-900/[0.08] bg-white/[0.96] px-4.5 py-3.5 shadow-[0_6px_20px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#161619]/[0.96] dark:shadow-none"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-white/92">
                  <span className="h-2 w-2 rounded-full bg-sky-500" aria-hidden="true" />
                  <span>
                    A: <AnimatedNumber value={tokensA} suffix="t" />
                  </span>
                </span>
                <span className="text-slate-400 dark:text-white/30" aria-hidden="true">
                  vs
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-white/92">
                  <span className="h-2 w-2 rounded-full bg-[#7c5cff]" aria-hidden="true" />
                  <span>
                    B: <AnimatedNumber value={tokensB} suffix="t" />
                  </span>
                </span>
              </div>

              <div className="font-mono text-[12px] tabular-nums text-emerald-700 dark:text-emerald-400">
                {comparisonStats.leanerSide === 'tie'
                  ? 'Identical token footprint'
                  : `Variant ${comparisonStats.leanerSide} is ${comparisonStats.diff}t (${comparisonStats.pctLeaner}%) leaner`}
              </div>
            </div>

            <div
              aria-label="Proportional token comparison bar"
              className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/[0.08]"
            >
              <motion.div
                className="h-full bg-sky-500"
                initial={false}
                animate={{ width: `${comparisonStats.ratioA}%` }}
                transition={prefersReducedMotion ? { duration: 0 } : SPRING_GENTLE}
              />
              <motion.div
                className="h-full bg-[#7c5cff]"
                initial={false}
                animate={{ width: `${comparisonStats.ratioB}%` }}
                transition={prefersReducedMotion ? { duration: 0 } : SPRING_GENTLE}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Side-by-Side Results */}
      <AnimatePresence>
        {hasAnyOutput && (
          <motion.div
            key="compare-results-grid"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
            className="grid grid-cols-1 gap-4 lg:grid-cols-2"
          >
            {renderResultCard('A', configA, genA, tokensA)}
            {renderResultCard('B', configB, genB, tokensB)}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
