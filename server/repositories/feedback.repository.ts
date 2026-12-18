import fs from 'node:fs';
import path from 'node:path';
import type {
  FeedbackEntryDTO,
  FeedbackReason,
  FeedbackSummaryResponse,
  TargetKey,
} from '../types/api.ts';

export interface FeedbackPreferenceProfile {
  likes: number;
  dislikes: number;
  learnedRules: string[];
  directive: string;
  preferTighter: boolean;
  preferMoreComplete: boolean;
}

export interface FeedbackRepository {
  listByUser(userId: string): Promise<FeedbackEntryDTO[]>;
  upsert(userId: string, entry: FeedbackEntryDTO): Promise<FeedbackEntryDTO>;
  remove(userId: string, promptId: string): Promise<boolean>;
  getSummary(userId: string): Promise<FeedbackSummaryResponse>;
  buildPreferenceProfile(userId: string, target: TargetKey): Promise<FeedbackPreferenceProfile>;
}

const REASON_GUIDANCE: Record<FeedbackReason, string> = {
  too_verbose:
    'User previously flagged prompts as too verbose: compress aggressively with pipe/arrow notation, remove filler prose, and cut redundant phrasing.',
  missing_features:
    'User previously flagged missing features: always cover complete end-to-end website flows (auth, CRUD/data flows, search/filter, responsive UI, loading/empty/error states, deployment/config).',
  generic_code:
    'User previously flagged generic specs: replace vague wording with concrete filenames/modules, strict TypeScript interfaces, exact routes/API contracts, and real state transitions.',
  wrong_stack:
    'User previously flagged stack mismatch: adhere strictly to every library, framework, and architecture explicitly mentioned in the user idea without substituting alternatives.',
  great_structure:
    'User praised clear modular structure: keep crisp uppercase section headers and logical build-order grouping.',
  great_efficiency:
    'User praised high token efficiency: maintain dense telegraphic engineering notation that maximizes implementation detail per token.',
};

function extractCodeSignals(entries: FeedbackEntryDTO[]): string[] {
  const signalCounts = new Map<string, number>();
  const patterns: Array<[RegExp, string]> = [
    [/\b(?:typescript|ts|strict types|interface|zod)\b/i, 'strict TypeScript & schema validation'],
    [/\b(?:api|rest|endpoint|route|crud|webhook)\b/i, 'explicit API contracts & CRUD routes'],
    [/\b(?:auth|oauth|rbac|jwt|session|role)\b/i, 'concrete auth/RBAC security flows'],
    [/\b(?:responsive|mobile|accessibility|a11y|keyboard)\b/i, 'responsive layout & keyboard accessibility'],
    [/\b(?:database|postgres|sql|prisma|drizzle|firestore|schema)\b/i, 'explicit database schema & persistence'],
    [/\b(?:test|unit|e2e|error|edge|loading|empty)\b/i, 'edge/error states & verification'],
    [/\b(?:tailwind|animation|motion|glass|dark mode|theme)\b/i, 'refined UI polish & theme tokens'],
  ];

  for (const entry of entries) {
    const text = `${entry.idea ?? ''} ${entry.promptSnippet ?? ''}`;
    for (const [regex, label] of patterns) {
      if (regex.test(text)) {
        signalCounts.set(label, (signalCounts.get(label) ?? 0) + 1);
      }
    }
  }

  return [...signalCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([label]) => label);
}

/**
 * Persistent JSON-backed in-memory repository for prompt feedback learning.
 * Survives server restarts via `.data/feedback-memory.json` and degrades
 * gracefully to pure in-memory storage if disk writes are unavailable.
 */
export class PersistentFeedbackRepository implements FeedbackRepository {
  private readonly store = new Map<string, Map<string, FeedbackEntryDTO>>();
  private readonly maxEntriesPerUser: number;
  private readonly maxUsers: number;
  private readonly persistFilePath: string | null;

