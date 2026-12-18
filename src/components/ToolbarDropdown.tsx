import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Sparkles } from 'lucide-react';

export interface DropdownOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

interface ToolbarDropdownProps<T extends string> {
  label: string;
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  align?: 'left' | 'right';
  isAuto?: boolean;
  headerNote?: string;
  resetAutoLabel?: string;
  onResetAuto?: () => void;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  placement: 'bottom' | 'top';
}

const MENU_MIN_WIDTH = 240;
const VIEWPORT_PADDING = 12;
const MENU_GAP = 8;

export function ToolbarDropdown<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  align = 'right',
  isAuto = false,
  headerNote,
  resetAutoLabel,
  onResetAuto,
}: ToolbarDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, options.findIndex((o) => o.value === value))
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();

  useEffect(() => {
    setActiveIndex(Math.max(0, options.findIndex((o) => o.value === value)));
  }, [value, options]);

  const computePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const menuWidth = Math.max(MENU_MIN_WIDTH, rect.width);
    const maxMenuHeight = Math.min(340, window.innerHeight - VIEWPORT_PADDING * 2);
    const estimatedHeight = Math.min(
      maxMenuHeight,
      listRef.current?.offsetHeight || options.length * 56 + 16
    );

    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_PADDING;
    const spaceAbove = rect.top - VIEWPORT_PADDING;
    const placement: 'bottom' | 'top' =
      spaceBelow < estimatedHeight && spaceAbove > spaceBelow ? 'top' : 'bottom';

    const top =
      placement === 'bottom'
        ? Math.min(rect.bottom + MENU_GAP, window.innerHeight - estimatedHeight - VIEWPORT_PADDING)
        : Math.max(VIEWPORT_PADDING, rect.top - estimatedHeight - MENU_GAP);

    let left = align === 'right' ? rect.right - menuWidth : rect.left;
    left = Math.max(
      VIEWPORT_PADDING,
      Math.min(left, window.innerWidth - menuWidth - VIEWPORT_PADDING)
    );

    setMenuPos({ top, left, width: menuWidth, placement });
  }, [align, options.length]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    computePosition();
    const rafId = window.requestAnimationFrame(computePosition);

    const handleReposition = () => computePosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, computePosition]);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        listRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handleOutside, true);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutside, true);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleSelect = (val: T) => {
    onChange(val);
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setOpen(true);
      if (e.key === 'ArrowDown') {
        setActiveIndex((prev) => (prev + 1) % options.length);
      } else if (e.key === 'ArrowUp') {
        setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      }
      requestAnimationFrame(() => listRef.current?.focus());
    }
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % options.length);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
        break;
      case 'Home':
        e.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        e.preventDefault();
        setActiveIndex(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (options[activeIndex]) {
          handleSelect(options[activeIndex].value);
        }
        break;
      case 'Escape':
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        break;
      case 'Tab':
        setOpen(false);
        break;
    }
  };

  const selectedLabel = options.find((o) => o.value === value)?.label ?? value;

  const menuPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && menuPos && (
              <motion.ul
                ref={listRef}
                id={listboxId}
                role="listbox"
                tabIndex={-1}
                aria-label={label}
                aria-activedescendant={`${listboxId}-opt-${activeIndex}`}
                onKeyDown={handleListKeyDown}
                initial={{
                  opacity: 0,
                  scale: 0.96,
                  y: menuPos.placement === 'bottom' ? -4 : 4,
                }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  scale: 0.96,
                  y: menuPos.placement === 'bottom' ? -4 : 4,
                }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  position: 'fixed',
                  top: menuPos.top,
                  left: menuPos.left,
                  width: menuPos.width,
                  zIndex: 9999,
                  transformOrigin:
                    menuPos.placement === 'bottom'
                      ? align === 'right'
                        ? 'top right'
                        : 'top left'
                      : align === 'right'
                        ? 'bottom right'
                        : 'bottom left',
                }}
                className="max-h-[min(340px,calc(100vh-24px))] overflow-y-auto rounded-[20px] border border-slate-900/12 bg-white/98 p-1.5 shadow-[0_20px_52px_rgba(15,23,42,0.16)] backdrop-blur-xl focus:outline-none dark:border-white/14 dark:bg-[#1c1c20]/98 dark:shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
              >
                {(headerNote || (onResetAuto && resetAutoLabel)) && (
                  <li
                    role="presentation"
                    className="mb-1 flex items-center justify-between gap-2 border-b border-slate-900/[0.07] px-2.5 pb-1.5 pt-1 text-[11px] text-slate-500 dark:border-white/[0.08] dark:text-white/45"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Sparkles className="h-3 w-3 shrink-0 text-[#6d4aff] dark:text-[#8b6eff]" />
                      <span className="truncate">{headerNote ?? 'Manual selection'}</span>
                    </span>
                    {onResetAuto && resetAutoLabel && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onResetAuto();
                          setOpen(false);
                          requestAnimationFrame(() => triggerRef.current?.focus());
                        }}
                        className="shrink-0 font-medium text-[#6d4aff] transition-colors hover:text-[#5b38f5] dark:text-[#9c82ff] dark:hover:text-[#b7a3ff]"
                      >
                        {resetAutoLabel}
                      </button>
                    )}
                  </li>
                )}
                {options.map((option, idx) => {
                  const isSelected = option.value === value;
                  const isHighlighted = idx === activeIndex;
                  return (
                    <li
                      key={option.value}
                      id={`${listboxId}-opt-${idx}`}
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onPointerDown={(e) => {
                        e.preventDefault();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelect(option.value);
                      }}
                      className={`flex cursor-pointer select-none items-start justify-between gap-3 rounded-[14px] px-3 py-2.5 transition-colors duration-100 ${
                        isHighlighted
                          ? 'bg-slate-900/[0.07] text-slate-950 dark:bg-white/[0.1] dark:text-white'
                          : 'text-slate-700 hover:bg-slate-900/[0.04] dark:text-white/80 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium leading-tight text-slate-900 dark:text-white/95">
                          {option.label}
                        </div>
                        {option.hint && (
                          <div className="mt-0.5 text-[11.5px] leading-snug text-slate-500 dark:text-white/45">
                            {option.hint}
                          </div>
                        )}
                      </div>
                      {isSelected && (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6d4aff] dark:text-[#8b6eff]" />
                      )}
                    </li>
                  );
                })}
              </motion.ul>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        data-theme-section="buttons"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={`${label}: ${selectedLabel}`}
        onPointerDown={(e) => {
          // Prevent textarea blur jitter while opening the menu
          e.preventDefault();
        }}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`flex h-9 items-center gap-1.5 rounded-full border border-slate-900/10 bg-slate-900/[0.035] px-3 text-[12.5px] transition-all duration-150 whitespace-nowrap shrink-0 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.04] ${
          disabled
            ? 'cursor-not-allowed opacity-50'
            : 'text-slate-800 hover:border-slate-900/20 hover:bg-slate-900/[0.07] dark:text-white/85 dark:hover:border-white/15 dark:hover:bg-white/[0.09]'
        } ${open ? 'border-slate-900/25 bg-slate-900/[0.08] dark:border-white/25 dark:bg-white/[0.1]' : ''}`}
      >
        <span className="text-slate-500 dark:text-white/45">{label}</span>
        <span className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-white/90">
          {isAuto && (
            <Sparkles
              aria-hidden="true"
              className="h-3 w-3 shrink-0 text-[#6d4aff] dark:text-[#9c82ff]"
            />
          )}
          <span>{selectedLabel}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 dark:text-white/45 ${
            open ? 'rotate-180 text-slate-800 dark:text-white/80' : ''
          }`}
        />
      </button>

      {menuPortal}
    </div>
  );
}
