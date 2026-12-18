import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Columns2, GitCompareArrows, History, RotateCcw, Rows3, X } from 'lucide-react';
import {
  computePromptDiff,
  type PromptVersionSnapshot,
  type WordDiffSpan,
} from '../utils/promptDiff';
import { formatRelativeTime } from '../utils/time';
import { MOTION_EASE_OUT } from './MotionPrimitives';

interface PromptVersionDiffProps {
  versions: PromptVersionSnapshot[];
  activePrompt: string;
  onRestoreVersion: (version: PromptVersionSnapshot) => void;
  onClose: () => void;
}

const SOURCE_LABELS: Record<PromptVersionSnapshot['source'], string> = {
  initial: 'Initial',
  regenerated: 'Regenerated',
  shortened: 'Shortened',
  refined: 'Refined',
  'gap-fix': 'Gap fix',
  edited: 'Edited',
  restored: 'Restored',
};

function renderSpans(spans: WordDiffSpan[], side: 'left' | 'right') {
  return spans.map((span, i) => {
    if (span.type === 'remove' && side === 'left') {
      return (
        <mark
          key={i}
          className="rounded-[3px] bg-rose-500/22 px-0.5 text-rose-900 dark:bg-rose-500/30 dark:text-rose-100"
        >
          {span.text}
        </mark>
      );
    }
    if (span.type === 'add' && side === 'right') {
      return (
        <mark
          key={i}
          className="rounded-[3px] bg-emerald-500/22 px-0.5 text-emerald-950 dark:bg-emerald-500/30 dark:text-emerald-100"
        >
          {span.text}
        </mark>
      );
    }
    return <React.Fragment key={i}>{span.text}</React.Fragment>;
  });
}

