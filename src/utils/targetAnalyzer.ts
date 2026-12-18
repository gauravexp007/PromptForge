import type { TargetKey } from '../types/prompt';

interface TargetRule {
  pattern: RegExp;
  weight: number;
}

const TARGET_RULES: Record<TargetKey, TargetRule[]> = {
  paas: [
    { pattern: /\b(?:paas|platform[\s-]+as[\s-]+a[\s-]+service)\b/i, weight: 10 },
    {
      pattern:
        /\b(?:heroku|vercel|render\.com|railway|fly\.io|netlify|cloudflare workers|cloud run|app engine)\b/i,
      weight: 8,
    },
    {
      pattern:
        /\b(?:deploy(?:ment)?\s+platform|hosting\s+platform|developer\s+cloud|cloud\s+platform|app\s+hosting|managed\s+hosting)\b/i,
      weight: 8,
    },
    {
      pattern:
        /\b(?:control\s+plane|data\s+plane|buildpack|preview\s+environments?|container\s+orchestration|sandboxed?\s+runtime|serverless\s+runtime|edge\s+functions?|zero[- ]downtime\s+rollback|managed\s+database\s+platform)\b/i,
      weight: 7,
    },
    {
      pattern:
        /\b(?:kubernetes|k8s|docker\s+deploy|ci\/cd\s+pipeline|auto[- ]?scal(?:e|ing)|provisioning\s+engine|secrets?\s+vault|env(?:ironment)?\s+variables?\s+vault|custom\s+domains?\s+tls|git[- ]to[- ]deploy)\b/i,
      weight: 5,
    },
    { pattern: /\b(?:multi[- ]tenant\s+runtime|tenant\s+isolation|compute\s+quotas?)\b/i, weight: 6 },
  ],
  agent: [
    {
      pattern:
        /\b(?:ai\s+agent|autonomous\s+agent|multi[- ]agent|agentic|coding\s+agent|research\s+agent|mcp\s+server)\b/i,
      weight: 10,
    },
    {
      pattern:
        /\b(?:tool[- ]calling|function[- ]calling|rag\s+pipeline|llm\s+orchestrator|prompt\s+chain|workflow\s+agent|copilot\s+agent)\b/i,
      weight: 8,
    },
    {
      pattern:
        /\b(?:autonomous\s+workflow|ai\s+assistant\s+with\s+tools|review\s+bot|triage\s+bot|agent\s+pipeline|structured\s+tool)\b/i,
      weight: 7,
    },
    { pattern: /\b(?:agent|llm|ai\s+bot|chatbot|copilot)\b/i, weight: 4 },
  ],
  extension: [
    {
      pattern:
        /\b(?:chrome\s+extension|browser\s+extension|firefox\s+add[- ]?on|safari\s+extension|edge\s+extension|manifest\s+v3|mv3)\b/i,
      weight: 10,
    },
    {
      pattern:
        /\b(?:extension\s+popup|content\s+script|background\s+service\s+worker|chrome\.storage|browser\s+plugin|web\s+clipper\s+extension|tab\s+manager\s+extension)\b/i,
      weight: 8,
    },
    { pattern: /\b(?:browser\s+popup|add[- ]?on|extension)\b/i, weight: 5 },
  ],
  cli: [
    {
      pattern:
        /\b(?:cli\s+tool|command[- ]line\s+(?:tool|app|utility|interface)|terminal\s+(?:tool|app|utility)|tui\s+app)\b/i,
      weight: 10,
    },
    {
      pattern:
        /\b(?:subcommands?|stdin|stdout|stderr|posix\s+exit\s+codes?|npx\s+tool|shell\s+utility|bash\s+script|dev\s+cli|scaffolder\s+cli)\b/i,
      weight: 7,
    },
    { pattern: /\b(?:cli|command[- ]line|--json|--help|terminal\s+runner)\b/i, weight: 6 },
  ],
  game: [
    {
      pattern:
        /\b(?:2d\s+game|3d\s+game|video\s+game|browser\s+game|arcade\s+game|mobile\s+game|indie\s+game|canvas\s+game|playable\s+world)\b/i,
      weight: 10,
    },
    {
      pattern:
        /\b(?:platformer|roguelike|tower\s+defense|space\s+shooter|bullet\s+hell|puzzle\s+game|rpg\s+game|chess\s+game|snake\s+game|tetris|flappy|dungeon\s+crawler|survival\s+game)\b/i,
      weight: 9,
    },
    {
      pattern:
        /\b(?:60\s?fps|game\s+loop|boss\s+fight|power[- ]?ups?|high\s+score|hit[- ]?box|sprite|collision\s+detection|npc|leaderboard\s+game|waves?\s+of\s+enemies)\b/i,
      weight: 6,
    },
    { pattern: /\b(?:game|arcade|shooter|multiplayer\s+arena)\b/i, weight: 5 },
  ],
  mobile: [
    {
      pattern:
        /\b(?:mobile\s+app|ios\s+app|android\s+app|react\s+native|flutter\s+app|expo\s+app|swiftui|kotlin\s+app|iphone\s+app)\b/i,
      weight: 10,
    },
    {
      pattern:
        /\b(?:touch[- ]first|bottom[- ]tab|swipe\s+gestures?|safe[- ]area|mobile[- ]first\s+(?:app|pwa)|offline[- ]first\s+mobile|phone\s+app|handheld)\b/i,
      weight: 7,
    },
    { pattern: /\b(?:ios|android|mobile|pwa)\b/i, weight: 4 },
  ],
  desktop: [
    {
      pattern:
        /\b(?:desktop\s+app(?:lication)?|electron\s+app|tauri\s+app|macos\s+app|windows\s+app|linux\s+app|native\s+desktop)\b/i,
      weight: 10,
    },
    {
      pattern:
        /\b(?:menu\s?bar\s+app|system\s+tray|local\s+filesystem|ipc\s+bridge|native\s+window|offline\s+desktop)\b/i,
      weight: 8,
    },
    { pattern: /\b(?:electron|tauri|macos|menubar|desktop)\b/i, weight: 5 },
  ],
  ecommerce: [
    {
      pattern:
        /\b(?:e-?commerce|online\s+store|storefront|shopping\s+cart|checkout\s+flow|online\s+shop|merch\s+store|marketplace)\b/i,
      weight: 10,
    },
    {
      pattern:
        /\b(?:clothing\s+(?:store|shop|storefront|website)|streetwear\s+(?:store|shop|storefront)|sneaker\s+(?:store|shop)|boutique\s+(?:store|shop)|food\s+ordering|product\s+catalog|add\s+to\s+(?:cart|bag)|slide[- ]over\s+(?:cart|bag))\b/i,
      weight: 8,
    },
    {
      pattern: /\b(?:shop|store|cart|checkout|size\s+filter|sku|inventory|wishlist|merchandise|boutique)\b/i,
      weight: 4,
    },
  ],
  saas: [
    {
      pattern:
        /\b(?:saas|saas\s+dashboard|analytics\s+dashboard|admin\s+dashboard|admin\s+panel|b2b\s+portal|billing\s+portal|crm\s+dashboard)\b/i,
      weight: 10,
    },
    {
      pattern:
        /\b(?:kpi\s+(?:cards?|metrics?|filters?)|cohort\s+tables?|team\s+workspace|role[- ]based\s+access|rbac|subscription\s+management|usage\s+quotas?|tenant\s+switcher|invoice\s+manager|ticketing\s+system)\b/i,
      weight: 7,
    },
    {
      pattern: /\b(?:dashboard|crm|erp|kanban|project\s+management|workspace|metrics|analytics|admin)\b/i,
      weight: 4,
    },
  ],
  web: [
    {
      pattern:
        /\b(?:landing\s+page|portfolio\s+(?:site|website|showcase)|brand\s+website|agency\s+(?:site|website)|restaurant\s+website|bakery\s+website|blog\s+website|documentation\s+site)\b/i,
      weight: 8,
    },
    {
      pattern: /\b(?:pricing\s+calculator|web\s+app(?:lication)?|website|web\s+studio|web\s+tool|showcase\s+site)\b/i,
      weight: 5,
    },
    { pattern: /\b(?:web|site|page|calculator|converter|blog|portfolio|menu\s+website)\b/i, weight: 3 },
  ],
};

