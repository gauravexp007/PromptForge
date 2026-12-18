import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useAnimate, useReducedMotion } from 'motion/react';

/**
 * Motion tokens aligned with ui-ux-pro-max-skill timing/easing standards
 * (150-300ms micro-interactions, asymmetric ease-out enters / faster ease-in exits,
 * GPU-only transform & opacity) and MotionSites tactile spring choreography.
 */
export const MOTION_EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const MOTION_EASE_IN = [0.4, 0, 1, 1] as const;

export const SPRING_TACTILE = {
  type: 'spring' as const,
  stiffness: 480,
  damping: 34,
  mass: 0.8,
};

export const SPRING_GENTLE = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 30,
  mass: 0.9,
};

interface SpotlightCardProps {
  children: React.ReactNode;
  className?: string;
  as?: 'div' | 'article' | 'section' | 'button';
  interactive?: boolean;
  hoverLift?: boolean;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  ariaLabel?: string;
}

/**
 * Cursor-reactive liquid-glass spotlight surface.
 * Updates CSS custom properties (--mx, --my) directly via ref with zero React re-renders.
 */
export const SpotlightCard: React.FC<SpotlightCardProps> = ({
  children,
  className = '',
  as = 'div',
  interactive = false,
  hoverLift = true,
  onClick,
  type = 'button',
  ariaLabel,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const elRef = useRef<HTMLElement | null>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (prefersReducedMotion || e.pointerType === 'touch') return;
    const node = elRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    node.style.setProperty('--mx', `${x.toFixed(1)}px`);
    node.style.setProperty('--my', `${y.toFixed(1)}px`);
  };

  const motionProps = {
    onPointerMove: handlePointerMove,
    whileHover:
      !prefersReducedMotion && hoverLift
        ? { y: -3, transition: { duration: 0.2, ease: MOTION_EASE_OUT } }
        : undefined,
    whileTap:
      !prefersReducedMotion && (interactive || Boolean(onClick))
        ? { scale: 0.988, transition: { duration: 0.1, ease: MOTION_EASE_IN } }
        : undefined,
  };

  const combinedClass = `pf-spotlight-card relative ${className}`;

  if (as === 'button') {
    return (
      <motion.button
        ref={(node) => {
          elRef.current = node;
        }}
        type={type}
        onClick={onClick}
        aria-label={ariaLabel}
        className={combinedClass}
        {...motionProps}
      >
        {children}
      </motion.button>
    );
  }

  if (as === 'article') {
    return (
      <motion.article
        ref={(node) => {
          elRef.current = node;
        }}
        onClick={onClick}
        aria-label={ariaLabel}
        className={combinedClass}
        {...motionProps}
      >
        {children}
      </motion.article>
    );
  }

  if (as === 'section') {
    return (
      <motion.section
        ref={(node) => {
          elRef.current = node;
        }}
        onClick={onClick}
        aria-label={ariaLabel}
        className={combinedClass}
        {...motionProps}
      >
        {children}
      </motion.section>
    );
  }

  return (
    <motion.div
      ref={(node) => {
        elRef.current = node;
      }}
      onClick={onClick}
      aria-label={ariaLabel}
      className={combinedClass}
      {...motionProps}
    >
      {children}
    </motion.div>
  );
};

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  formatLocale?: boolean;
}

/**
 * Smooth ease-out tabular numeral interpolator for live KPI & timeframe transitions.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  formatLocale = false,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);

  useEffect(() => {
    if (prefersReducedMotion || fromRef.current === value) {
      fromRef.current = value;
      setDisplay(value);
      return;
    }

    const startVal = fromRef.current;
    const delta = value - startVal;
    const duration = 360;
    const startTime = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startVal + delta * eased;
      setDisplay(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        fromRef.current = value;
        setDisplay(value);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      fromRef.current = value;
    };
  }, [value, prefersReducedMotion]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : formatLocale
        ? Math.round(display).toLocaleString()
        : String(Math.round(display));

  return (
    <>
      {prefix}
      {formatted}
      {suffix}
    </>
  );
};

export interface ElasticSwitchOption<T extends string> {
  value: T;
  label: string;
}

interface ElasticGradientSwitchProps<T extends string> {
  options: readonly ElasticSwitchOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  buttonClassName?: string;
}

/**
 * Elastic, stretchy, bouncy segmented switch with a multi-stop transforming gradient pill.
 * Uses a single persistent pill element (measured via ResizeObserver) so CSS @property
 * gradient morphs and liquid squash-and-stretch flow seamlessly across switches and clicks.
 */
