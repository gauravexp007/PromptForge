import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  HistoryItemDTO,
  PromptTurnDTO,
  UpdatePromptMetaRequest,
} from '../../server/types/api';
import { ApiError, api } from '../lib/api';
import {
  clearHistoryInFirestore,
  createHistoryItemInFirestore,
  deleteHistoryItemFromFirestore,
  isFirestoreUnavailableError,
  listHistoryFromFirestore,
  updateHistoryContentInFirestore,
  updateHistoryMetaInFirestore,
} from '../lib/firestoreDb';

function sortHistoryItems(list: HistoryItemDTO[]): HistoryItemDTO[] {
  const byNewest = [...list].sort((a, b) => {
    const ta = Date.parse(a.createdAt) || 0;
    const tb = Date.parse(b.createdAt) || 0;
    return tb - ta;
  });
  return [...byNewest.filter((item) => item.pinned), ...byNewest.filter((item) => !item.pinned)];
}

function mergeTurns(
  existingTurns: PromptTurnDTO[] | undefined,
  incomingTurns: PromptTurnDTO[] | undefined,
  promptId: string
): PromptTurnDTO[] | undefined {
  if (!incomingTurns || incomingTurns.length === 0) return existingTurns;
  if (!existingTurns || existingTurns.length === 0) return incomingTurns;

  const knownIds = new Set(existingTurns.map((t) => t.id));
  const syntheticRootId = `${promptId}_t1`;
  const merged = [...existingTurns];

  for (const turn of incomingTurns) {
    if (turn.id === syntheticRootId && existingTurns.length > 0) continue;
    if (!knownIds.has(turn.id)) {
      knownIds.add(turn.id);
      merged.push(turn);
    }
  }
  return merged;
}

function mergeServerAndFirestoreHistory(
  serverItems: HistoryItemDTO[],
  firestoreItems: HistoryItemDTO[]
): {
  merged: HistoryItemDTO[];
  toCreate: HistoryItemDTO[];
  toUpdate: HistoryItemDTO[];
} {
  const firestoreMap = new Map<string, HistoryItemDTO>();
  for (const item of firestoreItems) {
    firestoreMap.set(item.id, item);
  }

  const mergedMap = new Map<string, HistoryItemDTO>(firestoreMap);
  const toCreate: HistoryItemDTO[] = [];
  const toUpdate: HistoryItemDTO[] = [];

  for (const sItem of serverItems) {
    const fsItem = firestoreMap.get(sItem.id);
    if (!fsItem) {
      mergedMap.set(sItem.id, sItem);
      toCreate.push(sItem);
      continue;
    }

    const mergedTurns = mergeTurns(fsItem.turns, sItem.turns, sItem.id);
    const turnsChanged = (mergedTurns?.length ?? 0) > (fsItem.turns?.length ?? 0);
    const promptChanged = sItem.prompt !== fsItem.prompt;

    const combined: HistoryItemDTO = {
      ...fsItem,
      prompt: promptChanged ? sItem.prompt : fsItem.prompt,
      tokens: promptChanged ? sItem.tokens : fsItem.tokens,
      model: promptChanged ? sItem.model : fsItem.model,
      latencyMs: promptChanged ? sItem.latencyMs : fsItem.latencyMs,
      turns: mergedTurns,
      canvasArchitecture: fsItem.canvasArchitecture ?? sItem.canvasArchitecture,
    };

    mergedMap.set(sItem.id, combined);

    if (turnsChanged || promptChanged) {
      toUpdate.push(combined);
    }
  }

  return {
    merged: sortHistoryItems(Array.from(mergedMap.values())),
    toCreate,
    toUpdate,
  };
}

