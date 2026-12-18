import type React from 'react';
import {
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  Code2,
  Coffee,
  Compass,
  Gamepad2,
  Globe,
  HeartPulse,
  MessageSquare,
  Monitor,
  Music,
  Palette,
  Puzzle,
  Server,
  ShoppingBag,
  Smartphone,
  Terminal,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import type { TargetKey } from '../types/prompt';

const PRESERVE_CASE: Record<string, string> = {
  ai: 'AI',
  ui: 'UI',
  ux: 'UX',
  api: 'API',
  saas: 'SaaS',
  paas: 'PaaS',
  crm: 'CRM',
  erp: 'ERP',
  pos: 'POS',
  csv: 'CSV',
  pr: 'PR',
  seo: 'SEO',
  b2b: 'B2B',
  b2c: 'B2C',
  '2d': '2D',
  '3d': '3D',
  rpg: 'RPG',
  pwa: 'PWA',
  nft: 'NFT',
  iot: 'IoT',
  ecommerce: 'E-Commerce',
  'e-commerce': 'E-Commerce',
};

const COMMON_SPELLING_FIXES: Record<string, string> = {
  cloths: 'clothes',
  websit: 'website',
  wbsite: 'website',
  ptompt: 'prompt',
  promt: 'prompt',
};

const LEAD_IN_PATTERNS: RegExp[] = [
  /^(?:please|hey|hi|can you|could you|would you|help me|i want to|i need to|i would like to|i'?m looking to|let'?s)\s+/i,
  /^(?:write|create|generate|make|give|build|design|craft|draft|compile|develop|code)\s+/i,
  /^(?:me\s+)?(?:a|an|the|some|my|our)\s+/i,
  /^(?:prompt|prompts)\s+(?:to|for|about|that|on|of)\s+/i,
  /^(?:good|great|detailed|complete|modern|simple|full|clean|optimized|minimalist|responsive|production-ready|interactive|new|awesome|nice)\s+/i,
];

function toHeadingWord(word: string): string {
  const lower = word.toLowerCase();
  const normalized = COMMON_SPELLING_FIXES[lower] ?? lower;
  if (PRESERVE_CASE[normalized]) {
    return PRESERVE_CASE[normalized];
  }
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

/**
 * Turns a raw user idea like "write a prompt to create a food website"
 * into a crisp short heading like "Food Website Prompt".
 */
export function formatPromptHeading(rawIdea: string): string {
  let text = rawIdea.replace(/\s+/g, ' ').trim();
  if (!text) return 'Untitled Prompt';

  for (let pass = 0; pass < 6; pass += 1) {
    const before = text;
    for (const pattern of LEAD_IN_PATTERNS) {
      text = text.replace(pattern, '').trim();
    }
    if (text === before) break;
  }

  const clauseMatch = text.match(
    /^(.{6,}?)\s+(?:with|that|using|featuring|including|which|where|having|to help|for users)\b/i
  );
  if (clauseMatch && clauseMatch[1].trim().split(/\s+/).length >= 2) {
    text = clauseMatch[1].trim();
  }

  text = text.replace(/[.,!?;:\-–—]+$/g, '').trim();

  const words = text
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9-]+$/g, ''))
    .filter(Boolean);

  if (words.length === 0) return 'Untitled Prompt';

  const conciseWords = words.slice(0, 4).map(toHeadingWord);
  const lastWord = conciseWords[conciseWords.length - 1]?.toLowerCase();
  if (lastWord !== 'prompt') {
    conciseWords.push('Prompt');
  }

  return conciseWords.join(' ');
}

export interface PromptLogoMeta {
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  badgeClass: string;
}

