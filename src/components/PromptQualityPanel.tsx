import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Plus, Sparkles, X } from 'lucide-react';
import type { PromptGapFix, PromptQualityReport } from '../utils/promptQuality';
import { AnimatedNumber, MOTION_EASE_OUT } from './MotionPrimitives';

interface PromptQualityPanelProps {
  report: PromptQualityReport;
  onApplyFix: (fix: PromptGapFix) => void;
  onApplyAllFixes: (fixes: PromptGapFix[]) => void;
  onClose: () => void;
}

export function getScoreTone(score: number): {
  text: string;
  bar: string;
  badge: string;
} {
  if (score >= 88) {
    return {
      text: 'text-emerald-700 dark:text-emerald-400',
      bar: 'bg-emerald-500 dark:bg-emerald-400',
      badge:
        'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/[0.12] dark:text-emerald-300',
    };
  }
  if (score >= 74) {
    return {
      text: 'text-[#5b38e6] dark:text-[#b49dff]',
      bar: 'bg-[#7c5cff]',
      badge:
        'border-[#7c5cff]/25 bg-[#7c5cff]/[0.08] text-[#5b38e6] dark:border-[#7c5cff]/30 dark:bg-[#7c5cff]/[0.14] dark:text-[#c4b5fd]',
    };
  }
  return {
    text: 'text-amber-700 dark:text-amber-300',
    bar: 'bg-amber-500 dark:bg-amber-400',
    badge:
      'border-amber-500/30 bg-amber-500/[0.09] text-amber-700 dark:border-amber-400/30 dark:bg-amber-500/[0.14] dark:text-amber-300',
  };
}

export const PromptQualityPanel: React.FC<PromptQualityPanelProps> = ({
  report,
  onApplyFix,
  onApplyAllFixes,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const tone = getScoreTone(report.overall);

  const metrics = [
    { id: 'completeness', label: 'Completeness', value: report.breakdown.completeness },
    { id: 'clarity', label: 'Clarity', value: report.breakdown.clarity },
    { id: 'efficiency', label: 'Token Efficiency', value: report.breakdown.efficiency },
  ];

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: MOTION_EASE_OUT }}
      className="overflow-hidden border-b border-slate-900/[0.07] bg-slate-900/[0.02] dark:border-white/[0.07] dark:bg-white/[0.02]"
    >
      <div className="px-4.5 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className={`font-mono text-[15px] font-semibold tabular-nums ${tone.text}`}>
              <AnimatedNumber value={report.overall} />
              <span className="text-[12px] font-normal opacity-70">/100</span>
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${tone.badge}`}
            >
              {report.gradeLabel}
            </span>
            <span className="hidden text-[11.5px] text-slate-500 sm:inline dark:text-white/45">
              Prompt quality audit
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {report.gaps.length >= 2 && (
              <button
                type="button"
                onClick={() => onApplyAllFixes(report.gaps)}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#7c5cff]/30 bg-[#7c5cff]/10 px-2.5 text-[11.5px] font-medium text-[#5b38e6] transition-colors hover:bg-[#7c5cff]/18 dark:border-[#7c5cff]/35 dark:bg-[#7c5cff]/18 dark:text-[#d0c1ff] dark:hover:bg-[#7c5cff]/25"
              >
                <Sparkles className="h-3 w-3" />
                <span>Fix all ({report.gaps.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close quality audit"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-800 dark:text-white/40 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 3 sub-score bars */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {metrics.map((m) => {
            const mTone = getScoreTone(m.value);
            return (
              <div
                key={m.id}
                className="rounded-xl border border-slate-900/[0.07] bg-white/80 px-3 py-2 dark:border-white/[0.07] dark:bg-white/[0.025]"
              >
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-slate-600 dark:text-white/60">{m.label}</span>
                  <span className={`font-mono font-medium tabular-nums ${mTone.text}`}>
                    <AnimatedNumber value={m.value} />%
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/[0.07] dark:bg-white/[0.08]">
                  <motion.div
                    initial={false}
                    animate={{ width: `${Math.max(4, m.value)}%` }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 260, damping: 28 }
                    }
                    className={`h-full rounded-full ${mTone.bar}`}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* One-Click Gap Fix Chips */}
        <div className="mt-3">
          {report.gaps.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11.5px] font-medium text-slate-500 dark:text-white/45">
                One-click gap fixes:
              </span>
              {report.gaps.map((gap) => (
                <button
                  key={gap.id}
                  type="button"
                  onClick={() => onApplyFix(gap)}
                  title={gap.description}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all hover:border-[#7c5cff]/45 hover:bg-[#7c5cff]/[0.06] hover:text-[#5b38e6] active:scale-[0.97] dark:border-white/12 dark:bg-white/[0.04] dark:text-white/80 dark:hover:border-[#7c5cff]/45 dark:hover:bg-[#7c5cff]/[0.14] dark:hover:text-[#d0c1ff]"
                >
                  <Plus className="h-3 w-3 shrink-0 text-[#6d4aff] dark:text-[#a892ff]" />
                  <span>{gap.label}</span>
                  <span className="font-mono text-[10.5px] tabular-nums text-emerald-600 dark:text-emerald-400">
                    +{gap.pointsGain}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>All core engineering essentials covered (responsive, states, a11y, validation).</span>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
};