export function useHistory(limit = 30, uid: string | null = null) {
  const [items, setItems] = useState<HistoryItemDTO[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(uid));
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const itemsRef = useRef<HistoryItemDTO[]>([]);
  itemsRef.current = items;

  const uidRef = useRef<string | null>(uid);
  uidRef.current = uid;

  // Keep guest-mode prompts strictly in React memory (never persisted across reloads)
  const recordGuestItem = useCallback((item: HistoryItemDTO) => {
    if (uidRef.current) return;
    setItems((prev) => {
      const existing = prev.find((entry) => entry.id === item.id);
      if (!existing) {
        return sortHistoryItems([item, ...prev]);
      }

      const nextTurn: PromptTurnDTO = {
        id: `${item.id}_t${(existing.turns?.length ?? 1) + 1}`,
        instruction: item.idea,
        prompt: item.prompt,
        tokens: item.tokens,
        model: item.model,
        latencyMs: item.latencyMs,
        createdAt: new Date().toISOString(),
      };

      const baseTurns: PromptTurnDTO[] =
        existing.turns && existing.turns.length > 0
          ? existing.turns
          : [
              {
                id: `${existing.id}_t1`,
                instruction: existing.idea,
                prompt: existing.prompt,
                tokens: existing.tokens,
                model: existing.model,
                latencyMs: existing.latencyMs,
                createdAt: existing.createdAt,
              },
            ];

      const updated: HistoryItemDTO = {
        ...existing,
        prompt: item.prompt,
        tokens: item.tokens,
        model: item.model,
        latencyMs: item.latencyMs,
        turns: [...baseTurns, nextTurn],
        canvasArchitecture: item.canvasArchitecture ?? existing.canvasArchitecture,
      };
      return sortHistoryItems(prev.map((entry) => (entry.id === item.id ? updated : entry)));
    });
  }, []);

  const refresh = useCallback(async () => {
    const activeUid = uid;
    if (!activeUid) {
      // Guest mode: do not load persisted history from server or Firestore
      setLoading(false);
      setError(null);
      setNextCursor(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [serverResult, firestoreResult] = await Promise.allSettled([
        api.getHistory({ limit }),
        listHistoryFromFirestore(activeUid, Math.max(limit, 100)),
      ]);

      const serverRes = serverResult.status === 'fulfilled' ? serverResult.value : null;
      const fsItems =
        firestoreResult.status === 'fulfilled' && Array.isArray(firestoreResult.value)
          ? firestoreResult.value
          : null;

      if (fsItems !== null) {
        const { merged, toCreate, toUpdate } = mergeServerAndFirestoreHistory(
          serverRes?.items ?? [],
          fsItems
        );
        if (uidRef.current === activeUid) {
          setItems(merged);
          setNextCursor(serverRes?.nextCursor ?? null);
        }

        // Sync any newly generated/refined server prompts into Firestore
        if (toCreate.length > 0 || toUpdate.length > 0) {
          void Promise.allSettled([
            ...toCreate.map((item) =>
              createHistoryItemInFirestore(activeUid, { ...item, userId: activeUid })
            ),
            ...toUpdate.map((item) =>
              updateHistoryContentInFirestore(activeUid, { ...item, userId: activeUid })
            ),
          ]);
        }
        return;
      }

      if (serverRes) {
        if (uidRef.current === activeUid) {
          setItems(sortHistoryItems(serverRes.items));
          setNextCursor(serverRes.nextCursor);
        }
        return;
      }

      if (
        firestoreResult.status === 'rejected' &&
        !isFirestoreUnavailableError(firestoreResult.reason)
      ) {
        throw firestoreResult.reason;
      }
      if (serverResult.status === 'rejected') {
        throw serverResult.reason;
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load prompt history.');
    } finally {
      setLoading(false);
    }
  }, [limit, uid]);

  useEffect(() => {
    // Clear previous session/account items immediately on auth state change
    setItems([]);
    setNextCursor(null);
    if (uid) {
      void refresh();
    } else {
      setLoading(false);
      setError(null);
    }
  }, [uid, refresh]);

  const loadMore = useCallback(async () => {
    if (!uidRef.current || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await api.getHistory({ limit, cursor: nextCursor });
      setItems((prev) => {
        const map = new Map(prev.map((item) => [item.id, item]));
        for (const next of res.items) {
          if (!map.has(next.id)) map.set(next.id, next);
        }
        return sortHistoryItems(Array.from(map.values()));
      });
      setNextCursor(res.nextCursor);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load more history.');
    } finally {
      setLoadingMore(false);
    }
  }, [limit, nextCursor, loadingMore]);

  const updateMeta = useCallback(
    async (id: string, patch: UpdatePromptMetaRequest): Promise<HistoryItemDTO> => {
      const prevItems = itemsRef.current;
      const target = prevItems.find((item) => item.id === id);
      const activeUid = uidRef.current;

      const optimisticNext: HistoryItemDTO | undefined = target
        ? {
            ...target,
            pinned: patch.pinned !== undefined ? patch.pinned : target.pinned,
            folder:
              patch.folder === undefined
                ? target.folder
                : patch.folder === null || patch.folder.trim() === ''
                  ? undefined
                  : patch.folder.trim(),
            tags:
              patch.tags !== undefined
                ? patch.tags.length > 0
                  ? patch.tags
                  : undefined
                : target.tags,
          }
        : undefined;

      if (!activeUid) {
        if (!optimisticNext) {
          throw new Error('Create an account to organize and save prompts.');
        }
        setItems((prev) =>
          sortHistoryItems(prev.map((item) => (item.id === id ? optimisticNext : item)))
        );
        return optimisticNext;
      }

      setItems((prev) =>
        sortHistoryItems(
          prev.map((item) => {
            if (item.id !== id) return item;
            const nextFolder =
              patch.folder === undefined
                ? item.folder
                : patch.folder === null || patch.folder.trim() === ''
                  ? undefined
                  : patch.folder.trim();
            return {
              ...item,
              pinned: patch.pinned !== undefined ? patch.pinned : item.pinned,
              folder: nextFolder,
              tags:
                patch.tags !== undefined
                  ? patch.tags.length > 0
                    ? patch.tags
                    : undefined
                  : item.tags,
            };
          })
        )
      );

      try {
        await Promise.all([
          updateHistoryMetaInFirestore(activeUid, id, patch, target).catch((err) => {
            if (!isFirestoreUnavailableError(err)) throw err;
          }),
          api.updateHistoryMeta(id, patch).catch((err) => {
            if (err instanceof ApiError && err.status === 404) return null;
            throw err;
          }),
        ]);
        return optimisticNext as HistoryItemDTO;
      } catch (err) {
        if (target) {
          setItems((prev) =>
            sortHistoryItems(prev.map((item) => (item.id === id ? target : item)))
          );
        }
        throw err;
      }
    },
    []
  );

  const remove = useCallback(async (id: string) => {
    const activeUid = uidRef.current;
    if (activeUid) {
      await Promise.all([
        deleteHistoryItemFromFirestore(activeUid, id).catch((err) => {
          if (!isFirestoreUnavailableError(err)) throw err;
        }),
        api.deleteHistoryItem(id).catch((err) => {
          if (err instanceof ApiError && err.status === 404) return null;
          throw err;
        }),
      ]);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearAll = useCallback(async () => {
    const activeUid = uidRef.current;
    if (activeUid) {
      await Promise.all([
        clearHistoryInFirestore(activeUid).catch((err) => {
          if (!isFirestoreUnavailableError(err)) throw err;
        }),
        api.clearHistory(),
      ]);
    }
    setItems([]);
    setNextCursor(null);
  }, []);

  return {
    items,
    nextCursor,
    loading,
    loadingMore,
    error,
    refresh,
    loadMore,
    recordGuestItem,
    updateMeta,
    remove,
    clearAll,
  };
}
