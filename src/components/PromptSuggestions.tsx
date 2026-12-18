import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { MOTION_EASE_IN, MOTION_EASE_OUT } from './MotionPrimitives';
import {
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  Gamepad2,
  Server,
  ShoppingBag,
  Smartphone,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import type { ModeKey, TargetKey } from '../types/prompt';

export interface QuickSuggestion {
  id: string;
  label: string;
  idea: string;
  target: TargetKey;
  mode: ModeKey;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
}

const QUICK_SUGGESTIONS: QuickSuggestion[] = [
  {
    id: 'mobile-app',
    label: 'Build a mobile app',
    idea: 'Build a touch-first habit and daily focus mobile app with streak tracking and offline support',
    target: 'mobile',
    mode: 'balanced',
    icon: Smartphone,
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'paas-platform',
    label: 'Build a PaaS platform',
    idea: 'Build a developer PaaS cloud deployment platform with Git-to-container builds, preview environments, encrypted env secrets, and live logs',
    target: 'paas',
    mode: 'detailed',
    icon: Server,
    iconColor: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    id: 'food-website',
    label: 'Food & menu website',
    idea: 'Create a modern food website with curated menu sections, chef highlights, and table reservations',
    target: 'web',
    mode: 'balanced',
    icon: UtensilsCrossed,
    iconColor: 'text-amber-600 dark:text-amber-400',
  },
  {
    id: 'clothing-store',
    label: 'Clothing storefront',
    idea: 'Create a clothing storefront website with lookbook hero, size filtering, and slide-over shopping bag',
    target: 'ecommerce',
    mode: 'balanced',
    icon: ShoppingBag,
    iconColor: 'text-pink-600 dark:text-pink-400',
  },
  {
    id: 'playable-worlds',
    label: 'Create playable worlds',
    idea: 'Build a 60fps 2D arcade space survival game with waves, power-ups, and particle effects',
    target: 'game',
    mode: 'balanced',
    icon: Gamepad2,
    iconColor: 'text-blue-600 dark:text-blue-400',
  },
  {
    id: 'ai-agent',
    label: 'Build an AI agent',
    idea: 'Build a code review AI agent that validates pull requests and outputs structured severity findings',
    target: 'agent',
    mode: 'detailed',
    icon: Bot,
    iconColor: 'text-violet-600 dark:text-violet-400',
  },
  {
    id: 'saas-dashboard',
    label: 'SaaS analytics dashboard',
    idea: 'Build a SaaS revenue analytics dashboard with KPI filters, cohort tables, and CSV export',
    target: 'saas',
    mode: 'detailed',
    icon: BarChart3,
    iconColor: 'text-cyan-600 dark:text-cyan-400',
  },
  {
    id: 'portfolio-site',
    label: 'Portfolio showcase',
    idea: 'Design a minimalist creative developer portfolio website with case studies and smooth transitions',
    target: 'web',
    mode: 'concise',
    icon: Sparkles,
    iconColor: 'text-indigo-600 dark:text-indigo-400',
  },
];

interface PromptSuggestionsProps {
  onSelect: (suggestion: QuickSuggestion) => void;
  disabled?: boolean;
}

export const PromptSuggestions: React.FC<PromptSuggestionsProps> = ({
  onSelect,
  disabled = false,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const updateScrollBounds = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollBounds();
    window.addEventListener('resize', updateScrollBounds);
    return () => window.removeEventListener('resize', updateScrollBounds);
  }, [updateScrollBounds]);

  const scrollByAmount = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  // True transparent alpha fade at scroll edges (never overlays a dark/black box over the glow)
  const maskImage = useMemo(() => {
    if (canScrollLeft && canScrollRight) {
      return 'linear-gradient(to right, transparent 0px, black 48px, black calc(100% - 56px), transparent 100%)';
    }
    if (canScrollRight) {
      return 'linear-gradient(to right, black 0px, black calc(100% - 56px), transparent 100%)';
    }
    if (canScrollLeft) {
      return 'linear-gradient(to right, transparent 0px, black 48px, black 100%)';
    }
    return 'none';
  }, [canScrollLeft, canScrollRight]);

  return (
    <div data-theme-section="suggestions" className="relative mt-5 w-full max-w-[760px]">
      {/* Left translucent scroll button (no black backdrop box) */}
      <AnimatePresence>
        {canScrollLeft && (
          <motion.button
            type="button"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.18, ease: MOTION_EASE_OUT } }}
            exit={{ opacity: 0, scale: 0.88, transition: { duration: 0.12, ease: MOTION_EASE_IN } }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
            onClick={() => scrollByAmount(-240)}
            aria-label="Scroll suggestions left"
            className="absolute left-0 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-slate-900/12 bg-white/95 text-slate-700 shadow-[0_4px_14px_rgba(15,23,42,0.12)] transition-colors duration-150 hover:border-slate-900/20 hover:bg-white hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/14 dark:bg-[#1c1c21]/95 dark:text-white/80 dark:shadow-[0_4px_16px_rgba(0,0,0,0.35)] dark:hover:border-white/25 dark:hover:bg-[#26262d] dark:hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Scrollable suggestion pill row with true alpha-transparent corner fade */}
      <div
        ref={scrollRef}
        onScroll={updateScrollBounds}
        role="list"
        aria-label="Prompt suggestions"
        style={{
          WebkitMaskImage: maskImage,
          maskImage,
        }}
        className="no-scrollbar flex items-center gap-2.5 overflow-x-auto py-1.5"
      >
        {QUICK_SUGGESTIONS.map((item, idx) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={item.id}
              type="button"
              role="listitem"
              disabled={disabled}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: {
                  duration: 0.28,
                  delay: Math.min(idx * 0.035, 0.22),
                  ease: MOTION_EASE_OUT,
                },
              }}
              whileHover={
                prefersReducedMotion || disabled
                  ? undefined
                  : { y: -2, transition: { duration: 0.16, ease: MOTION_EASE_OUT } }
              }
              whileTap={
                prefersReducedMotion || disabled
                  ? undefined
                  : { scale: 0.97, transition: { duration: 0.1, ease: MOTION_EASE_IN } }
              }
              onClick={() => onSelect(item)}
              className="group inline-flex h-[40px] shrink-0 items-center gap-2.5 rounded-full border border-slate-900/[0.09] bg-white/[0.94] px-4 text-[13.5px] font-medium text-slate-700 shadow-[0_2px_10px_rgba(15,23,42,0.04)] transition-colors duration-150 whitespace-nowrap hover:border-slate-900/20 hover:bg-white hover:text-slate-950 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/[0.1] dark:bg-[#18181c]/[0.92] dark:text-white/85 dark:shadow-none dark:hover:border-white/[0.22] dark:hover:bg-[#222228] dark:hover:text-white"
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition-transform duration-200 ease-out group-hover:scale-110 ${item.iconColor}`}
              />
              <span>{item.label}</span>
            </motion.button>
          );
        })}
      </div>

      {/* Right translucent scroll button (no black backdrop box) */}
      <AnimatePresence>
        {canScrollRight && (
          <motion.button
            type="button"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.18, ease: MOTION_EASE_OUT } }}
            exit={{ opacity: 0, scale: 0.88, transition: { duration: 0.12, ease: MOTION_EASE_IN } }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
            onClick={() => scrollByAmount(240)}
            aria-label="Scroll suggestions right"
            className="absolute right-0 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-slate-900/12 bg-white/95 text-slate-700 shadow-[0_4px_14px_rgba(15,23,42,0.12)] transition-colors duration-150 hover:border-slate-900/20 hover:bg-white hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/14 dark:bg-[#1c1c21]/95 dark:text-white/80 dark:shadow-[0_4px_16px_rgba(0,0,0,0.35)] dark:hover:border-white/25 dark:hover:bg-[#26262d] dark:hover:text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
};