const DOMAIN_LOGOS: Array<{ pattern: RegExp; logo: PromptLogoMeta }> = [
  {
    pattern: /\b(?:coffee|cafe|espresso|tea|barista|roaster)\b/i,
    logo: {
      icon: Coffee,
      iconColor: 'text-amber-600 dark:text-amber-300',
      badgeClass: 'border-amber-500/25 bg-amber-500/10 dark:border-amber-400/20 dark:bg-amber-500/12',
    },
  },
  {
    pattern: /\b(?:food|restaurant|recipe|bakery|pizza|burger|kitchen|dining|menu|meal|chef|catering|delivery)\b/i,
    logo: {
      icon: UtensilsCrossed,
      iconColor: 'text-orange-600 dark:text-orange-300',
      badgeClass: 'border-orange-500/25 bg-orange-500/10 dark:border-orange-400/20 dark:bg-orange-500/12',
    },
  },
  {
    pattern: /\b(?:cloth(?:s|es|ing)?|fashion|apparel|shop|store|storefront|ecommerce|e-commerce|boutique|sneaker|shoe|jewelry|merch|marketplace)\b/i,
    logo: {
      icon: ShoppingBag,
      iconColor: 'text-pink-600 dark:text-pink-300',
      badgeClass: 'border-pink-500/25 bg-pink-500/10 dark:border-pink-400/20 dark:bg-pink-500/12',
    },
  },
  {
    pattern: /\b(?:game|arcade|shooter|rpg|puzzle|platformer|chess|2d|3d|playable|world)\b/i,
    logo: {
      icon: Gamepad2,
      iconColor: 'text-blue-600 dark:text-blue-300',
      badgeClass: 'border-blue-500/25 bg-blue-500/10 dark:border-blue-400/20 dark:bg-blue-500/12',
    },
  },
  {
    pattern: /\b(?:agent|bot|ai\b|llm|copilot|automation|assistant|workflow)\b/i,
    logo: {
      icon: Bot,
      iconColor: 'text-violet-600 dark:text-violet-300',
      badgeClass: 'border-violet-500/25 bg-violet-500/10 dark:border-violet-400/20 dark:bg-violet-500/12',
    },
  },
  {
    pattern: /\b(?:expense|budget|finance|wallet|bank|payment|invoice|billing|crypto|trading)\b/i,
    logo: {
      icon: Wallet,
      iconColor: 'text-emerald-600 dark:text-emerald-300',
      badgeClass: 'border-emerald-500/25 bg-emerald-500/10 dark:border-emerald-400/20 dark:bg-emerald-500/12',
    },
  },
  {
    pattern: /\b(?:paas|platform[\s-]+as[\s-]+a[\s-]+service|deploy(?:ment)?\s+platform|cloud\s+runtime|kubernetes|buildpack|container\s+orchestration|serverless\s+hosting)\b/i,
    logo: {
      icon: Server,
      iconColor: 'text-indigo-600 dark:text-indigo-300',
      badgeClass: 'border-indigo-500/25 bg-indigo-500/10 dark:border-indigo-400/20 dark:bg-indigo-500/12',
    },
  },
  {
    pattern: /\b(?:analytics|dashboard|saas|metrics|kpi|chart|report|crm|erp)\b/i,
    logo: {
      icon: BarChart3,
      iconColor: 'text-cyan-600 dark:text-cyan-300',
      badgeClass: 'border-cyan-500/25 bg-cyan-500/10 dark:border-cyan-400/20 dark:bg-cyan-500/12',
    },
  },
  {
    pattern: /\b(?:music|audio|podcast|spotify|radio|video|stream|movie|cinema)\b/i,
    logo: {
      icon: Music,
      iconColor: 'text-fuchsia-600 dark:text-fuchsia-300',
      badgeClass: 'border-fuchsia-500/25 bg-fuchsia-500/10 dark:border-fuchsia-400/20 dark:bg-fuchsia-500/12',
    },
  },
  {
    pattern: /\b(?:fitness|health|workout|gym|clinic|medical|doctor|yoga|wellness|habit)\b/i,
    logo: {
      icon: HeartPulse,
      iconColor: 'text-rose-600 dark:text-rose-300',
      badgeClass: 'border-rose-500/25 bg-rose-500/10 dark:border-rose-400/20 dark:bg-rose-500/12',
    },
  },
  {
    pattern: /\b(?:travel|hotel|flight|booking|trip|tour|vacation|map|real estate)\b/i,
    logo: {
      icon: Compass,
      iconColor: 'text-sky-600 dark:text-sky-300',
      badgeClass: 'border-sky-500/25 bg-sky-500/10 dark:border-sky-400/20 dark:bg-sky-500/12',
    },
  },
  {
    pattern: /\b(?:learn|course|school|quiz|education|study|book|notes?|wiki|blog|docs)\b/i,
    logo: {
      icon: BookOpen,
      iconColor: 'text-indigo-600 dark:text-indigo-300',
      badgeClass: 'border-indigo-500/25 bg-indigo-500/10 dark:border-indigo-400/20 dark:bg-indigo-500/12',
    },
  },
  {
    pattern: /\b(?:chat|social|community|forum|messenger|dating|feed)\b/i,
    logo: {
      icon: MessageSquare,
      iconColor: 'text-teal-600 dark:text-teal-300',
      badgeClass: 'border-teal-500/25 bg-teal-500/10 dark:border-teal-400/20 dark:bg-teal-500/12',
    },
  },
  {
    pattern: /\b(?:portfolio|agency|studio|design|photo|gallery|creative|art)\b/i,
    logo: {
      icon: Palette,
      iconColor: 'text-purple-600 dark:text-purple-300',
      badgeClass: 'border-purple-500/25 bg-purple-500/10 dark:border-purple-400/20 dark:bg-purple-500/12',
    },
  },
  {
    pattern: /\b(?:job|career|hire|resume|business|corporate|consulting|startup)\b/i,
    logo: {
      icon: Briefcase,
      iconColor: 'text-amber-600 dark:text-amber-300',
      badgeClass: 'border-amber-500/25 bg-amber-500/10 dark:border-amber-400/20 dark:bg-amber-500/12',
    },
  },
  {
    pattern: /\b(?:extension|chrome|firefox|plugin|addon|browser popup)\b/i,
    logo: {
      icon: Puzzle,
      iconColor: 'text-amber-600 dark:text-amber-300',
      badgeClass: 'border-amber-500/25 bg-amber-500/10 dark:border-amber-400/20 dark:bg-amber-500/12',
    },
  },
  {
    pattern: /\b(?:cli|command[- ]?line|shell|bash|terminal|script)\b/i,
    logo: {
      icon: Terminal,
      iconColor: 'text-lime-700 dark:text-lime-300',
      badgeClass: 'border-lime-600/25 bg-lime-500/10 dark:border-lime-400/20 dark:bg-lime-500/12',
    },
  },
  {
    pattern: /\b(?:desktop|electron|tauri|macos|windows app|menubar)\b/i,
    logo: {
      icon: Monitor,
      iconColor: 'text-sky-600 dark:text-sky-300',
      badgeClass: 'border-sky-500/25 bg-sky-500/10 dark:border-sky-400/20 dark:bg-sky-500/12',
    },
  },
  {
    pattern: /\b(?:code|developer|devtool|github|pr\b|ide|editor|compiler)\b/i,
    logo: {
      icon: Code2,
      iconColor: 'text-indigo-600 dark:text-indigo-300',
      badgeClass: 'border-indigo-500/25 bg-indigo-500/10 dark:border-indigo-400/20 dark:bg-indigo-500/12',
    },
  },
];

