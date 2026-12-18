import React from 'react';
import { motion } from 'motion/react';

interface TopBadgeProps {
  onClick?: () => void;
}

export const TopBadge: React.FC<TopBadgeProps> = ({ onClick }) => {
  return (
    <motion.button
      type="button"
      data-theme-section="buttons"
      onClick={onClick}
      whileHover={{ y: -2, scale: 1.01 }}
      whileTap={{ scale: 0.975 }}
      transition={{ type: 'spring', stiffness: 460, damping: 28 }}
      className="pf-sheen-btn group inline-flex items-center gap-2.5 rounded-full border border-slate-900/10 bg-white/[0.94] py-1.5 pl-2 pr-4 text-[13px] font-normal text-slate-700 shadow-[0_4px_16px_rgba(15,23,42,0.06)] transition-colors duration-200 hover:border-slate-900/20 hover:bg-white hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-[#18181c]/[0.92] dark:text-white/75 dark:shadow-none dark:hover:border-white/18 dark:hover:bg-[#202026] dark:hover:text-white/95"
    >
      <span
        aria-hidden="true"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#4285f4] via-[#7c5cff] to-[#ec4899] font-mono text-[10px] font-semibold tabular-nums text-white shadow-[0_0_12px_rgba(124,92,255,0.45)] transition-transform duration-200 ease-out group-hover:scale-110"
      >
        3×
      </span>
      <span className="whitespace-nowrap tracking-[-0.01em]">
        Build prompts with fewer tokens
      </span>
    </motion.button>
  );
};
