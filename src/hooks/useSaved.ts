import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CreateSavedRequest,
  SavedItemDTO,
  UpdatePromptMetaRequest,
} from '../../server/types/api';
import { ApiError, api } from '../lib/api';
import {
  createSavedItemInFirestore,
  deleteSavedItemFromFirestore,
  isFirestoreUnavailableError,
  listSavedFromFirestore,
  updateSavedMetaInFirestore,
} from '../lib/firestoreDb';

function sortSavedItems(list: SavedItemDTO[]): SavedItemDTO[] {
  const byNewest = [...list].sort((a, b) => {
    const ta = Date.parse(a.createdAt) || 0;
    const tb = Date.parse(b.createdAt) || 0;
    return tb - ta;
  });
  return [...byNewest.filter((item) => item.pinned), ...byNewest.filter((item) => !item.pinned)];
}

function mergeServerAndFirestoreSaved(
  serverItems: SavedItemDTO[],
  firestoreItems: SavedItemDTO[]
): {
  merged: SavedItemDTO[];
  toCreate: SavedItemDTO[];
} {
  const byId = new Map<string, SavedItemDTO>();
  const seenPromptIds = new Set<string>();

  for (const fsItem of firestoreItems) {
    byId.set(fsItem.id, fsItem);
    if (fsItem.promptId) seenPromptIds.add(fsItem.promptId);
  }

  const toCreate: SavedItemDTO[] = [];
  for (const sItem of serverItems) {
    if (byId.has(sItem.id)) continue;
    if (sItem.promptId && seenPromptIds.has(sItem.promptId)) continue;
    byId.set(sItem.id, sItem);
    if (sItem.promptId) seenPromptIds.add(sItem.promptId);
    toCreate.push(sItem);
  }

  return {
    merged: sortSavedItems(Array.from(byId.values())),
    toCreate,
  };
}