export const PromptVersionDiff: React.FC<PromptVersionDiffProps> = ({
  versions,
  activePrompt,
  onRestoreVersion,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [viewMode, setViewMode] = useState<'split' | 'unified'>('split');

  const [baseId, setBaseId] = useState<string>(() =>
    versions.length >= 2 ? versions[versions.length - 2].id : versions[0]?.id ?? ''
  );
  const [compareId, setCompareId] = useState<string>(() =>
    versions.length >= 1 ? versions[versions.length - 1].id : ''
  );

  const prevLatestIdRef = React.useRef<string>(versions[versions.length - 1]?.id ?? '');

  // Sync defaults when new versions are added or versions list is replaced
  useEffect(() => {
    if (versions.length === 0) return;
    const latest = versions[versions.length - 1];
    const prev = versions.length >= 2 ? versions[versions.length - 2] : latest;

    if (latest.id !== prevLatestIdRef.current) {
      prevLatestIdRef.current = latest.id;
      setBaseId(prev.id);
      setCompareId(latest.id);
      return;
    }

    if (!versions.some((v) => v.id === compareId)) {
      setCompareId(latest.id);
    }
    if (!versions.some((v) => v.id === baseId)) {
      setBaseId(prev.id);
    }
  }, [versions, baseId, compareId]);

  const baseVersion = useMemo(
    () => versions.find((v) => v.id === baseId) ?? versions[0] ?? null,
    [versions, baseId]
  );
  const compareVersion = useMemo(
    () =>
      versions.find((v) => v.id === compareId) ??
      versions[versions.length - 1] ??
      null,
    [versions, compareId]
  );

  const diff = useMemo(() => {
    if (!baseVersion || !compareVersion) return null;
    return computePromptDiff(
      baseVersion.prompt,
      compareVersion.prompt,
      baseVersion.tokens,
      compareVersion.tokens
    );
  }, [baseVersion, compareVersion]);

  const nowMs = Date.now();

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: MOTION_EASE_OUT }}
      className="overflow-hidden border-b border-slate-900/[0.07] bg-slate-900/[0.02] dark:border-white/[0.07] dark:bg-white/[0.02]"
    >
      <div className="px-4.5 py-3.5 sm:px-5">
        {/* Header bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <GitCompareArrows className="h-4 w-4 text-[#6d4aff] dark:text-[#a892ff]" />
            <span className="text-[12.5px] font-medium text-slate-900 dark:text-white/92">
              Version History &amp; Diff
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-white/45">
              {versions.length} {versions.length === 1 ? 'version' : 'versions'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {versions.length >= 2 && (
              <div className="inline-flex items-center rounded-lg border border-slate-900/10 bg-white/80 p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
                <button
                  type="button"
                  onClick={() => setViewMode('split')}
                  title="Side-by-side diff"
                  className={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors ${
                    viewMode === 'split'
                      ? 'bg-slate-900 text-white dark:bg-[#7c5cff]'
                      : 'text-slate-600 hover:text-slate-950 dark:text-white/60 dark:hover:text-white'
                  }`}
                >
                  <Columns2 className="h-3 w-3" />
                  <span>Split</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('unified')}
                  title="Unified diff"
                  className={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors ${
                    viewMode === 'unified'
                      ? 'bg-slate-900 text-white dark:bg-[#7c5cff]'
                      : 'text-slate-600 hover:text-slate-950 dark:text-white/60 dark:hover:text-white'
                  }`}
                >
                  <Rows3 className="h-3 w-3" />
                  <span>Unified</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close version history"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-800 dark:text-white/40 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Version Timeline Pills with 1-click Restore */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {versions.map((ver, index) => {
            const versionNum = index + 1;
            const isBase = ver.id === baseVersion?.id;
            const isCompare = ver.id === compareVersion?.id;
            const isCurrentActive = ver.prompt.trim() === activePrompt.trim();

            return (
              <div
                key={ver.id}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11.5px] transition-colors ${
                  isCompare
                    ? 'border-[#7c5cff]/40 bg-[#7c5cff]/[0.09] text-slate-900 dark:border-[#7c5cff]/45 dark:bg-[#7c5cff]/[0.16] dark:text-white'
                    : isBase
                      ? 'border-slate-900/20 bg-white text-slate-800 dark:border-white/20 dark:bg-white/[0.07] dark:text-white/90'
                      : 'border-slate-900/[0.08] bg-white/70 text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-white/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (ver.id === compareId) return;
                    if (versions.length >= 2) {
                      setBaseId(ver.id);
                    }
                  }}
                  title={`Click to compare from v${versionNum} (${formatRelativeTime(ver.createdAt, nowMs)})`}
                  className="inline-flex items-center gap-1.5 text-left"
                >
                  <span className="font-mono font-semibold text-[#5b38e6] dark:text-[#c4b5fd]">
                    v{versionNum}
                  </span>
                  <span className="max-w-[130px] truncate">{ver.label || SOURCE_LABELS[ver.source]}</span>
                  <span className="font-mono text-[10.5px] tabular-nums opacity-70">
                    {ver.tokens}t
                  </span>
                </button>

                {!isCurrentActive && (
                  <button
                    type="button"
                    onClick={() => onRestoreVersion(ver)}
                    title={`Restore v${versionNum} as active prompt`}
                    className="ml-0.5 inline-flex items-center gap-0.5 rounded-md border border-slate-900/10 bg-slate-900/[0.04] px-1.5 py-0.5 text-[10.5px] font-medium text-slate-700 transition-colors hover:bg-slate-900 hover:text-white dark:border-white/12 dark:bg-white/[0.06] dark:text-white/75 dark:hover:bg-white dark:hover:text-slate-950"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    <span>Restore</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Comparison Controls + Diff Viewer */}
        {versions.length < 2 ? (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-dashed border-slate-900/12 bg-white/60 px-3.5 py-3 text-[12px] text-slate-500 dark:border-white/12 dark:bg-white/[0.02] dark:text-white/50">
            <History className="h-4 w-4 shrink-0 opacity-70" />
            <span>
              Only v1 exists so far. Apply a gap fix, edit inline, shorten, or regenerate to compare versions side by side.
            </span>
          </div>
        ) : (
          diff &&
          baseVersion &&
          compareVersion && (
            <div className="mt-3 space-y-2.5">
              {/* Selectors + Exact Token Delta Summary */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-900/[0.08] bg-white/85 px-3 py-2 text-[12px] dark:border-white/[0.08] dark:bg-[#131317]/90">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-white/45">
                    <span>Base</span>
                    <select
                      value={baseVersion.id}
                      onChange={(e) => setBaseId(e.target.value)}
                      className="rounded-lg border border-slate-900/12 bg-white px-2 py-0.5 font-mono text-[11.5px] text-slate-800 outline-none focus:border-[#7c5cff] dark:border-white/12 dark:bg-[#1d1d22] dark:text-white/90"
                    >
                      {versions.map((v, idx) => (
                        <option key={v.id} value={v.id}>
                          v{idx + 1} · {v.label} ({v.tokens}t)
                        </option>
                      ))}
                    </select>
                  </label>

                  <span className="text-slate-400 dark:text-white/30">→</span>

                  <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-white/45">
                    <span>Compare</span>
                    <select
                      value={compareVersion.id}
                      onChange={(e) => setCompareId(e.target.value)}
                      className="rounded-lg border border-slate-900/12 bg-white px-2 py-0.5 font-mono text-[11.5px] text-slate-800 outline-none focus:border-[#7c5cff] dark:border-white/12 dark:bg-[#1d1d22] dark:text-white/90"
                    >
                      {versions.map((v, idx) => (
                        <option key={v.id} value={v.id}>
                          v{idx + 1} · {v.label} ({v.tokens}t)
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11.5px] tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400">
                    +{diff.addedLines}
                  </span>
                  <span className="text-rose-600 dark:text-rose-400">
                    -{diff.removedLines}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-white/20">
                    |
                  </span>
                  <span
                    className={
                      diff.tokenDelta < 0
                        ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                        : diff.tokenDelta > 0
                          ? 'text-slate-700 dark:text-white/75'
                          : 'text-slate-500 dark:text-white/45'
                    }
                  >
                    {diff.tokenDelta < 0
                      ? `${diff.tokenDelta}t (${Math.abs(diff.tokenDeltaPercent)}% saved)`
                      : diff.tokenDelta > 0
                        ? `+${diff.tokenDelta}t (+${diff.tokenDeltaPercent}%)`
                        : '0t change'}
                  </span>
                </div>
              </div>

              {/* Diff Body */}
              {diff.addedLines === 0 && diff.removedLines === 0 ? (
                <div className="rounded-xl border border-slate-900/[0.08] bg-white/70 px-3.5 py-3 text-center text-[12px] text-slate-500 dark:border-white/[0.08] dark:bg-[#111114] dark:text-white/50">
                  Selected versions are identical. Pick two different versions above to inspect changes.
                </div>
              ) : viewMode === 'split' ? (
                <div className="max-h-[300px] overflow-auto rounded-xl border border-slate-900/[0.09] bg-white font-mono text-[11.5px] leading-[1.58] dark:border-white/[0.09] dark:bg-[#111114]">
                  <div className="grid grid-cols-1 divide-y divide-slate-900/[0.06] md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-white/[0.06]">
                    {/* Column Headers (desktop) */}
                    <div className="hidden border-b border-slate-900/[0.07] bg-slate-50/90 px-3 py-1.5 text-[10.5px] font-medium text-slate-500 md:block dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-white/45">
                      Base: {baseVersion.label} ({baseVersion.tokens}t)
                    </div>
                    <div className="hidden border-b border-slate-900/[0.07] bg-slate-50/90 px-3 py-1.5 text-[10.5px] font-medium text-slate-500 md:block dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-white/45">
                      Compare: {compareVersion.label} ({compareVersion.tokens}t)
                    </div>
                  </div>

                  <div className="divide-y divide-slate-900/[0.04] dark:divide-white/[0.04]">
                    {diff.rows.map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 md:grid-cols-2 md:divide-x md:divide-slate-900/[0.06] dark:md:divide-white/[0.06]"
                      >
                        {/* Left (Base) cell */}
                        <div
                          className={`flex min-w-0 gap-2 px-2.5 py-0.5 ${
                            row.type === 'remove' || row.type === 'modify'
                              ? 'bg-rose-500/[0.08] text-rose-950 dark:bg-rose-500/[0.11] dark:text-rose-100'
                              : row.type === 'add'
                                ? 'bg-slate-50/50 text-slate-300 dark:bg-white/[0.015] dark:text-white/15'
                                : 'text-slate-700 dark:text-white/70'
                          }`}
                        >
                          <span className="w-6 shrink-0 select-none text-right text-[10.5px] opacity-45">
                            {row.leftLineNumber ?? ''}
                          </span>
                          <span className="w-3 shrink-0 select-none text-center font-semibold opacity-65">
                            {row.type === 'remove' || row.type === 'modify' ? '-' : ''}
                          </span>
                          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                            {row.leftSpans
                              ? renderSpans(row.leftSpans, 'left')
                              : row.leftText || '\u00A0'}
                          </span>
                        </div>

                        {/* Right (Compare) cell */}
                        <div
                          className={`flex min-w-0 gap-2 px-2.5 py-0.5 ${
                            row.type === 'add' || row.type === 'modify'
                              ? 'bg-emerald-500/[0.08] text-emerald-950 dark:bg-emerald-500/[0.11] dark:text-emerald-100'
                              : row.type === 'remove'
                                ? 'bg-slate-50/50 text-slate-300 dark:bg-white/[0.015] dark:text-white/15'
                                : 'text-slate-700 dark:text-white/70'
                          }`}
                        >
                          <span className="w-6 shrink-0 select-none text-right text-[10.5px] opacity-45">
                            {row.rightLineNumber ?? ''}
                          </span>
                          <span className="w-3 shrink-0 select-none text-center font-semibold opacity-65">
                            {row.type === 'add' || row.type === 'modify' ? '+' : ''}
                          </span>
                          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                            {row.rightSpans
                              ? renderSpans(row.rightSpans, 'right')
                              : row.rightText || '\u00A0'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="max-h-[300px] overflow-auto rounded-xl border border-slate-900/[0.09] bg-white font-mono text-[11.5px] leading-[1.58] dark:border-white/[0.09] dark:bg-[#111114]">
                  {diff.rows.map((row, idx) => (
                    <React.Fragment key={idx}>
                      {(row.type === 'remove' || row.type === 'modify') && (
                        <div className="flex gap-2 bg-rose-500/[0.09] px-2.5 py-0.5 text-rose-950 dark:bg-rose-500/[0.12] dark:text-rose-100">
                          <span className="w-6 shrink-0 select-none text-right text-[10.5px] opacity-45">
                            {row.leftLineNumber ?? ''}
                          </span>
                          <span className="w-3 shrink-0 select-none font-semibold">-</span>
                          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                            {row.leftSpans
                              ? renderSpans(row.leftSpans, 'left')
                              : row.leftText || '\u00A0'}
                          </span>
                        </div>
                      )}
                      {(row.type === 'add' || row.type === 'modify') && (
                        <div className="flex gap-2 bg-emerald-500/[0.09] px-2.5 py-0.5 text-emerald-950 dark:bg-emerald-500/[0.12] dark:text-emerald-100">
                          <span className="w-6 shrink-0 select-none text-right text-[10.5px] opacity-45">
                            {row.rightLineNumber ?? ''}
                          </span>
                          <span className="w-3 shrink-0 select-none font-semibold">+</span>
                          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                            {row.rightSpans
                              ? renderSpans(row.rightSpans, 'right')
                              : row.rightText || '\u00A0'}
                          </span>
                        </div>
                      )}
                      {row.type === 'equal' && (
                        <div className="flex gap-2 px-2.5 py-0.5 text-slate-600 dark:text-white/65">
                          <span className="w-6 shrink-0 select-none text-right text-[10.5px] opacity-40">
                            {row.rightLineNumber ?? ''}
                          </span>
                          <span className="w-3 shrink-0 select-none" />
                          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                            {row.rightText || '\u00A0'}
                          </span>
                        </div>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          )
        )}
      </div>
    </motion.div>
  );
};
