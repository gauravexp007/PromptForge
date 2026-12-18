import type { SavedItemDTO, UpdatePromptMetaRequest } from '../types/api.ts';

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
 * Persistence seam for user-saved prompts.
 * Replace InMemorySavedRepository with a Firestore implementation later.
 */
export interface SavedRepository {
  list(userId: string): Promise<SavedItemDTO[]>;
  getById(userId: string, id: string): Promise<SavedItemDTO | null>;
  create(userId: string, item: SavedItemDTO): Promise<SavedItemDTO>;
  updateMeta(
    userId: string,
    id: string,
    patch: UpdatePromptMetaRequest
  ): Promise<SavedItemDTO | null>;
  delete(userId: string, id: string): Promise<boolean>;
}

export class InMemorySavedRepository implements SavedRepository {
  private readonly store = new Map<string, SavedItemDTO[]>();
  private readonly maxItemsPerUser: number;
  private readonly maxUsers: number;

  constructor(options?: { maxItemsPerUser?: number; maxUsers?: number }) {
    this.maxItemsPerUser = options?.maxItemsPerUser ?? 500;
    this.maxUsers = options?.maxUsers ?? 2000;
  }

  private touchUser(userId: string): SavedItemDTO[] {
    const existing = this.store.get(userId);
    if (existing) {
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

    const fresh: SavedItemDTO[] = [];
    this.store.set(userId, fresh);
    return fresh;
  }

  async list(userId: string): Promise<SavedItemDTO[]> {
    const rawItems = this.store.get(userId) ?? [];
    return [
      ...rawItems.filter((item) => item.pinned),
      ...rawItems.filter((item) => !item.pinned),
    ];
  }

  async getById(userId: string, id: string): Promise<SavedItemDTO | null> {
    const items = this.store.get(userId);
    if (!items) return null;
    return items.find((item) => item.id === id) ?? null;
  }

  async create(userId: string, item: SavedItemDTO): Promise<SavedItemDTO> {
    const list = this.touchUser(userId);
    if (item.promptId) {
      const dupIdx = list.findIndex((entry) => entry.promptId === item.promptId);
      if (dupIdx >= 0) {
        list.splice(dupIdx, 1);
      }
    }
    list.unshift(item);

    if (list.length > this.maxItemsPerUser) {
      list.length = this.maxItemsPerUser;
    }

    return item;
  }

  async updateMeta(
    userId: string,
    id: string,
    patch: UpdatePromptMetaRequest
  ): Promise<SavedItemDTO | null> {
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

    const updated: SavedItemDTO = {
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
}