const TARGET_FALLBACK_LOGOS: Record<TargetKey, PromptLogoMeta> = {
  mobile: {
    icon: Smartphone,
    iconColor: 'text-emerald-600 dark:text-emerald-300',
    badgeClass: 'border-emerald-500/25 bg-emerald-500/10 dark:border-emerald-400/20 dark:bg-emerald-500/12',
  },
  desktop: {
    icon: Monitor,
    iconColor: 'text-sky-600 dark:text-sky-300',
    badgeClass: 'border-sky-500/25 bg-sky-500/10 dark:border-sky-400/20 dark:bg-sky-500/12',
  },
  saas: {
    icon: BarChart3,
    iconColor: 'text-cyan-600 dark:text-cyan-300',
    badgeClass: 'border-cyan-500/25 bg-cyan-500/10 dark:border-cyan-400/20 dark:bg-cyan-500/12',
  },
  paas: {
    icon: Server,
    iconColor: 'text-indigo-600 dark:text-indigo-300',
    badgeClass: 'border-indigo-500/25 bg-indigo-500/10 dark:border-indigo-400/20 dark:bg-indigo-500/12',
  },
  ecommerce: {
    icon: ShoppingBag,
    iconColor: 'text-pink-600 dark:text-pink-300',
    badgeClass: 'border-pink-500/25 bg-pink-500/10 dark:border-pink-400/20 dark:bg-pink-500/12',
  },
  extension: {
    icon: Puzzle,
    iconColor: 'text-amber-600 dark:text-amber-300',
    badgeClass: 'border-amber-500/25 bg-amber-500/10 dark:border-amber-400/20 dark:bg-amber-500/12',
  },
  cli: {
    icon: Terminal,
    iconColor: 'text-lime-700 dark:text-lime-300',
    badgeClass: 'border-lime-600/25 bg-lime-500/10 dark:border-lime-400/20 dark:bg-lime-500/12',
  },
  game: {
    icon: Gamepad2,
    iconColor: 'text-blue-600 dark:text-blue-300',
    badgeClass: 'border-blue-500/25 bg-blue-500/10 dark:border-blue-400/20 dark:bg-blue-500/12',
  },
  agent: {
    icon: Bot,
    iconColor: 'text-violet-600 dark:text-violet-300',
    badgeClass: 'border-violet-500/25 bg-violet-500/10 dark:border-violet-400/20 dark:bg-violet-500/12',
  },
  web: {
    icon: Globe,
    iconColor: 'text-sky-600 dark:text-sky-300',
    badgeClass: 'border-sky-500/25 bg-sky-500/10 dark:border-sky-400/20 dark:bg-sky-500/12',
  },
};

/**
 * Picks a tailored icon & tinted badge matching the subject of the prompt.
 */
export function getPromptLogo(idea: string, target: TargetKey = 'web'): PromptLogoMeta {
  for (const entry of DOMAIN_LOGOS) {
    if (entry.pattern.test(idea)) {
      return entry.logo;
    }
  }
  return TARGET_FALLBACK_LOGOS[target] ?? TARGET_FALLBACK_LOGOS.web;
}