// Tie-breaking priority: more specialized targets win over generic 'web'
const TARGET_PRIORITY: TargetKey[] = [
  'paas',
  'agent',
  'extension',
  'cli',
  'game',
  'mobile',
  'desktop',
  'ecommerce',
  'saas',
  'web',
];

export interface TargetAnalysisResult {
  target: TargetKey;
  confidence: number;
  matched: boolean;
}

/**
 * Analyzes user prompt text and infers the most fitting TargetKey in real time.
 * Returns `matched: false` when input is too short or lacks clear target cues.
 */
export function analyzeTargetFromText(text: string): TargetAnalysisResult {
  const normalized = text.trim();
  if (normalized.length < 4) {
    return { target: 'web', confidence: 0, matched: false };
  }

  const scores: Record<TargetKey, number> = {
    web: 0,
    mobile: 0,
    desktop: 0,
    saas: 0,
    paas: 0,
    ecommerce: 0,
    extension: 0,
    cli: 0,
    game: 0,
    agent: 0,
  };

  for (const key of TARGET_PRIORITY) {
    let score = 0;
    for (const rule of TARGET_RULES[key]) {
      if (rule.pattern.test(normalized)) {
        score += rule.weight;
      }
    }
    scores[key] = score;
  }

  // Pick the highest-scoring target using specialized priority on ties
  let bestTarget: TargetKey = 'web';
  let bestScore = 0;

  for (const key of TARGET_PRIORITY) {
    if (scores[key] > bestScore) {
      bestScore = scores[key];
      bestTarget = key;
    }
  }

  if (bestScore < 3) {
    return { target: 'web', confidence: 0, matched: false };
  }

  const confidence = Math.min(1, bestScore / 10);
  return {
    target: bestTarget,
    confidence,
    matched: true,
  };
}