export function useSaved(uid: string | null = null) {
  const [items, setItems] = useState<SavedItemDTO[]>([]);
  const [loading, setLoading] = useState(Boolean(uid));
  const [error, setError] = useState<string | null>(null);

  const itemsRef = useRef<SavedItemDTO[]>([]);
  itemsRef.current = items;

  const uidRef = useRef<string | null>(uid);
  uidRef.current = uid;

  // Track temp IDs that were unsaved before their POST /saved resolved
  const cancelledTempIdsRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    const activeUid = uid;
    if (!activeUid) {
      // Guest mode: do not load or persist saved prompts until user creates an account
      setItems([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [serverResult, firestoreResult] = await Promise.allSettled([
        api.getSaved(),
        listSavedFromFirestore(activeUid, 100),
      ]);

      const serverRes = serverResult.status === 'fulfilled' ? serverResult.value : null;
      const fsItems =
        firestoreResult.status === 'fulfilled' && Array.isArray(firestoreResult.value)
          ? firestoreResult.value
          : null;

      if (fsItems !== null) {
        const { merged, toCreate } = mergeServerAndFirestoreSaved(serverRes?.items ?? [], fsItems);
        if (uidRef.current === activeUid) {
          setItems(merged);
        }
        if (toCreate.length > 0) {
          void Promise.allSettled(
            toCreate.map((item) =>
              createSavedItemInFirestore(activeUid, { ...item, userId: activeUid })
            )
          );
        }
        return;
      }

      if (serverRes) {
        if (uidRef.current === activeUid) {
          setItems(sortSavedItems(serverRes.items));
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
      setError(err instanceof ApiError ? err.message : 'Failed to load saved prompts.');
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    setItems([]);
    if (uid) {
      void refresh();
    } else {
      setLoading(false);
      setError(null);
    }
  }, [uid, refresh]);

  const savePrompt = useCallback(async (payload: CreateSavedRequest): Promise<SavedItemDTO> => {
    const activeUid = uidRef.current;
    if (!activeUid) {
      throw new Error('Create an account to save prompts.');
    }

    const tempId = `temp_sav_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const optimisticItem: SavedItemDTO = {
      id: tempId,
      userId: activeUid,
      promptId: payload.promptId,
      title: payload.title?.trim() || 'Saved prompt',
      prompt: payload.prompt ?? '',
      target: payload.target,
      mode: payload.mode,
      pinned: payload.pinned,
      folder: payload.folder,
      tags: payload.tags,
      createdAt: new Date().toISOString(),
    };

    // Instant optimistic update so the Save icon toggles with zero latency
    setItems((prev) =>
      sortSavedItems([
        optimisticItem,
        ...prev.filter(
          (item) =>
            item.id !== tempId &&
            (!optimisticItem.promptId || item.promptId !== optimisticItem.promptId)
        ),
      ])
    );

    try {
      let created: SavedItemDTO;
      try {
        created = await api.createSaved(payload);
      } catch (err) {
        // Fallback when signed in and prompt wasn't in server memory
        if (payload.prompt && err instanceof ApiError && err.status === 404) {
          created = {
            ...optimisticItem,
            id: `sav_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
          };
        } else {
          throw err;
        }
      }

      if (cancelledTempIdsRef.current.has(tempId)) {
        cancelledTempIdsRef.current.delete(tempId);
        // User already unsaved while request was in flight — clean up server record silently
        void api.deleteSavedItem(created.id).catch(() => {});
        void deleteSavedItemFromFirestore(activeUid, created.id).catch(() => {});
        return created;
      }

      await createSavedItemInFirestore(activeUid, { ...created, userId: activeUid }).catch(
        (err) => {
          if (!isFirestoreUnavailableError(err)) throw err;
        }
      );

      setItems((prev) => {
        const hasTemp = prev.some((item) => item.id === tempId);
        if (!hasTemp) return prev;
        return sortSavedItems(prev.map((item) => (item.id === tempId ? created : item)));
      });
      return created;
    } catch (err) {
      cancelledTempIdsRef.current.delete(tempId);
      setItems((prev) => prev.filter((item) => item.id !== tempId));
      throw err;
    }
  }, []);

  const updateMeta = useCallback(
    async (id: string, patch: UpdatePromptMetaRequest): Promise<SavedItemDTO | null> => {
      const activeUid = uidRef.current;
      if (!activeUid) {
        throw new Error('Create an account to organize saved prompts.');
      }

      const prevItems = itemsRef.current;
      const target = prevItems.find((item) => item.id === id);

      const optimisticNext: SavedItemDTO | null = target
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
        : null;

      setItems((prev) =>
        sortSavedItems(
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

      if (id.startsWith('temp_sav_')) {
        return null;
      }

      try {
        await Promise.all([
          updateSavedMetaInFirestore(activeUid, id, patch, target).catch((err) => {
            if (!isFirestoreUnavailableError(err)) throw err;
          }),
          api.updateSavedMeta(id, patch).catch((err) => {
            if (err instanceof ApiError && err.status === 404) return null;
            throw err;
          }),
        ]);
        return optimisticNext;
      } catch (err) {
        if (target) {
          setItems((prev) =>
            sortSavedItems(prev.map((item) => (item.id === id ? target : item)))
          );
        }
        throw err;
      }
    },
    []
  );

  const removeSaved = useCallback(async (id: string) => {
    const activeUid = uidRef.current;
    if (!activeUid) return;

    const previous = itemsRef.current;
    const removed = previous.find((item) => item.id === id);

    // Instant optimistic removal so unsave toggles with zero latency
    setItems((prev) => prev.filter((item) => item.id !== id));

    if (id.startsWith('temp_sav_')) {
      cancelledTempIdsRef.current.add(id);
      return;
    }

    try {
      await Promise.all([
        deleteSavedItemFromFirestore(activeUid, id).catch((err) => {
          if (!isFirestoreUnavailableError(err)) throw err;
        }),
        api.deleteSavedItem(id).catch((err) => {
          if (err instanceof ApiError && err.status === 404) return null;
          throw err;
        }),
      ]);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return;
      }
      if (removed) {
        setItems((prev) =>
          prev.some((item) => item.id === removed.id) ? prev : sortSavedItems([removed, ...prev])
        );
      }
      throw err;
    }
  }, []);

  return {
    items,
    loading,
    error,
    refresh,
    savePrompt,
    updateMeta,
    removeSaved,
  };
}