  constructor(options?: {
    maxEntriesPerUser?: number;
    maxUsers?: number;
    persistFilePath?: string | null;
  }) {
    this.maxEntriesPerUser = options?.maxEntriesPerUser ?? 250;
    this.maxUsers = options?.maxUsers ?? 2000;
    this.persistFilePath =
      options?.persistFilePath === undefined
        ? process.env.NODE_ENV === 'test'
          ? null
          : path.resolve(process.cwd(), '.data', 'feedback-memory.json')
        : options.persistFilePath;

    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!this.persistFilePath) return;
    try {
      if (!fs.existsSync(this.persistFilePath)) return;
      const raw = fs.readFileSync(this.persistFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, FeedbackEntryDTO[]>;
      for (const [userId, entries] of Object.entries(parsed)) {
        if (!Array.isArray(entries)) continue;
        const userMap = new Map<string, FeedbackEntryDTO>();
        for (const entry of entries) {
          if (entry && typeof entry.promptId === 'string') {
            userMap.set(entry.promptId, entry);
          }
        }
        if (userMap.size > 0) {
          this.store.set(userId, userMap);
        }
      }
    } catch {
      // Non-fatal: start fresh in memory
    }
  }

  private flushToDisk(): void {
    if (!this.persistFilePath) return;
    try {
      const dir = path.dirname(this.persistFilePath);
      fs.mkdirSync(dir, { recursive: true });
      const serializable: Record<string, FeedbackEntryDTO[]> = {};
      for (const [userId, entries] of this.store.entries()) {
        serializable[userId] = [...entries.values()];
      }
      const tempPath = `${this.persistFilePath}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(serializable, null, 2), 'utf8');
      fs.renameSync(tempPath, this.persistFilePath);
    } catch {
      // Non-fatal in read-only environments
    }
  }

  private touchUser(userId: string): Map<string, FeedbackEntryDTO> {
    const existing = this.store.get(userId);
    if (existing) {
      this.store.delete(userId);
      this.store.set(userId, existing);
      return existing;
    }

    if (this.store.size >= this.maxUsers) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }

    const fresh = new Map<string, FeedbackEntryDTO>();
    this.store.set(userId, fresh);
    return fresh;
  }

  async listByUser(userId: string): Promise<FeedbackEntryDTO[]> {
    const userMap = this.store.get(userId);
    if (!userMap) return [];
    return [...userMap.values()].sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    );
  }

  async upsert(userId: string, entry: FeedbackEntryDTO): Promise<FeedbackEntryDTO> {
    const userMap = this.touchUser(userId);
    userMap.delete(entry.promptId);
    userMap.set(entry.promptId, entry);

    while (userMap.size > this.maxEntriesPerUser) {
      const oldestKey = userMap.keys().next().value;
      if (oldestKey !== undefined) userMap.delete(oldestKey);
    }

    this.flushToDisk();
    return entry;
  }

  async remove(userId: string, promptId: string): Promise<boolean> {
    const userMap = this.store.get(userId);
    if (!userMap) return false;
    const deleted = userMap.delete(promptId);
    if (deleted) this.flushToDisk();
    return deleted;
  }

  private synthesizeProfile(
    entries: FeedbackEntryDTO[],
    target?: TargetKey
  ): FeedbackPreferenceProfile {
    const likes = entries.filter((e) => e.reaction === 'like');
    const dislikes = entries.filter((e) => e.reaction === 'dislike');

    if (entries.length === 0) {
      return {
        likes: 0,
        dislikes: 0,
        learnedRules: [],
        directive: '',
        preferTighter: false,
        preferMoreComplete: false,
      };
    }

    const rules: string[] = [];
    let preferTighter = false;
    let preferMoreComplete = false;

    // 1. Analyze token density preference from liked vs disliked prompts
    const likedTokens = likes
      .map((e) => e.outputTokens)
      .filter((t): t is number => typeof t === 'number' && t > 0);
    const dislikedTokens = dislikes
      .map((e) => e.outputTokens)
      .filter((t): t is number => typeof t === 'number' && t > 0);

    if (likedTokens.length > 0 && dislikedTokens.length > 0) {
      const avgLiked = Math.round(
        likedTokens.reduce((a, b) => a + b, 0) / likedTokens.length
      );
      const avgDisliked = Math.round(
        dislikedTokens.reduce((a, b) => a + b, 0) / dislikedTokens.length
      );
      if (avgLiked + 60 < avgDisliked) {
        preferTighter = true;
        rules.push(
          `Prefer tighter token density (~${avgLiked}t liked vs ~${avgDisliked}t disliked); maximize keyword compression and cut filler.`
        );
      } else if (avgLiked > avgDisliked + 60) {
        preferMoreComplete = true;
        rules.push(
          `User favors thorough, production-complete code blueprints (~${avgLiked}t liked vs ~${avgDisliked}t disliked); include concrete schemas, routes, and states.`
        );
      }
    }

    // 2. Count explicit dislike/like reasons (most frequent first)
    const reasonCounts = new Map<FeedbackReason, number>();
    for (const entry of entries) {
      if (entry.reason) {
        reasonCounts.set(entry.reason, (reasonCounts.get(entry.reason) ?? 0) + 1);
      }
    }
    const sortedReasons = [...reasonCounts.entries()].sort((a, b) => b[1] - a[1]);
    for (const [reason] of sortedReasons.slice(0, 3)) {
      if (reason === 'too_verbose') preferTighter = true;
      if (reason === 'missing_features' || reason === 'generic_code') {
        preferMoreComplete = true;
      }
      rules.push(REASON_GUIDANCE[reason]);
    }

    // 3. Reinforce technical patterns consistently present in liked prompts
    if (likes.length > 0) {
      const targetLikes = target ? likes.filter((e) => e.target === target) : likes;
      const likedSignals = extractCodeSignals(targetLikes.length > 0 ? targetLikes : likes);
      if (likedSignals.length > 0) {
        rules.push(
          `Reinforce user-preferred engineering traits from liked prompts: ${likedSignals.join(', ')}.`
        );
      }
    }

    // 4. Target-specific calibration when user disliked prompts on this target without a specific reason
    if (target) {
      const targetDislikes = dislikes.filter((e) => e.target === target);
      if (targetDislikes.length > 0 && sortedReasons.length === 0) {
        preferMoreComplete = true;
        rules.push(
          `User previously disliked ${targetDislikes.length} ${target.toUpperCase()} prompt(s): deliver sharper, implementation-ready code architecture with concrete components, exact types, and zero generic filler.`
        );
      }
    }

    // 5. Recent custom user notes (sanitized single-line)
    const recentNotes = entries
      .filter((e) => e.note && e.note.trim().length > 0)
      .slice(0, 2)
      .map((e) => `${e.reaction === 'dislike' ? 'Fix' : 'Keep'}: ${e.note!.replace(/\s+/g, ' ').trim()}`);
    for (const note of recentNotes) {
      rules.push(note);
    }

    const compactRules = rules.slice(0, 5);
    const directive =
      compactRules.length > 0
        ? [
            `USER FEEDBACK TRAINING PROFILE (${likes.length} liked, ${dislikes.length} disliked — adapt next output accordingly):`,
            ...compactRules.map((r) => `- ${r}`),
          ].join('\n')
        : '';

    return {
      likes: likes.length,
      dislikes: dislikes.length,
      learnedRules: compactRules,
      directive,
      preferTighter,
      preferMoreComplete,
    };
  }

  async getSummary(userId: string): Promise<FeedbackSummaryResponse> {
    const list = await this.listByUser(userId);
    const entries: FeedbackSummaryResponse['entries'] = {};
    for (const item of list) {
      entries[item.promptId] = {
        reaction: item.reaction,
        ...(item.reason ? { reason: item.reason } : {}),
        ...(item.note ? { note: item.note } : {}),
      };
    }
    const profile = this.synthesizeProfile(list);
    return {
      entries,
      stats: {
        likes: profile.likes,
        dislikes: profile.dislikes,
        learnedRules: profile.learnedRules,
      },
    };
  }

  async buildPreferenceProfile(
    userId: string,
    target: TargetKey
  ): Promise<FeedbackPreferenceProfile> {
    const list = await this.listByUser(userId);
    return this.synthesizeProfile(list, target);
  }
}
