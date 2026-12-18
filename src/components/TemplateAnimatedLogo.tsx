import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { TemplateCategory, TemplateIconKey } from '../types/prompt';

interface TemplateAnimatedLogoProps {
  iconKey: TemplateIconKey;
  category: TemplateCategory;
  hovered: boolean;
}

export interface TemplateThemeStyle {
  glowRgbaDark: string;
  strokeClass: string;
  tintBgClass: string;
  emblemBorderClass?: string;
  iconDropShadow?: string;
}

export const TEMPLATE_CATEGORY_THEMES: Record<TemplateCategory, TemplateThemeStyle> = {
  food: {
    glowRgbaDark: 'rgba(251, 146, 60, 0.3)',
    strokeClass: 'text-orange-600 dark:text-amber-300',
    tintBgClass: 'from-amber-400/32 via-orange-500/18 to-orange-500/5',
    emblemBorderClass: 'border-amber-500/30 dark:border-amber-300/28',
    iconDropShadow: 'drop-shadow(0 2px 8px rgba(251, 146, 60, 0.45))',
  },
  restaurant: {
    glowRgbaDark: 'rgba(245, 158, 11, 0.3)',
    strokeClass: 'text-amber-700 dark:text-amber-200',
    tintBgClass: 'from-amber-300/32 via-rose-400/16 to-amber-500/5',
    emblemBorderClass: 'border-amber-500/30 dark:border-amber-200/26',
    iconDropShadow: 'drop-shadow(0 2px 8px rgba(245, 158, 11, 0.42))',
  },
  drinks: {
    glowRgbaDark: 'rgba(244, 114, 182, 0.3)',
    strokeClass: 'text-rose-600 dark:text-pink-300',
    tintBgClass: 'from-rose-400/32 via-pink-500/18 to-transparent',
    emblemBorderClass: 'border-rose-500/30 dark:border-pink-300/28',
    iconDropShadow: 'drop-shadow(0 2px 8px rgba(244, 114, 182, 0.45))',
  },
  fashion: {
    glowRgbaDark: 'rgba(232, 121, 249, 0.3)',
    strokeClass: 'text-fuchsia-700 dark:text-fuchsia-300',
    tintBgClass: 'from-fuchsia-400/32 via-rose-400/16 to-transparent',
    emblemBorderClass: 'border-fuchsia-500/30 dark:border-fuchsia-300/28',
    iconDropShadow: 'drop-shadow(0 2px 8px rgba(232, 121, 249, 0.45))',
  },
  portfolio: {
    glowRgbaDark: 'rgba(129, 140, 248, 0.3)',
    strokeClass: 'text-indigo-600 dark:text-indigo-300',
    tintBgClass: 'from-indigo-400/32 via-sky-400/16 to-transparent',
    emblemBorderClass: 'border-indigo-500/30 dark:border-indigo-300/28',
    iconDropShadow: 'drop-shadow(0 2px 8px rgba(129, 140, 248, 0.45))',
  },
  tech: {
    glowRgbaDark: 'rgba(56, 189, 248, 0.3)',
    strokeClass: 'text-sky-600 dark:text-sky-300',
    tintBgClass: 'from-sky-400/32 via-blue-500/16 to-transparent',
    emblemBorderClass: 'border-sky-500/30 dark:border-sky-300/28',
    iconDropShadow: 'drop-shadow(0 2px 8px rgba(56, 189, 248, 0.45))',
  },
  hospitality: {
    glowRgbaDark: 'rgba(45, 212, 191, 0.3)',
    strokeClass: 'text-teal-600 dark:text-teal-300',
    tintBgClass: 'from-teal-400/32 via-sky-400/16 to-transparent',
    emblemBorderClass: 'border-teal-500/30 dark:border-teal-300/28',
    iconDropShadow: 'drop-shadow(0 2px 8px rgba(45, 212, 191, 0.45))',
  },
  wellness: {
    glowRgbaDark: 'rgba(52, 211, 153, 0.3)',
    strokeClass: 'text-emerald-600 dark:text-emerald-300',
    tintBgClass: 'from-emerald-400/32 via-teal-400/16 to-transparent',
    emblemBorderClass: 'border-emerald-500/30 dark:border-emerald-300/28',
    iconDropShadow: 'drop-shadow(0 2px 8px rgba(52, 211, 153, 0.45))',
  },
  creative: {
    glowRgbaDark: 'rgba(167, 139, 250, 0.3)',
    strokeClass: 'text-violet-600 dark:text-violet-300',
    tintBgClass: 'from-violet-400/32 via-fuchsia-400/16 to-transparent',
    emblemBorderClass: 'border-violet-500/30 dark:border-violet-300/28',
    iconDropShadow: 'drop-shadow(0 2px 8px rgba(167, 139, 250, 0.45))',
  },
};

/**
 * Distinct per-template curated color identities so every template card displays
 * its own unique colored logo, tinted emblem tile, and matching ambient card glow.
 */
