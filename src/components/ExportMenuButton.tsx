import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  Code2,
  Download,
  FileCode2,
  FileJson,
  FileText,
  Layers,
  MessageSquareText,
  TerminalSquare,
} from 'lucide-react';
import {
  buildJsonExport,
  buildMarkdownExport,
  formatForPreset,
  SMART_COPY_PRESETS,
  triggerFileDownload,
  type ExportPromptPayload,
  type SmartCopyPresetId,
} from '../utils/exportPresets';

interface ExportMenuButtonProps {
  payload: ExportPromptPayload;
  onCopyFormatted: (text: string, toastMessage: string) => void;
  onNotify?: (message: string) => void;
  /** 'icon' matches OutputCard/chat bottom action bar; 'button' is a compact labeled button */
  variant?: 'icon' | 'icon-sm' | 'button';
  /** Horizontal alignment of the dropdown popover relative to trigger */
  align?: 'left' | 'right';
  /** Preferred vertical opening direction */
  direction?: 'up' | 'down';
}

const PRESET_ICONS: Record<SmartCopyPresetId, React.ComponentType<{ className?: string }>> = {
  cursorrules: TerminalSquare,
  'claude-projects': Code2,
  'chatgpt-custom': MessageSquareText,
  'ai-app-builders': Layers,
};

const MENU_WIDTH = 268;
const MENU_ESTIMATED_HEIGHT = 296;

export const ExportMenuButton: React.FC<ExportMenuButtonProps> = ({
  payload,
  onCopyFormatted,
  onNotify,
  variant = 'icon',
  align = 'left',
  direction = 'up',
}) => {
  const [open, setOpen] = useState(false);
  const [recentAction, setRecentAction] = useState<string | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placedUp: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const pad = 12;

    const spaceAbove = rect.top - pad;
    const spaceBelow = window.innerHeight - rect.bottom - pad;
    const placedUp =
      direction === 'up'
        ? spaceAbove >= MENU_ESTIMATED_HEIGHT || spaceAbove > spaceBelow
        : spaceBelow < MENU_ESTIMATED_HEIGHT && spaceAbove > spaceBelow;

    const menuHeight = menuRef.current?.offsetHeight ?? MENU_ESTIMATED_HEIGHT;
    const rawTop = placedUp ? rect.top - menuHeight - 8 : rect.bottom + 8;
    const top = Math.max(pad, Math.min(window.innerHeight - menuHeight - pad, rawTop));

    const rawLeft = align === 'right' ? rect.right - MENU_WIDTH : rect.left;
    const left = Math.max(pad, Math.min(window.innerWidth - MENU_WIDTH - pad, rawLeft));

    setCoords({ top, left, placedUp });
  }, [align, direction]);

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
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const flashAction = (key: string) => {
    setRecentAction(key);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setRecentAction(null), 1500);
  };

  const handleCopyPreset = (presetId: SmartCopyPresetId, toastLabel: string) => {
    const formatted = formatForPreset(presetId, payload);
    onCopyFormatted(formatted, toastLabel);
    flashAction(presetId);
    window.setTimeout(() => setOpen(false), 220);
  };

  const handleDownload = (format: 'md' | 'json') => {
    const file =
      format === 'md' ? buildMarkdownExport(payload) : buildJsonExport(payload);
    triggerFileDownload(file.filename, file.content, file.mimeType);
    onNotify?.(`Downloaded ${file.filename}`);
    flashAction(format);
    window.setTimeout(() => setOpen(false), 200);
  };

  const triggerClass =
    variant === 'button'
      ? `inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
          open
            ? 'border-[#7c5cff]/40 bg-[#7c5cff]/10 text-[#5b38e6] dark:border-[#7c5cff]/45 dark:bg-[#7c5cff]/18 dark:text-[#c4b5fd]'
            : 'border-slate-900/10 bg-slate-900/[0.03] text-slate-700 hover:bg-slate-900/[0.08] hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/70 dark:hover:bg-white/[0.09] dark:hover:text-white'
        }`
      : variant === 'icon-sm'
        ? `group relative inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
            open || recentAction
              ? 'bg-[#7c5cff]/14 text-[#6d4aff] dark:bg-[#7c5cff]/20 dark:text-[#a78bfa]'
              : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white'
          }`
        : `group relative inline-flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
            open || recentAction
              ? 'bg-[#7c5cff]/14 text-[#6d4aff] dark:bg-[#7c5cff]/20 dark:text-[#a78bfa]'
              : 'text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white'
          }`;

  const menuPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && coords && (
              <motion.div
                ref={menuRef}
                role="menu"
                aria-label="Smart export presets"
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
                  width: MENU_WIDTH,
                }}
                onClick={(e) => e.stopPropagation()}
                className="z-[90] rounded-2xl border border-slate-900/12 bg-white/[0.98] p-1.5 text-left shadow-[0_14px_38px_rgba(15,23,42,0.16)] backdrop-blur-xl dark:border-white/12 dark:bg-[#18181d]/[0.98] dark:shadow-[0_18px_46px_rgba(0,0,0,0.68)]"
              >
                <div className="px-2.5 pt-1.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400 dark:text-white/35">
                  Copy formatted for
                </div>

                <div className="space-y-0.5">
                  {SMART_COPY_PRESETS.map((preset) => {
                    const Icon = PRESET_ICONS[preset.id];
                    const copied = recentAction === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="menuitem"
                        onClick={() => handleCopyPreset(preset.id, preset.toastLabel)}
                        className="flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-900/[0.08] bg-slate-50 text-slate-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white/75">
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[12.5px] font-medium text-slate-900 dark:text-white/92">
                              {preset.label}
                            </div>
                            <div className="truncate text-[11px] text-slate-500 dark:text-white/45">
                              {preset.hint}
                            </div>
                          </div>
                        </div>
                        {copied ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-300 dark:text-white/25" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="my-1.5 h-px bg-slate-900/[0.07] dark:bg-white/[0.07]" />

                <div className="px-2.5 pt-0.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400 dark:text-white/35">
                  Download file
                </div>

                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDownload('md')}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-900/[0.08] bg-slate-50/80 px-2.5 py-2 text-[12px] font-medium text-slate-800 whitespace-nowrap transition-colors hover:border-slate-900/18 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white/85 dark:hover:border-white/18 dark:hover:bg-white/[0.09]"
                  >
                    {recentAction === 'md' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 text-slate-500 dark:text-white/55" />
                    )}
                    <span>Markdown .md</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDownload('json')}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-900/[0.08] bg-slate-50/80 px-2.5 py-2 text-[12px] font-medium text-slate-800 whitespace-nowrap transition-colors hover:border-slate-900/18 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white/85 dark:hover:border-white/18 dark:hover:bg-white/[0.09]"
                  >
                    {recentAction === 'json' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <FileJson className="h-3.5 w-3.5 text-slate-500 dark:text-white/55" />
                    )}
                    <span>JSON .json</span>
                  </button>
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
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Smart export presets"
        title="Export presets"
        className={triggerClass}
      >
        {recentAction ? (
          <Check
            className={
              variant === 'icon-sm'
                ? 'h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400'
                : 'h-4 w-4 text-emerald-600 dark:text-emerald-400'
            }
          />
        ) : (
          <Download
            className={
              variant === 'icon-sm' || variant === 'button' ? 'h-3.5 w-3.5' : 'h-4 w-4'
            }
          />
        )}
        {variant === 'button' && <span>Export</span>}
        {variant === 'icon' && !open && (
          <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
            Export
          </span>
        )}
      </button>
      {menuPortal}
    </>
  );
};
