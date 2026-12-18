import type {
  HistoryItemDTO,
  HistoryListResponse,
  PromptTurnDTO,
  UpdatePromptMetaRequest,
} from '../types/api.ts';

export interface HistoryListOptions {
  limit: number;
  cursor?: string;
}

function normalizeTags(tags?: string[]): string[] | undefined {
  if (!tags) return undefined;
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of tags) {
    const trimmed = raw.trim().slice(0, 28);
    const key = trimmed.toLowerCase();
    if (trimmed && !seen.has(key)) {
      seen.add(key);
      clean.push(trimmed);
    }
    if (clean.length >= 10) break;
  }
  return clean.length > 0 ? clean : undefined;
}

/**
 * Persistence seam for prompt generation history.
 * Replace InMemoryHistoryRepository with a Firestore implementation later.
 */
export interface HistoryRepository {
  list(userId: string, options: HistoryListOptions): Promise<HistoryListResponse>;
  getById(userId: string, id: string): Promise<HistoryItemDTO | null>;
  create(userId: string, item: HistoryItemDTO): Promise<HistoryItemDTO>;
  appendTurn(userId: string, id: string, turn: PromptTurnDTO): Promise<HistoryItemDTO | null>;
  updateMeta(
    userId: string,
    id: string,
    patch: UpdatePromptMetaRequest
  ): Promise<HistoryItemDTO | null>;
  delete(userId: string, id: string): Promise<boolean>;
  clear(userId: string): Promise<number>;
}

export class InMemoryHistoryRepository implements HistoryRepository {
  private readonly store = new Map<string, HistoryItemDTO[]>();
  private readonly maxItemsPerUser: number;
  private readonly maxUsers: number;

  constructor(options?: { maxItemsPerUser?: number; maxUsers?: number }) {
    this.maxItemsPerUser = options?.maxItemsPerUser ?? 500;
    this.maxUsers = options?.maxUsers ?? 2000;
  }

  private touchUser(userId: string): HistoryItemDTO[] {
    const existing = this.store.get(userId);
    if (existing) {
      // Refresh LRU position for user bucket
      this.store.delete(userId);
      this.store.set(userId, existing);
      return existing;
    }

    if (this.store.size >= this.maxUsers) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    const fresh: HistoryItemDTO[] = [];
    this.store.set(userId, fresh);
    return fresh;
  }

  async list(userId: string, options: HistoryListOptions): Promise<HistoryListResponse> {
    const rawItems = this.store.get(userId) ?? [];
    const items = [
      ...rawItems.filter((item) => item.pinned),
      ...rawItems.filter((item) => !item.pinned),
    ];
    let startIndex = 0;

    if (options.cursor) {
      const cursorIdx = items.findIndex((item) => item.id === options.cursor);
      if (cursorIdx >= 0) {
        startIndex = cursorIdx + 1;
      } else {
        return { items: [], nextCursor: null };
      }
    }

    const page = items.slice(startIndex, startIndex + options.limit);
    const hasMore = startIndex + options.limit < items.length;
    const nextCursor = hasMore && page.length > 0 ? page[page.length - 1].id : null;

    return { items: page, nextCursor };
  }

  async getById(userId: string, id: string): Promise<HistoryItemDTO | null> {
    const items = this.store.get(userId);
    if (!items) return null;
    return items.find((item) => item.id === id) ?? null;
  }

  async create(userId: string, item: HistoryItemDTO): Promise<HistoryItemDTO> {
    const list = this.touchUser(userId);
    // Insert newest first; replace if same id exists
    const existingIdx = list.findIndex((entry) => entry.id === item.id);
    if (existingIdx >= 0) {
      list.splice(existingIdx, 1);
    }
    list.unshift(item);

    // Bounded LRU eviction at tail
    if (list.length > this.maxItemsPerUser) {
      list.length = this.maxItemsPerUser;
    }

    return item;
  }

  async appendTurn(
    userId: string,
    id: string,
    turn: PromptTurnDTO
  ): Promise<HistoryItemDTO | null> {
    const items = this.store.get(userId);
    if (!items) return null;
    const idx = items.findIndex((item) => item.id === id);
    if (idx < 0) return null;

    const current = items[idx];
    const existingTurns: PromptTurnDTO[] =
      current.turns && current.turns.length > 0
        ? [...current.turns]
        : [
            {
              id: `${current.id}_t1`,
              instruction: current.idea,
              prompt: current.prompt,
              tokens: current.tokens,
              model: current.model,
              latencyMs: current.latencyMs,
              createdAt: current.createdAt,
            },
          ];

    existingTurns.push(turn);

    const updated: HistoryItemDTO = {
      ...current,
      prompt: turn.prompt,
      tokens: turn.tokens,
      model: turn.model,
      latencyMs: turn.latencyMs,
      turns: existingTurns,
    };

    items[idx] = updated;
    return updated;
  }

  async updateMeta(
    userId: string,
    id: string,
    patch: UpdatePromptMetaRequest
  ): Promise<HistoryItemDTO | null> {
    const items = this.store.get(userId);
    if (!items) return null;
    const idx = items.findIndex((item) => item.id === id);
    if (idx < 0) return null;

    const current = items[idx];
    const nextFolder =
      patch.folder === undefined
        ? current.folder
        : patch.folder === null || patch.folder.trim() === ''
          ? undefined
          : patch.folder.trim().slice(0, 40);

    const updated: HistoryItemDTO = {
      ...current,
      pinned: patch.pinned !== undefined ? patch.pinned : current.pinned,
      folder: nextFolder,
      tags: patch.tags !== undefined ? normalizeTags(patch.tags) : current.tags,
    };

    items[idx] = updated;
    return updated;
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const items = this.store.get(userId);
    if (!items) return false;
    const idx = items.findIndex((item) => item.id === id);
    if (idx < 0) return false;
    items.splice(idx, 1);
    return true;
  }

  async clear(userId: string): Promise<number> {
    const items = this.store.get(userId);
    if (!items) return 0;
    const removed = items.length;
    this.store.delete(userId);
    return removed;
  }
}