export const TEMPLATE_ICON_THEMES: Record<TemplateIconKey, TemplateThemeStyle> = {
  // FOOD — distinct warm gold, editorial rose-crimson, botanical emerald, fresh cyan-mint
  bakery: {
    glowRgbaDark: 'rgba(245, 158, 11, 0.34)',
    strokeClass: 'text-amber-600 dark:text-amber-300',
    tintBgClass: 'from-amber-400/38 via-orange-400/22 to-yellow-500/8',
    emblemBorderClass: 'border-amber-500/35 dark:border-amber-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(245, 158, 11, 0.5))',
  },
  recipe: {
    glowRgbaDark: 'rgba(244, 63, 94, 0.34)',
    strokeClass: 'text-rose-600 dark:text-rose-300',
    tintBgClass: 'from-rose-500/38 via-pink-500/20 to-orange-400/8',
    emblemBorderClass: 'border-rose-500/35 dark:border-rose-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(244, 63, 94, 0.5))',
  },
  produce: {
    glowRgbaDark: 'rgba(16, 185, 129, 0.34)',
    strokeClass: 'text-emerald-600 dark:text-emerald-300',
    tintBgClass: 'from-emerald-400/38 via-green-500/20 to-lime-400/8',
    emblemBorderClass: 'border-emerald-500/35 dark:border-emerald-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(16, 185, 129, 0.5))',
  },
  mealbox: {
    glowRgbaDark: 'rgba(6, 182, 212, 0.34)',
    strokeClass: 'text-cyan-600 dark:text-cyan-300',
    tintBgClass: 'from-cyan-400/38 via-teal-400/22 to-sky-400/8',
    emblemBorderClass: 'border-cyan-500/35 dark:border-cyan-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(6, 182, 212, 0.5))',
  },

  // RESTAURANT — distinct royal purple, coral salmon, ember orange-red, sapphire blue
  finedining: {
    glowRgbaDark: 'rgba(168, 85, 247, 0.34)',
    strokeClass: 'text-purple-600 dark:text-purple-300',
    tintBgClass: 'from-purple-500/38 via-fuchsia-500/20 to-violet-400/8',
    emblemBorderClass: 'border-purple-500/35 dark:border-purple-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(168, 85, 247, 0.5))',
  },
  sushi: {
    glowRgbaDark: 'rgba(249, 115, 22, 0.34)',
    strokeClass: 'text-orange-600 dark:text-orange-300',
    tintBgClass: 'from-orange-500/38 via-rose-400/22 to-amber-400/8',
    emblemBorderClass: 'border-orange-500/35 dark:border-orange-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(249, 115, 22, 0.5))',
  },
  bistro: {
    glowRgbaDark: 'rgba(239, 68, 68, 0.34)',
    strokeClass: 'text-red-600 dark:text-red-300',
    tintBgClass: 'from-red-500/38 via-orange-500/22 to-amber-500/8',
    emblemBorderClass: 'border-red-500/35 dark:border-red-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(239, 68, 68, 0.5))',
  },
  reservation: {
    glowRgbaDark: 'rgba(59, 130, 246, 0.34)',
    strokeClass: 'text-blue-600 dark:text-blue-300',
    tintBgClass: 'from-blue-500/38 via-indigo-400/22 to-sky-400/8',
    emblemBorderClass: 'border-blue-500/35 dark:border-blue-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(59, 130, 246, 0.5))',
  },

  // DRINKS — roasted caramel, neon magenta, matcha lime, burgundy wine
  coffee: {
    glowRgbaDark: 'rgba(217, 119, 6, 0.34)',
    strokeClass: 'text-amber-700 dark:text-amber-300',
    tintBgClass: 'from-amber-500/36 via-yellow-600/20 to-orange-500/8',
    emblemBorderClass: 'border-amber-600/35 dark:border-amber-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(217, 119, 6, 0.5))',
  },
  cocktail: {
    glowRgbaDark: 'rgba(236, 72, 153, 0.34)',
    strokeClass: 'text-pink-600 dark:text-pink-300',
    tintBgClass: 'from-pink-500/38 via-fuchsia-500/22 to-rose-400/8',
    emblemBorderClass: 'border-pink-500/35 dark:border-pink-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(236, 72, 153, 0.5))',
  },
  tea: {
    glowRgbaDark: 'rgba(34, 197, 94, 0.34)',
    strokeClass: 'text-green-600 dark:text-lime-300',
    tintBgClass: 'from-lime-400/36 via-emerald-500/22 to-green-500/8',
    emblemBorderClass: 'border-lime-500/35 dark:border-lime-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(34, 197, 94, 0.5))',
  },
  wine: {
    glowRgbaDark: 'rgba(190, 24, 93, 0.36)',
    strokeClass: 'text-rose-700 dark:text-fuchsia-300',
    tintBgClass: 'from-rose-600/38 via-purple-600/22 to-pink-500/8',
    emblemBorderClass: 'border-rose-600/35 dark:border-fuchsia-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(190, 24, 93, 0.52))',
  },

  // FASHION — orchid fuchsia, electric indigo, diamond sky, coral peach
  couture: {
    glowRgbaDark: 'rgba(217, 70, 239, 0.34)',
    strokeClass: 'text-fuchsia-600 dark:text-fuchsia-300',
    tintBgClass: 'from-fuchsia-500/38 via-purple-500/22 to-pink-400/8',
    emblemBorderClass: 'border-fuchsia-500/35 dark:border-fuchsia-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(217, 70, 239, 0.5))',
  },
  ecommerce: {
    glowRgbaDark: 'rgba(99, 102, 241, 0.34)',
    strokeClass: 'text-indigo-600 dark:text-indigo-300',
    tintBgClass: 'from-indigo-500/38 via-blue-500/22 to-violet-400/8',
    emblemBorderClass: 'border-indigo-500/35 dark:border-indigo-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(99, 102, 241, 0.5))',
  },
  jewelry: {
    glowRgbaDark: 'rgba(14, 165, 233, 0.34)',
    strokeClass: 'text-sky-600 dark:text-sky-300',
    tintBgClass: 'from-sky-400/38 via-cyan-400/22 to-indigo-400/8',
    emblemBorderClass: 'border-sky-500/35 dark:border-sky-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(14, 165, 233, 0.5))',
  },
  wardrobe: {
    glowRgbaDark: 'rgba(251, 113, 133, 0.34)',
    strokeClass: 'text-rose-600 dark:text-orange-200',
    tintBgClass: 'from-orange-400/38 via-rose-400/22 to-pink-400/8',
    emblemBorderClass: 'border-orange-400/35 dark:border-orange-200/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(251, 113, 133, 0.5))',
  },

  // PORTFOLIO — iris indigo, electric cyan, jade teal, neon violet-pink
  portfolio: {
    glowRgbaDark: 'rgba(99, 102, 241, 0.34)',
    strokeClass: 'text-indigo-600 dark:text-indigo-300',
    tintBgClass: 'from-indigo-500/38 via-violet-500/20 to-sky-400/8',
    emblemBorderClass: 'border-indigo-500/35 dark:border-indigo-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(99, 102, 241, 0.5))',
  },
  photography: {
    glowRgbaDark: 'rgba(6, 182, 212, 0.34)',
    strokeClass: 'text-cyan-600 dark:text-cyan-300',
    tintBgClass: 'from-cyan-400/38 via-sky-500/22 to-blue-400/8',
    emblemBorderClass: 'border-cyan-500/35 dark:border-cyan-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(6, 182, 212, 0.5))',
  },
  architecture: {
    glowRgbaDark: 'rgba(20, 184, 166, 0.34)',
    strokeClass: 'text-teal-600 dark:text-teal-300',
    tintBgClass: 'from-teal-400/38 via-emerald-400/22 to-cyan-400/8',
    emblemBorderClass: 'border-teal-500/35 dark:border-teal-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(20, 184, 166, 0.5))',
  },
  'creative-dev': {
    glowRgbaDark: 'rgba(139, 92, 246, 0.36)',
    strokeClass: 'text-violet-600 dark:text-violet-300',
    tintBgClass: 'from-violet-500/38 via-pink-500/22 to-fuchsia-400/8',
    emblemBorderClass: 'border-violet-500/35 dark:border-violet-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(139, 92, 246, 0.52))',
  },

  // TECH — cobalt blue, neon violet, bright sky, emerald mint, periwinkle, tangerine, matrix green, crimson shield
  saas: {
    glowRgbaDark: 'rgba(37, 99, 235, 0.34)',
    strokeClass: 'text-blue-600 dark:text-blue-300',
    tintBgClass: 'from-blue-500/38 via-sky-500/22 to-indigo-500/8',
    emblemBorderClass: 'border-blue-500/35 dark:border-blue-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(37, 99, 235, 0.5))',
  },
  agent: {
    glowRgbaDark: 'rgba(124, 58, 237, 0.36)',
    strokeClass: 'text-violet-600 dark:text-violet-300',
    tintBgClass: 'from-violet-500/38 via-cyan-400/22 to-indigo-500/8',
    emblemBorderClass: 'border-violet-500/35 dark:border-violet-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(124, 58, 237, 0.52))',
  },
  web: {
    glowRgbaDark: 'rgba(14, 165, 233, 0.34)',
    strokeClass: 'text-sky-600 dark:text-sky-300',
    tintBgClass: 'from-sky-400/38 via-blue-500/22 to-cyan-400/8',
    emblemBorderClass: 'border-sky-500/35 dark:border-sky-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(14, 165, 233, 0.5))',
  },
  mobile: {
    glowRgbaDark: 'rgba(16, 185, 129, 0.34)',
    strokeClass: 'text-emerald-600 dark:text-emerald-300',
    tintBgClass: 'from-emerald-400/38 via-teal-500/22 to-cyan-400/8',
    emblemBorderClass: 'border-emerald-500/35 dark:border-emerald-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(16, 185, 129, 0.5))',
  },
  desktop: {
    glowRgbaDark: 'rgba(99, 102, 241, 0.34)',
    strokeClass: 'text-indigo-600 dark:text-indigo-300',
    tintBgClass: 'from-indigo-500/38 via-purple-400/22 to-blue-400/8',
    emblemBorderClass: 'border-indigo-500/35 dark:border-indigo-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(99, 102, 241, 0.5))',
  },
  extension: {
    glowRgbaDark: 'rgba(249, 115, 22, 0.34)',
    strokeClass: 'text-orange-600 dark:text-orange-300',
    tintBgClass: 'from-orange-500/38 via-amber-400/22 to-rose-400/8',
    emblemBorderClass: 'border-orange-500/35 dark:border-orange-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(249, 115, 22, 0.5))',
  },
  cli: {
    glowRgbaDark: 'rgba(34, 197, 94, 0.34)',
    strokeClass: 'text-green-600 dark:text-green-300',
    tintBgClass: 'from-green-500/38 via-emerald-400/22 to-lime-400/8',
    emblemBorderClass: 'border-green-500/35 dark:border-green-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(34, 197, 94, 0.5))',
  },
  security: {
    glowRgbaDark: 'rgba(225, 29, 72, 0.34)',
    strokeClass: 'text-rose-600 dark:text-rose-300',
    tintBgClass: 'from-rose-500/38 via-red-500/22 to-pink-500/8',
    emblemBorderClass: 'border-rose-500/35 dark:border-rose-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(225, 29, 72, 0.5))',
  },

  // HOSPITALITY — golden key, ocean turquoise, sunset coral
  hotel: {
    glowRgbaDark: 'rgba(234, 179, 8, 0.34)',
    strokeClass: 'text-yellow-600 dark:text-yellow-300',
    tintBgClass: 'from-yellow-400/38 via-amber-400/22 to-orange-300/8',
    emblemBorderClass: 'border-yellow-500/35 dark:border-yellow-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(234, 179, 8, 0.5))',
  },
  travel: {
    glowRgbaDark: 'rgba(6, 182, 212, 0.34)',
    strokeClass: 'text-cyan-600 dark:text-cyan-300',
    tintBgClass: 'from-cyan-400/38 via-teal-400/22 to-blue-400/8',
    emblemBorderClass: 'border-cyan-500/35 dark:border-cyan-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(6, 182, 212, 0.5))',
  },
  villa: {
    glowRgbaDark: 'rgba(251, 146, 60, 0.34)',
    strokeClass: 'text-orange-600 dark:text-amber-300',
    tintBgClass: 'from-orange-400/38 via-rose-400/22 to-yellow-400/8',
    emblemBorderClass: 'border-orange-400/35 dark:border-amber-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(251, 146, 60, 0.5))',
  },

  // WELLNESS — sage emerald, dewy rose-pink, twilight lavender
  wellness: {
    glowRgbaDark: 'rgba(16, 185, 129, 0.34)',
    strokeClass: 'text-emerald-600 dark:text-emerald-300',
    tintBgClass: 'from-emerald-400/38 via-teal-400/22 to-green-400/8',
    emblemBorderClass: 'border-emerald-500/35 dark:border-emerald-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(16, 185, 129, 0.5))',
  },
  skincare: {
    glowRgbaDark: 'rgba(244, 114, 182, 0.34)',
    strokeClass: 'text-pink-600 dark:text-pink-300',
    tintBgClass: 'from-pink-400/38 via-rose-400/22 to-fuchsia-300/8',
    emblemBorderClass: 'border-pink-400/35 dark:border-pink-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(244, 114, 182, 0.5))',
  },
  mindfulness: {
    glowRgbaDark: 'rgba(139, 92, 246, 0.34)',
    strokeClass: 'text-violet-600 dark:text-violet-300',
    tintBgClass: 'from-violet-400/38 via-indigo-400/22 to-purple-400/8',
    emblemBorderClass: 'border-violet-400/35 dark:border-violet-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(139, 92, 246, 0.5))',
  },

  // CREATIVE & MEDIA — neon arcade fuchsia, synthwave cyan-violet, cinema crimson-gold
  game: {
    glowRgbaDark: 'rgba(192, 38, 211, 0.36)',
    strokeClass: 'text-fuchsia-600 dark:text-fuchsia-300',
    tintBgClass: 'from-fuchsia-500/38 via-purple-500/22 to-pink-400/8',
    emblemBorderClass: 'border-fuchsia-500/35 dark:border-fuchsia-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(192, 38, 211, 0.52))',
  },
  music: {
    glowRgbaDark: 'rgba(56, 189, 248, 0.36)',
    strokeClass: 'text-sky-600 dark:text-cyan-300',
    tintBgClass: 'from-cyan-400/38 via-indigo-500/22 to-violet-400/8',
    emblemBorderClass: 'border-cyan-500/35 dark:border-cyan-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(56, 189, 248, 0.52))',
  },
  film: {
    glowRgbaDark: 'rgba(220, 38, 38, 0.34)',
    strokeClass: 'text-red-600 dark:text-amber-300',
    tintBgClass: 'from-red-500/38 via-amber-500/22 to-orange-400/8',
    emblemBorderClass: 'border-red-500/35 dark:border-amber-300/35',
    iconDropShadow: 'drop-shadow(0 2px 9px rgba(220, 38, 38, 0.5))',
  },
};

