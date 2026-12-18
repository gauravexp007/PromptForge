import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Braces, Plus, RotateCcw, X } from 'lucide-react';
import {
  SUGGESTED_VARIABLES,
  sanitizeVariableName,
  splitLineWithVariables,
} from '../utils/promptVariables';
import { MOTION_EASE_OUT } from './MotionPrimitives';

interface DynamicVariablesPanelProps {
  detectedVariables: string[];
  values: Record<string, string>;
  onChangeValue: (name: string, value: string) => void;
  onClearValues: () => void;
  onInsertVariable?: (name: string) => void;
  onClose?: () => void;
  compact?: boolean;
}

export const DynamicVariablesPanel: React.FC<DynamicVariablesPanelProps> = ({
  detectedVariables,
  values,
  onChangeValue,
  onClearValues,
  onInsertVariable,
  onClose,
  compact = false,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [customName, setCustomName] = useState('');

  const filledCount = detectedVariables.filter((v) => Boolean(values[v]?.trim())).length;
  const availablePresets = SUGGESTED_VARIABLES.filter(
    (preset) => !detectedVariables.includes(preset.name)
  );

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onInsertVariable) return;
    const sanitized = sanitizeVariableName(customName);
    if (!sanitized) return;
    onInsertVariable(sanitized);
    setCustomName('');
  };

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: MOTION_EASE_OUT }}
      className={`overflow-hidden ${
        compact
          ? 'mt-3 rounded-2xl border border-[#7c5cff]/20 bg-[#7c5cff]/[0.04] dark:border-[#7c5cff]/25 dark:bg-[#7c5cff]/[0.06]'
          : 'border-b border-slate-900/[0.07] bg-[#7c5cff]/[0.03] dark:border-white/[0.07] dark:bg-[#7c5cff]/[0.05]'
      }`}
    >
      <div className={compact ? 'px-3.5 py-3' : 'px-4.5 py-3.5 sm:px-5'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Braces className="h-3.5 w-3.5 text-[#6d4aff] dark:text-[#a892ff]" />
            <span className="text-[12.5px] font-medium text-slate-900 dark:text-white/92">
              Dynamic Variables
            </span>
            {detectedVariables.length > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-white/50">
                {filledCount}/{detectedVariables.length} filled
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {filledCount > 0 && (
              <button
                type="button"
                onClick={onClearValues}
                className="inline-flex h-6.5 items-center gap-1 rounded-lg border border-slate-900/10 bg-white/80 px-2 text-[11px] font-medium text-slate-600 transition-colors hover:bg-white hover:text-slate-950 dark:border-white/12 dark:bg-white/[0.05] dark:text-white/65 dark:hover:bg-white/[0.1] dark:hover:text-white"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Clear values</span>
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dynamic variables"
                className="flex h-6.5 w-6.5 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-800 dark:text-white/40 dark:hover:bg-white/[0.08] dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Editable variable fill inputs */}
        {detectedVariables.length > 0 ? (
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {detectedVariables.map((name) => {
              const preset = SUGGESTED_VARIABLES.find((p) => p.name === name);
              const val = values[name] ?? '';
              return (
                <label
                  key={name}
                  className="flex items-center gap-2 rounded-xl border border-slate-900/10 bg-white px-2.5 py-1.5 transition-colors focus-within:border-[#7c5cff]/55 dark:border-white/12 dark:bg-[#141418]"
                >
                  <span className="shrink-0 font-mono text-[11.5px] font-medium text-[#5b38e6] dark:text-[#c4b5fd]">
                    {`{{${name}}}`}
                  </span>
                  <input
                    type="text"
                    value={val}
                    onChange={(e) => onChangeValue(name, e.target.value)}
                    placeholder={preset?.placeholder ?? `Enter ${name}…`}
                    aria-label={`Value for ${name}`}
                    className="min-w-0 flex-1 bg-transparent text-[12px] text-slate-900 outline-none placeholder:text-slate-400 dark:text-white/90 dark:placeholder:text-white/35"
                  />
                  {val && (
                    <button
                      type="button"
                      onClick={() => onChangeValue(name, '')}
                      aria-label={`Clear ${name}`}
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:text-white/35 dark:hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </label>
              );
            })}
          </div>
        ) : (
          <p className="mt-2 text-[12px] text-slate-500 dark:text-white/50">
            Insert reusable placeholders like <code className="font-mono text-[#5b38e6] dark:text-[#c4b5fd]">{'{{brand}}'}</code> or <code className="font-mono text-[#5b38e6] dark:text-[#c4b5fd]">{'{{stack}}'}</code> to fill in values before copying across projects.
          </p>
        )}

        {/* Quick insert variable presets + custom variable */}
        {onInsertVariable && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {availablePresets.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => onInsertVariable(preset.name)}
                title={`Insert {{${preset.name}}} placeholder`}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-900/10 bg-white/85 px-2 py-1 font-mono text-[11px] font-medium text-slate-700 transition-colors hover:border-[#7c5cff]/45 hover:bg-[#7c5cff]/[0.08] hover:text-[#5b38e6] dark:border-white/10 dark:bg-white/[0.04] dark:text-white/75 dark:hover:border-[#7c5cff]/45 dark:hover:bg-[#7c5cff]/[0.16] dark:hover:text-[#d0c1ff]"
              >
                <Plus className="h-2.5 w-2.5 text-[#6d4aff] dark:text-[#a892ff]" />
                <span>{`{{${preset.name}}}`}</span>
              </button>
            ))}

            <form onSubmit={handleAddCustom} className="inline-flex items-center gap-1">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="custom_var"
                aria-label="Custom variable name"
                maxLength={28}
                className="h-7 w-[108px] rounded-lg border border-slate-900/12 bg-white px-2 font-mono text-[11px] text-slate-800 outline-none placeholder:text-slate-400 focus:border-[#7c5cff]/60 dark:border-white/12 dark:bg-[#141418] dark:text-white/90 dark:placeholder:text-white/35"
              />
              <button
                type="submit"
                disabled={!sanitizeVariableName(customName)}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-900/10 bg-slate-900 px-2 text-[11px] font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-40 dark:border-white/12 dark:bg-white/12 dark:hover:bg-white/20"
              >
                <Plus className="h-3 w-3" />
                <span>Add</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </motion.div>
  );
};

/** Renders a line of monospace prompt text with inline {{variable}} token pills (showing filled value if set). */
export function renderLineWithVariables(
  line: string,
  values: Record<string, string>,
  onVariableClick?: () => void
): React.ReactNode {
  if (!line) return '\u00A0';
  if (!line.includes('{{')) return line;

  const segments = splitLineWithVariables(line, values);
  return segments.map((seg, idx) => {
    if (seg.type !== 'variable') {
      return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
    }
    const isFilled = Boolean(seg.filledValue);
    return (
      <span
        key={idx}
        onClick={onVariableClick}
        title={
          isFilled
            ? `{{${seg.varName}}} → ${seg.filledValue} (click to edit variables)`
            : `Dynamic placeholder {{${seg.varName}}} (click to fill)`
        }
        className={`mx-0.5 inline-block cursor-pointer rounded-md border px-1.5 py-[0.5px] font-mono text-[12px] leading-[1.45] transition-colors ${
          isFilled
            ? 'border-emerald-500/30 bg-emerald-500/[0.11] text-emerald-800 hover:bg-emerald-500/[0.18] dark:border-emerald-400/30 dark:bg-emerald-500/[0.16] dark:text-emerald-200'
            : 'border-[#7c5cff]/35 bg-[#7c5cff]/[0.1] text-[#5b38e6] hover:bg-[#7c5cff]/[0.18] dark:border-[#7c5cff]/40 dark:bg-[#7c5cff]/[0.18] dark:text-[#d0c1ff]'
        }`}
      >
        {isFilled ? seg.filledValue : seg.text}
      </span>
    );
  });
}