export function ElasticGradientSwitch<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
  buttonClassName = 'h-9 px-4 text-[13px]',
}: ElasticGradientSwitchProps<T>): React.ReactElement {
  const prefersReducedMotion = useReducedMotion();
  const [trackScope, animate] = useAnimate();
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const liquidRef = useRef<HTMLSpanElement | null>(null);
  const sheenRef = useRef<HTMLSpanElement | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const prevIndexRef = useRef<number>(-1);

  const [pillRect, setPillRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [isPulsing, setIsPulsing] = useState(false);

  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  const measureActivePill = useCallback(() => {
    const btn = buttonRefs.current[activeIndex];
    if (!btn) return;
    setPillRect({
      left: btn.offsetLeft,
      top: btn.offsetTop,
      width: btn.offsetWidth,
      height: btn.offsetHeight,
    });
  }, [activeIndex]);

  useLayoutEffect(() => {
    measureActivePill();
  }, [measureActivePill, options.length]);

  useEffect(() => {
    const track = trackScope.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measureActivePill();
    });
    ro.observe(track);
    for (const btn of buttonRefs.current) {
      if (btn) ro.observe(btn);
    }
    return () => ro.disconnect();
  }, [measureActivePill, trackScope, options.length]);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  const triggerGradientAndStretch = useCallback(
    (direction: number, isSwitch: boolean) => {
      if (prefersReducedMotion) return;

      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
      setIsPulsing(true);
      pulseTimerRef.current = window.setTimeout(() => {
        setIsPulsing(false);
        pulseTimerRef.current = null;
      }, 620);

      const liquidEl = liquidRef.current;
      const sheenEl = sheenRef.current;
      const trackEl = trackScope.current;

      if (liquidEl) {
        if (isSwitch) {
          void animate(
            liquidEl,
            {
              scaleX: [1, 1.12, 0.96, 1.02, 1],
              scaleY: [1, 0.91, 1.04, 0.99, 1],
              skewX: [0, direction * -3, direction * 1, 0],
            },
            {
              duration: 0.44,
              times: [0, 0.28, 0.58, 0.82, 1],
              ease: 'easeOut',
            }
          );
        } else {
          void animate(
            liquidEl,
            {
              scaleX: [1, 1.08, 0.96, 1.02, 1],
              scaleY: [1, 0.92, 1.04, 0.99, 1],
            },
            {
              duration: 0.36,
              times: [0, 0.28, 0.6, 0.84, 1],
              ease: 'easeOut',
            }
          );
        }
      }

      if (trackEl && isSwitch) {
        void animate(
          trackEl,
          {
            scaleY: [1, 0.986, 1.005, 1],
          },
          {
            duration: 0.36,
            times: [0, 0.32, 0.72, 1],
            ease: 'easeOut',
          }
        );
      }

      if (sheenEl) {
        void animate(
          sheenEl,
          {
            x: direction >= 0 ? ['-120%', '220%'] : ['220%', '-120%'],
            opacity: [0, 0.92, 0],
          },
          {
            duration: 0.54,
            ease: MOTION_EASE_OUT,
          }
        );
      }
    },
    [animate, prefersReducedMotion, trackScope]
  );

  // Also animate when value changes externally (e.g., keyboard/state)
  useEffect(() => {
    if (prevIndexRef.current !== -1 && prevIndexRef.current !== activeIndex) {
      const direction = activeIndex > prevIndexRef.current ? 1 : -1;
      triggerGradientAndStretch(direction, true);
    }
    prevIndexRef.current = activeIndex;
  }, [activeIndex, triggerGradientAndStretch]);

  const handleSelect = (optValue: T, idx: number) => {
    if (idx === activeIndex) {
      // Re-clicking active option triggers a crisp bouncy gradient shimmer pulse
      triggerGradientAndStretch(1, false);
      return;
    }
    onChange(optValue);
  };

  return (
    <div
      ref={trackScope}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative inline-flex max-w-full flex-wrap items-center overflow-hidden rounded-xl border border-slate-900/[0.09] bg-white/95 p-1 shadow-[0_4px_16px_rgba(15,23,42,0.05),inset_0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.1] dark:bg-[#16161b]/95 dark:shadow-[0_6px_20px_rgba(0,0,0,0.35),inset_0_1px_3px_rgba(0,0,0,0.45)] ${className}`}
    >
      {/* Persistent elastic sliding pill with bouncy spring & transforming gradient */}
      {pillRect && (
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{
            x: pillRect.left,
            y: pillRect.top,
            width: pillRect.width,
            height: pillRect.height,
          }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : {
                  x: { type: 'spring', stiffness: 360, damping: 24, mass: 0.85 },
                  y: { type: 'spring', stiffness: 360, damping: 24, mass: 0.85 },
                  width: { type: 'spring', stiffness: 340, damping: 24, mass: 0.85 },
                  height: { type: 'spring', stiffness: 340, damping: 24, mass: 0.85 },
                }
          }
          className="pointer-events-none absolute top-0 left-0 z-0 will-change-transform"
        >
          <span
            ref={liquidRef}
            data-variant={activeIndex % 4}
            data-pulse={isPulsing ? 'true' : 'false'}
            className="pf-elastic-gradient-pill relative block h-full w-full overflow-hidden rounded-[9px] will-change-transform"
          >
            <span
              ref={sheenRef}
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/45 to-transparent opacity-0"
            />
          </span>
        </motion.span>
      )}

      {options.map((opt, idx) => {
        const active = idx === activeIndex;
        return (
          <motion.button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            whileHover={
              prefersReducedMotion
                ? undefined
                : {
                    scaleX: [1, 1.045, 0.985, 1.015],
                    scaleY: [1, 0.955, 1.025, 1.005],
                    transition: { duration: 0.42, ease: MOTION_EASE_OUT },
                  }
            }
            whileTap={prefersReducedMotion ? undefined : { scaleX: 1.05, scaleY: 0.91 }}
            onClick={() => handleSelect(opt.value, idx)}
            className={`relative z-10 rounded-[9px] font-medium whitespace-nowrap transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${buttonClassName} ${
              active
                ? 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.22)]'
                : 'text-slate-600 hover:text-slate-950 dark:text-white/55 dark:hover:text-white/95'
            }`}
          >
            {!pillRect && active && (
              <span
                aria-hidden="true"
                data-variant={activeIndex % 4}
                className="pf-elastic-gradient-pill pointer-events-none absolute inset-0 -z-10 rounded-[9px]"
              />
            )}
            <motion.span
              animate={
                prefersReducedMotion
                  ? undefined
                  : {
                      scale: active ? 1.03 : 1,
                    }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 420, damping: 18 }
              }
              className="inline-block"
            >
              {opt.label}
            </motion.span>
          </motion.button>
        );
      })}
    </div>
  );
}