export function getTemplateTheme(
  iconKey: TemplateIconKey,
  category: TemplateCategory
): TemplateThemeStyle {
  return TEMPLATE_ICON_THEMES[iconKey] ?? TEMPLATE_CATEGORY_THEMES[category] ?? TEMPLATE_CATEGORY_THEMES.tech;
}

const SPRING_LOGO = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 22,
  mass: 0.75,
};

export const TemplateAnimatedLogo: React.FC<TemplateAnimatedLogoProps> = ({
  iconKey,
  category,
  hovered,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const active = hovered && !prefersReducedMotion;
  const theme = getTemplateTheme(iconKey, category);

  return (
    <div
      aria-hidden="true"
      className={`pf-frost-emblem relative flex h-13 w-13 shrink-0 items-center justify-center overflow-hidden rounded-2xl border transition-colors duration-300 ${
        theme.emblemBorderClass ?? ''
      }`}
    >
      <motion.span
        animate={{
          opacity: active ? 1 : 0.68,
          scale: active ? 1.14 : 1,
        }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className={`pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-br ${theme.tintBgClass}`}
      />

      <motion.div
        animate={{
          scale: active ? 1.09 : 1,
          y: active ? -1 : 0,
        }}
        transition={SPRING_LOGO}
        style={{ filter: theme.iconDropShadow }}
        className={`relative z-10 flex h-7 w-7 items-center justify-center ${theme.strokeClass}`}
      >
        {/* ================= FOOD ================= */}
        {iconKey === 'bakery' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M10.5 7.5C10.5 5.8 11.8 4.8 11.8 3.5M14.2 7C14.2 5.3 15.5 4.3 15.5 3M17.8 7.8C17.8 6.2 19 5.3 19 4"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinecap="round"
              animate={active ? { y: -2.2, opacity: 1 } : { y: 0, opacity: 0.5 }}
              transition={SPRING_LOGO}
            />
            <motion.path
              d="M4.5 18.5C4.5 13 8.8 9.8 14 9.8C19.2 9.8 23.5 13 23.5 18.5C23.5 21 21.5 22.8 18.8 22.8H9.2C6.5 22.8 4.5 21 4.5 18.5Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.6"
              animate={active ? { scaleY: 1.05 } : { scaleY: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 22px' }}
            />
            <motion.path
              d="M9.5 12.2L11.5 16.2M14 11.5L15.4 16M18.2 12.4L19.4 16"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              animate={active ? { y: -0.6 } : { y: 0 }}
              transition={SPRING_LOGO}
            />
          </svg>
        )}

        {iconKey === 'recipe' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <path
              d="M4.5 6.5C4.5 5.4 5.4 4.5 6.5 4.5H12C13.1 4.5 14 5.4 14 6.5V22.5C14 21.4 13.1 20.5 12 20.5H6.5C5.4 20.5 4.5 21.4 4.5 22.5V6.5Z"
              fill="currentColor"
              fillOpacity="0.12"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <motion.path
              d="M14 6.5C14 5.4 14.9 4.5 16 4.5H21.5C22.6 4.5 23.5 5.4 23.5 6.5V22.5C23.5 21.4 22.6 20.5 21.5 20.5H16C14.9 20.5 14 21.4 14 22.5V6.5Z"
              fill="currentColor"
              fillOpacity="0.2"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
              animate={active ? { rotate: 5, x: 0.8 } : { rotate: 0, x: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 14px' }}
            />
            <motion.path
              d="M7.5 9.5H11M7.5 13H10.5M17 9.5H20.5M17 13H20"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              animate={active ? { opacity: 1 } : { opacity: 0.65 }}
              transition={SPRING_LOGO}
            />
          </svg>
        )}

        {iconKey === 'produce' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M14 23.5V12.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              animate={active ? { scaleY: 1.08 } : { scaleY: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 23.5px' }}
            />
            <motion.path
              d="M14 14.5C8.5 14.5 5.5 10.6 5.5 5.8C10.5 5.8 14 8.8 14 14.5Z"
              fill="currentColor"
              fillOpacity="0.18"
              stroke="currentColor"
              strokeWidth="1.55"
              strokeLinejoin="round"
              animate={active ? { rotate: -10, scale: 1.06 } : { rotate: 0, scale: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 14.5px' }}
            />
            <motion.path
              d="M14 16.5C19.5 16.5 22.5 12.6 22.5 7.8C17.5 7.8 14 10.8 14 16.5Z"
              fill="currentColor"
              fillOpacity="0.3"
              stroke="currentColor"
              strokeWidth="1.55"
              strokeLinejoin="round"
              animate={active ? { rotate: 10, scale: 1.06 } : { rotate: 0, scale: 1 }}
              transition={{ ...SPRING_LOGO, delay: 0.04 }}
              style={{ transformOrigin: '14px 16.5px' }}
            />
          </svg>
        )}

        {iconKey === 'mealbox' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M5 13.5H23C22.4 19 18.6 22.5 14 22.5C9.4 22.5 5.6 19 5 13.5Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <motion.circle
              cx="10.2"
              cy="10"
              r="2.3"
              fill="currentColor"
              fillOpacity="0.45"
              animate={active ? { y: -2.2 } : { y: 0 }}
              transition={SPRING_LOGO}
            />
            <motion.circle
              cx="14.5"
              cy="9.2"
              r="2.5"
              fill="currentColor"
              fillOpacity="0.8"
              animate={active ? { y: -3 } : { y: 0 }}
              transition={{ ...SPRING_LOGO, delay: 0.04 }}
            />
            <motion.circle
              cx="18.6"
              cy="10.2"
              r="2"
              fill="currentColor"
              fillOpacity="0.55"
              animate={active ? { y: -2 } : { y: 0 }}
              transition={{ ...SPRING_LOGO, delay: 0.08 }}
            />
          </svg>
        )}

        {/* ================= RESTAURANT ================= */}
        {iconKey === 'finedining' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.g
              animate={active ? { y: -2.8, rotate: -4 } : { y: 0, rotate: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 18px' }}
            >
              <circle cx="14" cy="7.2" r="1.5" fill="currentColor" />
              <path
                d="M5.5 18.5C5.5 13.2 9.3 9.2 14 9.2C18.7 9.2 22.5 13.2 22.5 18.5"
                fill="currentColor"
                fillOpacity="0.15"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </motion.g>
            <line
              x1="3.5"
              y1="20.8"
              x2="24.5"
              y2="20.8"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        )}

        {iconKey === 'sushi' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M5 17.5C5 14 8.8 11.5 14 11.5C19.2 11.5 23 14 23 17.5C23 20.5 19.2 22.5 14 22.5C8.8 22.5 5 20.5 5 17.5Z"
              fill="currentColor"
              fillOpacity="0.15"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <ellipse
              cx="14"
              cy="15.8"
              rx="5.2"
              ry="2.2"
              fill="currentColor"
              fillOpacity="0.55"
            />
            <motion.line
              x1="4.5"
              y1="6.5"
              x2="23.5"
              y2="10.2"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              animate={active ? { rotate: -7, y: -1.4 } : { rotate: 0, y: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '23.5px 10.2px' }}
            />
            <motion.line
              x1="5.5"
              y1="10.2"
              x2="23.5"
              y2="12"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              animate={active ? { rotate: 4, y: -0.6 } : { rotate: 0, y: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '23.5px 12px' }}
            />
          </svg>
        )}

        {iconKey === 'bistro' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M14 4.2C14 4.2 19.5 8.8 19.5 14.5C19.5 18 17 20.8 14 20.8C11 20.8 8.5 18 8.5 14.5C8.5 11.8 10 9.6 11.2 8.2C11.4 10.5 12.6 11.4 13.2 11.6C12.8 8.8 14 4.2 14 4.2Z"
              fill="currentColor"
              fillOpacity="0.2"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
              animate={active ? { scale: 1.1, y: -1.5 } : { scale: 1, y: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 20px' }}
            />
            <line
              x1="6"
              y1="23.8"
              x2="22"
              y2="23.8"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeOpacity="0.7"
            />
          </svg>
        )}

        {iconKey === 'reservation' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <rect
              x="4"
              y="5.5"
              width="20"
              height="18.5"
              rx="4"
              fill="currentColor"
              fillOpacity="0.1"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <line x1="4" y1="10.8" x2="24" y2="10.8" stroke="currentColor" strokeWidth="1.35" strokeOpacity="0.45" />
            <line x1="9.5" y1="3.5" x2="9.5" y2="7.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="18.5" y1="3.5" x2="18.5" y2="7.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <motion.path
              d="M10.2 16.8L12.8 19.4L18.2 14"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              animate={active ? { pathLength: 1, scale: 1.1 } : { pathLength: 0.85, scale: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 16.8px' }}
            />
          </svg>
        )}

        {/* ================= DRINKS ================= */}
        {iconKey === 'coffee' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M9.5 8C9.5 6.4 10.6 5.4 10.6 4M13.5 7.5C13.5 5.9 14.6 4.9 14.6 3.5"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              animate={active ? { y: -2.4, opacity: 1 } : { y: 0, opacity: 0.55 }}
              transition={SPRING_LOGO}
            />
            <path
              d="M5.5 11H18.5V16.8C18.5 20.1 15.8 22.8 12.5 22.8H11.5C8.2 22.8 5.5 20.1 5.5 16.8V11Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <motion.path
              d="M18.5 12.6H20.8C22.3 12.6 23.4 13.7 23.4 15.2C23.4 16.7 22.3 17.8 20.8 17.8H18.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              animate={active ? { x: 0.6 } : { x: 0 }}
              transition={SPRING_LOGO}
            />
            <line x1="6.5" y1="25" x2="17.5" y2="25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.6" />
          </svg>
        )}

        {iconKey === 'cocktail' && (
          <motion.svg
            viewBox="0 0 28 28"
            fill="none"
            className="h-7 w-7 overflow-visible"
            animate={active ? { rotate: -7, y: -1 } : { rotate: 0, y: 0 }}
            transition={SPRING_LOGO}
          >
            <path
              d="M5.5 7H22.5L14 16.5L5.5 7Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <line x1="14" y1="16.5" x2="14" y2="23.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="9.8" y1="23.5" x2="18.2" y2="23.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <motion.circle
              cx="16.5"
              cy="10.2"
              r="1.9"
              fill="currentColor"
              animate={active ? { y: -1.6, scale: 1.15 } : { y: 0, scale: 1 }}
              transition={SPRING_LOGO}
            />
          </motion.svg>
        )}

        {iconKey === 'tea' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M5 13C5 18.8 8.8 22.5 14 22.5C19.2 22.5 23 18.8 23 13H5Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <motion.path
              d="M14 10.5C14 6.5 17 4.2 20.5 4.2C20.5 7.8 18 10.5 14 10.5Z"
              fill="currentColor"
              fillOpacity="0.45"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
              animate={active ? { rotate: 12, y: -1.5 } : { rotate: 0, y: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 10.5px' }}
            />
            <motion.circle
              cx="10.5"
              cy="9.2"
              r="1.2"
              fill="currentColor"
              animate={active ? { y: -2, opacity: 1 } : { y: 0, opacity: 0.55 }}
              transition={{ ...SPRING_LOGO, delay: 0.05 }}
            />
          </svg>
        )}

        {iconKey === 'wine' && (
          <motion.svg
            viewBox="0 0 28 28"
            fill="none"
            className="h-7 w-7 overflow-visible"
            animate={active ? { rotate: 6 } : { rotate: 0 }}
            transition={SPRING_LOGO}
          >
            <path
              d="M9 4.5H19V11.2C19 14.3 16.8 16.8 14 16.8C11.2 16.8 9 14.3 9 11.2V4.5Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <motion.path
              d="M9.5 10.8C11.5 9.8 16.5 11.8 18.5 10.8V11.2C18.5 14 16.5 16.2 14 16.2C11.5 16.2 9.5 14 9.5 11.2V10.8Z"
              fill="currentColor"
              fillOpacity="0.55"
              animate={active ? { y: -1.2 } : { y: 0 }}
              transition={SPRING_LOGO}
            />
            <line x1="14" y1="16.8" x2="14" y2="23.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="10" y1="23.5" x2="18" y2="23.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </motion.svg>
        )}

        {/* ================= FASHION ================= */}
        {iconKey === 'couture' && (
          <motion.svg
            viewBox="0 0 28 28"
            fill="none"
            className="h-7 w-7 overflow-visible"
            animate={active ? { rotate: [0, -6, 4, 0] } : { rotate: 0 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: '14px 5px' }}
          >
            <path
              d="M14 8.5C14 6.6 15.8 6.5 15.8 5.2C15.8 4.2 15 3.5 14 3.5C13 3.5 12.2 4.2 12.2 5.2"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M14 8.8L4.5 15.2C3.8 15.7 4.1 16.8 5 16.8H23C23.9 16.8 24.2 15.7 23.5 15.2L14 8.8Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <motion.path
              d="M9 17V22.5M19 17V22.5M9 22.5H19"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeOpacity="0.65"
              animate={active ? { y: 0.8 } : { y: 0 }}
              transition={SPRING_LOGO}
            />
          </motion.svg>
        )}

        {iconKey === 'ecommerce' && (
          <motion.svg
            viewBox="0 0 28 28"
            fill="none"
            className="h-7 w-7 overflow-visible"
            animate={active ? { rotate: [0, -7, 4, 0] } : { rotate: 0 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.path
              d="M10 10V7.8C10 5.6 11.8 3.8 14 3.8C16.2 3.8 18 5.6 18 7.8V10"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              animate={active ? { y: -1.5 } : { y: 0 }}
              transition={SPRING_LOGO}
            />
            <path
              d="M5.8 10H22.2L20.8 22.6C20.6 24 19.5 25 18.1 25H9.9C8.5 25 7.4 24 7.2 22.6L5.8 10Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <motion.path
              d="M14 14L14.9 16.4L17.3 17.3L14.9 18.2L14 20.6L13.1 18.2L10.7 17.3L13.1 16.4L14 14Z"
              fill="currentColor"
              animate={active ? { scale: 1.24, rotate: 45 } : { scale: 0.9, rotate: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 17.3px' }}
            />
          </motion.svg>
        )}

        {iconKey === 'jewelry' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M8.5 6H19.5L23.5 11.5L14 23.2L4.5 11.5L8.5 6Z"
              fill="currentColor"
              fillOpacity="0.15"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
              animate={active ? { scale: 1.07, y: -1 } : { scale: 1, y: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 14px' }}
            />
            <path
              d="M4.8 11.5H23.2M9.5 11.5L14 23L18.5 11.5M8.8 6.2L9.5 11.5L14 6.2L18.5 11.5L19.2 6.2"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeOpacity="0.55"
            />
            <motion.path
              d="M22.5 3.5L23.1 5L24.6 5.6L23.1 6.2L22.5 7.7L21.9 6.2L20.4 5.6L21.9 5L22.5 3.5Z"
              fill="currentColor"
              animate={active ? { scale: 1.35, rotate: 45, opacity: 1 } : { scale: 0.7, rotate: 0, opacity: 0.5 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '22.5px 5.6px' }}
            />
          </svg>
        )}

        {iconKey === 'wardrobe' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <rect x="4" y="4.5" width="9" height="9" rx="2.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.5" />
            <motion.rect
              x="15"
              y="4.5"
              width="9"
              height="9"
              rx="2.5"
              fill="currentColor"
              fillOpacity="0.32"
              stroke="currentColor"
              strokeWidth="1.5"
              animate={active ? { x: 1.2, y: -1.2 } : { x: 0, y: 0 }}
              transition={SPRING_LOGO}
            />
            <motion.rect
              x="4"
              y="15.5"
              width="9"
              height="8.5"
              rx="2.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeOpacity="0.65"
              animate={active ? { x: -1, y: 1 } : { x: 0, y: 0 }}
              transition={SPRING_LOGO}
            />
            <rect x="15" y="15.5" width="9" height="8.5" rx="2.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        )}

        {/* ================= PORTFOLIO ================= */}
        {iconKey === 'portfolio' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <rect x="3.5" y="4.5" width="21" height="19" rx="4" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.55" />
            <motion.rect
              x="6.5"
              y="7.8"
              width="7.5"
              height="12.4"
              rx="2"
              fill="currentColor"
              fillOpacity="0.22"
              stroke="currentColor"
              strokeWidth="1.3"
              animate={active ? { y: -1 } : { y: 0 }}
              transition={SPRING_LOGO}
            />
            <motion.rect
              x="16"
              y="7.8"
              width="5.5"
              height="5.5"
              rx="1.6"
              fill="currentColor"
              animate={active ? { y: -1.4, scale: 1.08 } : { y: 0, scale: 1 }}
              transition={{ ...SPRING_LOGO, delay: 0.04 }}
              style={{ transformOrigin: '18.75px 10.5px' }}
            />
            <motion.rect
              x="16"
              y="15.2"
              width="5.5"
              height="5"
              rx="1.6"
              fill="currentColor"
              fillOpacity="0.45"
              animate={active ? { y: 0.8 } : { y: 0 }}
              transition={{ ...SPRING_LOGO, delay: 0.08 }}
            />
          </svg>
        )}

        {iconKey === 'photography' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <path
              d="M4.5 9.5C4.5 8.1 5.6 7 7 7H9.2L10.8 4.8H17.2L18.8 7H21C22.4 7 23.5 8.1 23.5 9.5V20C23.5 21.4 22.4 22.5 21 22.5H7C5.6 22.5 4.5 21.4 4.5 20V9.5Z"
              fill="currentColor"
              fillOpacity="0.12"
              stroke="currentColor"
              strokeWidth="1.55"
              strokeLinejoin="round"
            />
            <motion.circle
              cx="14"
              cy="14.6"
              r="4.2"
              stroke="currentColor"
              strokeWidth="1.55"
              animate={active ? { scale: 1.16, rotate: 45 } : { scale: 1, rotate: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 14.6px' }}
            />
            <motion.circle
              cx="14"
              cy="14.6"
              r="1.6"
              fill="currentColor"
              animate={active ? { scale: 0.72 } : { scale: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 14.6px' }}
            />
          </svg>
        )}

        {iconKey === 'architecture' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M5 23.5V11L14 4.5L23 11V23.5"
              fill="currentColor"
              fillOpacity="0.12"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
              animate={active ? { y: -1 } : { y: 0 }}
              transition={SPRING_LOGO}
            />
            <motion.path
              d="M10.5 23.5V15.5C10.5 13.6 12.1 12 14 12C15.9 12 17.5 13.6 17.5 15.5V23.5"
              fill="currentColor"
              fillOpacity="0.32"
              stroke="currentColor"
              strokeWidth="1.5"
              animate={active ? { scaleY: 1.08 } : { scaleY: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 23.5px' }}
            />
            <line x1="3.5" y1="23.5" x2="24.5" y2="23.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        )}

        {iconKey === 'creative-dev' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M10 9L5 14L10 19"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              animate={active ? { x: -2 } : { x: 0 }}
              transition={SPRING_LOGO}
            />
            <motion.path
              d="M18 9L23 14L18 19"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              animate={active ? { x: 2 } : { x: 0 }}
              transition={SPRING_LOGO}
            />
            <motion.path
              d="M14 9.5L15 12.8L18.3 13.8L15 14.8L14 18.1L13 14.8L9.7 13.8L13 12.8L14 9.5Z"
              fill="currentColor"
              animate={active ? { rotate: 90, scale: 1.18 } : { rotate: 0, scale: 0.92 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 13.8px' }}
            />
          </svg>
        )}

        {/* ================= TECH ================= */}
        {iconKey === 'saas' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <rect x="2.5" y="3.5" width="23" height="21" rx="4.5" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.45" />
            <motion.rect
              x="6.5"
              width="3"
              rx="1.2"
              fill="currentColor"
              fillOpacity="0.55"
              animate={active ? { y: 12.5, height: 8.5 } : { y: 15, height: 6 }}
              transition={{ ...SPRING_LOGO, delay: 0 }}
            />
            <motion.rect
              x="12.5"
              width="3"
              rx="1.2"
              fill="currentColor"
              fillOpacity="0.82"
              animate={active ? { y: 8.5, height: 12.5 } : { y: 12, height: 9 }}
              transition={{ ...SPRING_LOGO, delay: 0.04 }}
            />
            <motion.rect
              x="18.5"
              width="3"
              rx="1.2"
              fill="currentColor"
              animate={active ? { y: 6.5, height: 14.5 } : { y: 9.5, height: 11.5 }}
              transition={{ ...SPRING_LOGO, delay: 0.08 }}
            />
            <motion.path
              d="M6.5 11.5L12.5 8.5L16.5 10L21.5 5.8"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              animate={active ? { pathLength: 1, y: -1.2, opacity: 1 } : { pathLength: 0.78, y: 0, opacity: 0.7 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            />
          </svg>
        )}

        {iconKey === 'mobile' && (
          <motion.svg
            viewBox="0 0 28 28"
            fill="none"
            className="h-7 w-7 overflow-visible"
            animate={active ? { rotate: -6, y: -1 } : { rotate: 0, y: 0 }}
            transition={SPRING_LOGO}
          >
            <rect x="7.5" y="2.5" width="13" height="23" rx="3.5" stroke="currentColor" strokeWidth="1.6" />
            <line x1="12" y1="5.2" x2="16" y2="5.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeOpacity="0.55" />
            <motion.rect
              x="10"
              y="8.5"
              width="8"
              height="5"
              rx="1.5"
              fill="currentColor"
              fillOpacity="0.3"
              stroke="currentColor"
              strokeWidth="1.1"
              animate={active ? { y: -1.2, scale: 1.04 } : { y: 0, scale: 1 }}
              transition={{ ...SPRING_LOGO, delay: 0.03 }}
            />
            <motion.rect
              x="10"
              y="15.5"
              width="8"
              height="3.2"
              rx="1.2"
              fill="currentColor"
              fillOpacity="0.72"
              animate={active ? { y: -1.8, opacity: 1 } : { y: 0, opacity: 0.65 }}
              transition={{ ...SPRING_LOGO, delay: 0.07 }}
            />
            <line x1="11.5" y1="22.4" x2="16.5" y2="22.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </motion.svg>
        )}

        {iconKey === 'web' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <rect x="2.5" y="4" width="23" height="20" rx="4" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.55" />
            <line x1="2.5" y1="9.2" x2="25.5" y2="9.2" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.4" />
            <circle cx="6.2" cy="6.6" r="1" fill="currentColor" fillOpacity="0.7" />
            <circle cx="9.2" cy="6.6" r="1" fill="currentColor" fillOpacity="0.5" />
            <motion.rect
              x="6"
              y="12.2"
              height="2.6"
              rx="1.3"
              fill="currentColor"
              animate={active ? { width: 14.5 } : { width: 10 }}
              transition={SPRING_LOGO}
            />
            <motion.rect
              x="6"
              y="16.6"
              width="6.5"
              height="4"
              rx="1.5"
              fill="currentColor"
              fillOpacity="0.35"
              stroke="currentColor"
              strokeWidth="1.1"
              animate={active ? { x: 2.2, scale: 1.06 } : { x: 0, scale: 1 }}
              transition={{ ...SPRING_LOGO, delay: 0.04 }}
            />
            <motion.circle
              cx="19.5"
              cy="18.6"
              r="2.2"
              fill="currentColor"
              animate={active ? { scale: 1.25, opacity: 1 } : { scale: 0.9, opacity: 0.55 }}
              transition={{ ...SPRING_LOGO, delay: 0.06 }}
              style={{ transformOrigin: '19.5px 18.6px' }}
            />
          </svg>
        )}

        {iconKey === 'desktop' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <rect x="2.5" y="4" width="23" height="18" rx="3.5" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.6" />
            <line x1="10" y1="25" x2="18" y2="25" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.7" />
            <motion.line
              x1="12.5"
              y1="4.5"
              x2="12.5"
              y2="21.5"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeOpacity="0.45"
              animate={active ? { x: 1.8 } : { x: 0 }}
              transition={SPRING_LOGO}
            />
            <motion.path
              d="M5.8 9.2H9.8M5.8 13H9.2M5.8 16.8H8.4"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              animate={active ? { x: 0.8, opacity: 1 } : { x: 0, opacity: 0.65 }}
              transition={SPRING_LOGO}
            />
            <motion.path
              d="M15.8 9.4H22M15.8 13.2H20.6M15.8 17H21.6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              animate={active ? { x: 1.2, opacity: 1 } : { x: 0, opacity: 0.85 }}
              transition={{ ...SPRING_LOGO, delay: 0.05 }}
            />
          </svg>
        )}

        {iconKey === 'extension' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <rect x="4" y="12" width="10" height="10" rx="2.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.5" />
            <rect x="14" y="12" width="9.5" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.55" />
            <motion.rect
              x="14"
              y="4"
              width="9.5"
              height="8"
              rx="2.5"
              fill="currentColor"
              fillOpacity="0.34"
              stroke="currentColor"
              strokeWidth="1.5"
              animate={active ? { x: 2, y: -2, rotate: 6 } : { x: 0, y: 0, rotate: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '18.75px 8px' }}
            />
            <motion.circle
              cx="9"
              cy="8"
              r="2.2"
              fill="currentColor"
              animate={active ? { scale: 1.25, opacity: 1 } : { scale: 0.9, opacity: 0.6 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '9px 8px' }}
            />
          </svg>
        )}

        {iconKey === 'cli' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <rect x="2.5" y="4.5" width="23" height="19" rx="4" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.5" />
            <motion.path
              d="M7.5 11L11.5 14L7.5 17"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              animate={active ? { x: 1.8 } : { x: 0 }}
              transition={SPRING_LOGO}
            />
            <motion.line
              x1="14"
              y1="17"
              x2="20"
              y2="17"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              animate={active ? { opacity: [1, 0.25, 1], x: 1.2 } : { opacity: 0.75, x: 0 }}
              transition={
                active
                  ? { opacity: { duration: 0.85, repeat: Infinity, ease: 'easeInOut' }, x: SPRING_LOGO }
                  : { duration: 0.2 }
              }
            />
          </svg>
        )}

        {iconKey === 'agent' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.g
              animate={active ? { rotate: 90 } : { rotate: 0 }}
              transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
              style={{ transformOrigin: '14px 14px' }}
            >
              <circle cx="14" cy="14" r="9.5" stroke="currentColor" strokeWidth="1.35" strokeDasharray="4 3.5" strokeOpacity="0.65" />
              <circle cx="14" cy="4.5" r="1.7" fill="currentColor" />
              <circle cx="23.5" cy="14" r="1.4" fill="currentColor" fillOpacity="0.7" />
              <circle cx="4.5" cy="14" r="1.4" fill="currentColor" fillOpacity="0.7" />
            </motion.g>
            <motion.path
              d="M14 8.2L15.6 12.4L19.8 14L15.6 15.6L14 19.8L12.4 15.6L8.2 14L12.4 12.4L14 8.2Z"
              fill="currentColor"
              animate={active ? { scale: 1.18, rotate: -45 } : { scale: 0.94, rotate: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 14px' }}
            />
          </svg>
        )}

        {iconKey === 'security' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M14 3.8L22 7.2V13.8C22 18.8 18.5 22.8 14 24.4C9.5 22.8 6 18.8 6 13.8V7.2L14 3.8Z"
              fill="currentColor"
              fillOpacity="0.15"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
              animate={active ? { scale: 1.06 } : { scale: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 14px' }}
            />
            <motion.path
              d="M10.5 14L12.9 16.4L17.8 11.4"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              animate={active ? { scale: 1.12 } : { scale: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 14px' }}
            />
          </svg>
        )}

        {/* ================= TRAVEL & STAYS ================= */}
        {iconKey === 'hotel' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.circle
              cx="11"
              cy="10.5"
              r="4.5"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.6"
              animate={active ? { rotate: -18 } : { rotate: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '11px 10.5px' }}
            />
            <motion.path
              d="M14.3 13.8L22.5 22M19.5 19L22 16.5M17.2 21.3L19.7 18.8"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              animate={active ? { x: 1, y: 0.8 } : { x: 0, y: 0 }}
              transition={SPRING_LOGO}
            />
          </svg>
        )}

        {iconKey === 'travel' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <circle cx="14" cy="14" r="9.8" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.6" />
            <motion.path
              d="M17.8 10.2L15.6 15.6L10.2 17.8L12.4 12.4L17.8 10.2Z"
              fill="currentColor"
              fillOpacity="0.32"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
              animate={active ? { rotate: 38, scale: 1.1 } : { rotate: 0, scale: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 14px' }}
            />
          </svg>
        )}

        {iconKey === 'villa' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.circle
              cx="19.5"
              cy="8"
              r="2.6"
              fill="currentColor"
              animate={active ? { y: -1.6, scale: 1.2 } : { y: 0, scale: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '19.5px 8px' }}
            />
            <path
              d="M4.5 20.5V12.2L12.2 7.5L20 12.2V20.5"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <motion.path
              d="M4 23.2C7 21.6 10 24.4 14 23C18 21.6 21 24.4 24 23"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              animate={active ? { x: 1.6 } : { x: 0 }}
              transition={SPRING_LOGO}
            />
          </svg>
        )}

        {/* ================= WELLNESS ================= */}
        {iconKey === 'wellness' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M14 5.5C16.8 9.2 17.2 14.2 14 19.8C10.8 14.2 11.2 9.2 14 5.5Z"
              fill="currentColor"
              fillOpacity="0.28"
              stroke="currentColor"
              strokeWidth="1.5"
              animate={active ? { scale: 1.08, y: -1 } : { scale: 1, y: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 19.8px' }}
            />
            <motion.path
              d="M14 19.8C9.2 18.8 5.8 15.6 5.2 11C9.5 11.2 12.6 14.2 14 19.8Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.5"
              animate={active ? { rotate: -10 } : { rotate: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 19.8px' }}
            />
            <motion.path
              d="M14 19.8C18.8 18.8 22.2 15.6 22.8 11C18.5 11.2 15.4 14.2 14 19.8Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.5"
              animate={active ? { rotate: 10 } : { rotate: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 19.8px' }}
            />
          </svg>
        )}

        {iconKey === 'skincare' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M14 4.2C14 4.2 20.5 11.6 20.5 16.5C20.5 20.2 17.6 23.2 14 23.2C10.4 23.2 7.5 20.2 7.5 16.5C7.5 11.6 14 4.2 14 4.2Z"
              fill="currentColor"
              fillOpacity="0.18"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
              animate={active ? { scale: 1.07, y: -1.2 } : { scale: 1, y: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 16px' }}
            />
            <motion.path
              d="M11.2 16.8C11.2 18.5 12.4 19.8 14 20"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              animate={active ? { opacity: 1 } : { opacity: 0.6 }}
              transition={SPRING_LOGO}
            />
          </svg>
        )}

        {iconKey === 'mindfulness' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <motion.path
              d="M18.6 18.2C14.2 18.2 10.6 14.6 10.6 10.2C10.6 8.2 11.3 6.4 12.5 5C8.2 5.6 5 9.4 5 13.8C5 18.8 9.1 22.8 14.1 22.8C17.8 22.8 21 20.5 22.3 17.3C21.2 17.9 19.9 18.2 18.6 18.2Z"
              fill="currentColor"
              fillOpacity="0.18"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
              animate={active ? { rotate: -10, scale: 1.05 } : { rotate: 0, scale: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 14px' }}
            />
            <motion.circle
              cx="19.8"
              cy="8.2"
              r="1.5"
              fill="currentColor"
              animate={active ? { scale: 1.35, opacity: 1 } : { scale: 0.85, opacity: 0.6 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '19.8px 8.2px' }}
            />
          </svg>
        )}

        {/* ================= CREATIVE & MEDIA ================= */}
        {iconKey === 'game' && (
          <motion.svg
            viewBox="0 0 28 28"
            fill="none"
            className="h-7 w-7 overflow-visible"
            animate={active ? { rotate: [0, -8, 6, -2], y: -1.5 } : { rotate: 0, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >
            <path
              d="M6.8 9.2H21.2C23.5 9.2 25.2 11.2 24.8 13.5L23.9 18.8C23.6 20.6 21.8 21.6 20.1 20.9L17.6 19.6H10.4L7.9 20.9C6.2 21.6 4.4 20.6 4.1 18.8L3.2 13.5C2.8 11.2 4.5 9.2 6.8 9.2Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path d="M9.5 12.6V16.6M7.5 14.6H11.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <motion.circle
              cx="18.2"
              cy="13.5"
              r="1.25"
              fill="currentColor"
              animate={active ? { scale: 1.35 } : { scale: 1 }}
              transition={{ ...SPRING_LOGO, delay: 0.02 }}
              style={{ transformOrigin: '18.2px 13.5px' }}
            />
            <motion.circle
              cx="20.6"
              cy="15.7"
              r="1.25"
              fill="currentColor"
              animate={active ? { scale: 1.35 } : { scale: 1 }}
              transition={{ ...SPRING_LOGO, delay: 0.08 }}
              style={{ transformOrigin: '20.6px 15.7px' }}
            />
          </motion.svg>
        )}

        {iconKey === 'music' && (
          <motion.svg
            viewBox="0 0 28 28"
            fill="none"
            className="h-7 w-7 overflow-visible"
            animate={active ? { rotate: 72 } : { rotate: 0 }}
            transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: '14px 14px' }}
          >
            <circle cx="14" cy="14" r="9.8" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="14" cy="14" r="5.8" stroke="currentColor" strokeWidth="1.2" strokeDasharray="5 4" strokeOpacity="0.55" />
            <circle cx="14" cy="14" r="2.2" fill="currentColor" />
          </motion.svg>
        )}

        {iconKey === 'film' && (
          <svg viewBox="0 0 28 28" fill="none" className="h-7 w-7 overflow-visible">
            <rect x="4" y="10.5" width="20" height="13" rx="3" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.55" />
            <motion.path
              d="M4.5 10.5L23.5 10.5L22.2 6.2C22 5.4 21.2 4.9 20.4 5.1L5.2 8.2C4.5 8.4 4.2 9.4 4.5 10.5Z"
              fill="currentColor"
              fillOpacity="0.28"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
              animate={active ? { rotate: -14, y: -1.5 } : { rotate: 0, y: 0 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '4.5px 10.5px' }}
            />
            <motion.path
              d="M12.2 14.5L17 17L12.2 19.5V14.5Z"
              fill="currentColor"
              animate={active ? { scale: 1.15 } : { scale: 1 }}
              transition={SPRING_LOGO}
              style={{ transformOrigin: '14px 17px' }}
            />
          </svg>
        )}
      </motion.div>
    </div>
  );
};
