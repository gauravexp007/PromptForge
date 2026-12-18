import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type FieldValue,
} from 'firebase/firestore';
import type {
  CanvasArchitectureDTO,
  FeedbackEntryDTO,
  FeedbackReason,
  FeedbackReaction,
  HistoryItemDTO,
  ModeKey,
  PromptTokensDTO,
  PromptTurnDTO,
  SavedItemDTO,
  TargetKey,
  UpdatePromptMetaRequest,
} from '../../server/types/api';
import {
  db,
  handleFirestoreError,
  OperationType,
  type PromptForgeUser,
} from './firebase';

export interface FirestoreUserPreferences {
  displayName?: string;
  defaultTarget?: TargetKey;
  defaultMode?: ModeKey;
  isDarkMode?: boolean;
  showWelcomeDoll?: boolean;
  reducedMotionOverride?: boolean;
}

const VALID_TARGETS = new Set<TargetKey>([
  'web',
  'mobile',
  'desktop',
  'saas',
  'paas',
  'ecommerce',
  'extension',
  'cli',
  'game',
  'agent',
]);

const VALID_MODES = new Set<ModeKey>(['concise', 'balanced', 'detailed']);

const VALID_REASONS = new Set<FeedbackReason>([
  'too_verbose',
  'missing_features',
  'generic_code',
  'wrong_stack',
  'great_structure',
  'great_efficiency',
]);

function isSafeId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  const str = typeof value === 'string' ? value : fallback;
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function clampInt(value: unknown, min: number, max: number, fallback = 0): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, num));
}

function sanitizeTokens(tokens?: Partial<PromptTokensDTO> | null): PromptTokensDTO {
  const input = clampInt(tokens?.input, 0, 200000, 0);
  const output = clampInt(tokens?.output, 0, 200000, 0);
  const rawSaved =
    typeof tokens?.savedPercent === 'number' && Number.isFinite(tokens.savedPercent)
      ? tokens.savedPercent
      : 0;
  const savedPercent = Math.min(100, Math.max(0, Math.round(rawSaved * 100) / 100));
  return { input, output, savedPercent };
}

function sanitizeTags(tags?: string[]): string[] | undefined {
  if (!Array.isArray(tags)) return undefined;
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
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

function sanitizeCanvasArchitecture(
  arch?: CanvasArchitectureDTO | null
): CanvasArchitectureDTO | undefined {
  if (!arch || !Array.isArray(arch.nodes) || arch.nodes.length === 0) return undefined;
  const nodes = arch.nodes.slice(0, 60).map((n) => {
    const cleanNode: CanvasArchitectureDTO['nodes'][number] = {
      instanceId: clampString(n.instanceId, 120, 'node'),
      blockId: clampString(n.blockId, 80, 'block'),
      x: typeof n.x === 'number' && Number.isFinite(n.x) ? Math.min(20000, Math.max(-20000, n.x)) : 0,
      y: typeof n.y === 'number' && Number.isFinite(n.y) ? Math.min(20000, Math.max(-20000, n.y)) : 0,
    };
    if (typeof n.note === 'string' && n.note.trim()) {
      cleanNode.note = clampString(n.note.trim(), 280);
    }
    return cleanNode;
  });

  const edges = (Array.isArray(arch.edges) ? arch.edges : []).slice(0, 120).map((e) => ({
    id: clampString(e.id, 140, 'edge'),
    fromNodeId: clampString(e.fromNodeId, 120, 'from'),
    toNodeId: clampString(e.toNodeId, 120, 'to'),
    label: clampString(e.label, 48, 'flows to'),
  }));

  return { nodes, edges };
}

function sanitizeTurns(turns?: PromptTurnDTO[] | null): PromptTurnDTO[] | undefined {
  if (!Array.isArray(turns) || turns.length === 0) return undefined;
  return turns.slice(0, 100).map((t) => ({
    id: clampString(t.id, 128, 'turn'),
    instruction: clampString(t.instruction, 2000, 'Follow-up'),
    prompt: clampString(t.prompt, 24000, 'Prompt'),
    tokens: sanitizeTokens(t.tokens),
    model: clampString(t.model, 100, 'promptforge'),
    latencyMs: clampInt(t.latencyMs, 0, 600000, 0),
    createdAt: clampString(t.createdAt, 48, new Date().toISOString()),
  }));
}

function timestampToIso(value: unknown, fallbackIso?: unknown): string {
  if (typeof fallbackIso === 'string' && fallbackIso.trim()) {
    return fallbackIso;
  }
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return ((value as { toDate: () => Date }).toDate()).toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  return new Date().toISOString();
}

export function isFirestoreUnavailableError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission_denied') ||
    msg.includes('failed_precondition') ||
    msg.includes('failed-precondition') ||
    msg.includes('not-found') ||
    msg.includes('unavailable') ||
    msg.includes('client is offline')
  );
}

export async function syncUserPrivateInfoToFirestore(user: PromptForgeUser): Promise<void> {
  if (!isSafeId(user.uid)) return;
  const path = `users/${user.uid}/private/info`;
  try {
    const payload: Record<string, unknown> = {
      uid: user.uid,
      updatedAt: serverTimestamp(),
    };
    if (user.email) {
      payload.email = clampString(user.email, 320);
    }
    await setDoc(doc(db, 'users', user.uid, 'private', 'info'), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserPreferencesFromFirestore(
  uid: string
): Promise<FirestoreUserPreferences | null> {
  if (!isSafeId(uid)) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const prefs: FirestoreUserPreferences = {};
    if (typeof data.displayName === 'string' && data.displayName.trim()) {
      prefs.displayName = clampString(data.displayName, 120);
    }
    if (typeof data.defaultTarget === 'string' && VALID_TARGETS.has(data.defaultTarget as TargetKey)) {
      prefs.defaultTarget = data.defaultTarget as TargetKey;
    }
    if (typeof data.defaultMode === 'string' && VALID_MODES.has(data.defaultMode as ModeKey)) {
      prefs.defaultMode = data.defaultMode as ModeKey;
    }
    if (typeof data.isDarkMode === 'boolean') {
      prefs.isDarkMode = data.isDarkMode;
    }
    if (typeof data.showWelcomeDoll === 'boolean') {
      prefs.showWelcomeDoll = data.showWelcomeDoll;
    }
    if (typeof data.reducedMotionOverride === 'boolean') {
      prefs.reducedMotionOverride = data.reducedMotionOverride;
    }
    return prefs;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferencesToFirestore(
  uid: string,
  prefs: FirestoreUserPreferences
): Promise<void> {
  if (!isSafeId(uid)) return;
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      uid,
      updatedAt: serverTimestamp(),
    };
    if (prefs.displayName !== undefined) {
      payload.displayName = clampString(prefs.displayName.trim(), 120);
    }
    if (prefs.defaultTarget !== undefined && VALID_TARGETS.has(prefs.defaultTarget)) {
      payload.defaultTarget = prefs.defaultTarget;
    }
    if (prefs.defaultMode !== undefined && VALID_MODES.has(prefs.defaultMode)) {
      payload.defaultMode = prefs.defaultMode;
    }
    if (typeof prefs.isDarkMode === 'boolean') {
      payload.isDarkMode = prefs.isDarkMode;
    }
    if (typeof prefs.showWelcomeDoll === 'boolean') {
      payload.showWelcomeDoll = prefs.showWelcomeDoll;
    }
    if (typeof prefs.reducedMotionOverride === 'boolean') {
      payload.reducedMotionOverride = prefs.reducedMotionOverride;
    }
    await setDoc(doc(db, 'users', uid), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listHistoryFromFirestore(
  uid: string,
  maxLimit = 100
): Promise<HistoryItemDTO[]> {
  if (!isSafeId(uid)) return [];
  const path = `users/${uid}/history`;
  try {
    const q = query(
      collection(db, 'users', uid, 'history'),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(200, maxLimit)))
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const target = VALID_TARGETS.has(data.target as TargetKey)
        ? (data.target as TargetKey)
        : 'web';
      const mode = VALID_MODES.has(data.mode as ModeKey) ? (data.mode as ModeKey) : 'balanced';

      const item: HistoryItemDTO = {
        id: typeof data.id === 'string' && data.id ? data.id : docSnap.id,
        userId: typeof data.userId === 'string' && data.userId ? data.userId : uid,
        idea: typeof data.idea === 'string' ? data.idea : '',
        prompt: typeof data.prompt === 'string' ? data.prompt : '',
        target,
        mode,
        tokens: sanitizeTokens(data.tokens as PromptTokensDTO | undefined),
        model: typeof data.model === 'string' && data.model ? data.model : 'promptforge',
        latencyMs: clampInt(data.latencyMs, 0, 600000, 0),
        createdAt: timestampToIso(data.createdAt, data.createdAtIso),
      };

      if (typeof data.pinned === 'boolean') item.pinned = data.pinned;
      if (typeof data.folder === 'string' && data.folder.trim()) item.folder = data.folder.trim();
      const tags = sanitizeTags(data.tags as string[] | undefined);
      if (tags) item.tags = tags;
      const turns = sanitizeTurns(data.turns as PromptTurnDTO[] | undefined);
      if (turns) item.turns = turns;
      const arch = sanitizeCanvasArchitecture(
        data.canvasArchitecture as CanvasArchitectureDTO | undefined
      );
      if (arch) item.canvasArchitecture = arch;

      return item;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createHistoryItemInFirestore(
  uid: string,
  item: HistoryItemDTO
): Promise<void> {
  if (!isSafeId(uid) || !isSafeId(item.id)) return;
  const path = `users/${uid}/history/${item.id}`;
  try {
    const payload: Record<string, unknown> = {
      id: item.id,
      ownerId: uid,
      userId: clampString(item.userId || uid, 128, uid),
      idea: clampString(item.idea.trim() || 'Untitled prompt', 4000, 'Untitled prompt'),
      prompt: clampString(item.prompt.trim() || ' ', 24000, ' '),
      target: VALID_TARGETS.has(item.target) ? item.target : 'web',
      mode: VALID_MODES.has(item.mode) ? item.mode : 'balanced',
      tokens: sanitizeTokens(item.tokens),
      model: clampString(item.model || 'promptforge', 100, 'promptforge'),
      latencyMs: clampInt(item.latencyMs, 0, 600000, 0),
      createdAtIso: clampString(item.createdAt || new Date().toISOString(), 48),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (typeof item.pinned === 'boolean') payload.pinned = item.pinned;
    if (typeof item.folder === 'string' && item.folder.trim()) {
      payload.folder = clampString(item.folder.trim(), 40);
    }
    const tags = sanitizeTags(item.tags);
    if (tags) payload.tags = tags;
    const turns = sanitizeTurns(item.turns);
    if (turns) payload.turns = turns;
    const arch = sanitizeCanvasArchitecture(item.canvasArchitecture);
    if (arch) payload.canvasArchitecture = arch;

    await setDoc(doc(db, 'users', uid, 'history', item.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateHistoryContentInFirestore(
  uid: string,
  item: HistoryItemDTO
): Promise<void> {
  if (!isSafeId(uid) || !isSafeId(item.id)) return;
  const path = `users/${uid}/history/${item.id}`;
  try {
    const patch: Record<string, unknown> = {
      idea: clampString(item.idea.trim() || 'Untitled prompt', 4000, 'Untitled prompt'),
      prompt: clampString(item.prompt.trim() || ' ', 24000, ' '),
      target: VALID_TARGETS.has(item.target) ? item.target : 'web',
      mode: VALID_MODES.has(item.mode) ? item.mode : 'balanced',
      tokens: sanitizeTokens(item.tokens),
      model: clampString(item.model || 'promptforge', 100, 'promptforge'),
      latencyMs: clampInt(item.latencyMs, 0, 600000, 0),
      updatedAt: serverTimestamp(),
    };
    const turns = sanitizeTurns(item.turns);
    if (turns) patch.turns = turns;
    const arch = sanitizeCanvasArchitecture(item.canvasArchitecture);
    if (arch) patch.canvasArchitecture = arch;

    await updateDoc(doc(db, 'users', uid, 'history', item.id), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateHistoryMetaInFirestore(
  uid: string,
  id: string,
  patch: UpdatePromptMetaRequest,
  fallbackItem?: HistoryItemDTO
): Promise<void> {
  if (!isSafeId(uid) || !isSafeId(id)) return;
  const path = `users/${uid}/history/${id}`;
  const docRef = doc(db, 'users', uid, 'history', id);

  const updatePayload: Record<string, unknown | FieldValue> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.pinned !== undefined) {
    updatePayload.pinned = Boolean(patch.pinned);
  }
  if (patch.folder !== undefined) {
    const cleanFolder = patch.folder === null ? '' : patch.folder.trim().slice(0, 40);
    updatePayload.folder = cleanFolder ? cleanFolder : deleteField();
  }
  if (patch.tags !== undefined) {
    const cleanTags = sanitizeTags(patch.tags);
    updatePayload.tags = cleanTags ? cleanTags : deleteField();
  }

  try {
    await updateDoc(docRef, updatePayload);
  } catch (error) {
    if (fallbackItem && isFirestoreUnavailableError(error)) {
      const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
      if (msg.includes('no document to update') || msg.includes('not-found')) {
        await createHistoryItemInFirestore(uid, {
          ...fallbackItem,
          pinned: patch.pinned !== undefined ? patch.pinned : fallbackItem.pinned,
          folder:
            patch.folder === undefined
              ? fallbackItem.folder
              : patch.folder === null || patch.folder.trim() === ''
                ? undefined
                : patch.folder.trim().slice(0, 40),
          tags: patch.tags !== undefined ? sanitizeTags(patch.tags) : fallbackItem.tags,
        });
        return;
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHistoryItemFromFirestore(uid: string, id: string): Promise<void> {
  if (!isSafeId(uid) || !isSafeId(id)) return;
  const path = `users/${uid}/history/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'history', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearHistoryInFirestore(uid: string): Promise<void> {
  if (!isSafeId(uid)) return;
  const path = `users/${uid}/history`;
  try {
    while (true) {
      const snap = await getDocs(query(collection(db, 'users', uid, 'history'), limit(400)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      for (const docSnap of snap.docs) {
        batch.delete(docSnap.ref);
      }
      await batch.commit();
      if (snap.size < 400) break;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listSavedFromFirestore(
  uid: string,
  maxLimit = 100
): Promise<SavedItemDTO[]> {
  if (!isSafeId(uid)) return [];
  const path = `users/${uid}/saved`;
  try {
    const q = query(
      collection(db, 'users', uid, 'saved'),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(200, maxLimit)))
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const item: SavedItemDTO = {
        id: typeof data.id === 'string' && data.id ? data.id : docSnap.id,
        userId: typeof data.userId === 'string' && data.userId ? data.userId : uid,
        title: typeof data.title === 'string' && data.title ? data.title : 'Saved prompt',
        prompt: typeof data.prompt === 'string' ? data.prompt : '',
        createdAt: timestampToIso(data.createdAt, data.createdAtIso),
      };

      if (typeof data.promptId === 'string' && data.promptId) item.promptId = data.promptId;
      if (typeof data.target === 'string' && VALID_TARGETS.has(data.target as TargetKey)) {
        item.target = data.target as TargetKey;
      }
      if (typeof data.mode === 'string' && VALID_MODES.has(data.mode as ModeKey)) {
        item.mode = data.mode as ModeKey;
      }
      if (data.tokens && typeof data.tokens === 'object') {
        item.tokens = sanitizeTokens(data.tokens as PromptTokensDTO);
      }
      if (typeof data.pinned === 'boolean') item.pinned = data.pinned;
      if (typeof data.folder === 'string' && data.folder.trim()) item.folder = data.folder.trim();
      const tags = sanitizeTags(data.tags as string[] | undefined);
      if (tags) item.tags = tags;

      return item;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSavedItemInFirestore(
  uid: string,
  item: SavedItemDTO
): Promise<void> {
  if (!isSafeId(uid) || !isSafeId(item.id)) return;
  const path = `users/${uid}/saved/${item.id}`;
  try {
    const payload: Record<string, unknown> = {
      id: item.id,
      ownerId: uid,
      userId: clampString(item.userId || uid, 128, uid),
      title: clampString(item.title.trim() || 'Saved prompt', 140, 'Saved prompt'),
      prompt: clampString(item.prompt.trim() || ' ', 24000, ' '),
      createdAtIso: clampString(item.createdAt || new Date().toISOString(), 48),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (item.promptId && isSafeId(item.promptId)) {
      payload.promptId = item.promptId;
    }
    if (item.target && VALID_TARGETS.has(item.target)) {
      payload.target = item.target;
    }
    if (item.mode && VALID_MODES.has(item.mode)) {
      payload.mode = item.mode;
    }
    if (item.tokens) {
      payload.tokens = sanitizeTokens(item.tokens);
    }
    if (typeof item.pinned === 'boolean') payload.pinned = item.pinned;
    if (typeof item.folder === 'string' && item.folder.trim()) {
      payload.folder = clampString(item.folder.trim(), 40);
    }
    const tags = sanitizeTags(item.tags);
    if (tags) payload.tags = tags;

    await setDoc(doc(db, 'users', uid, 'saved', item.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSavedMetaInFirestore(
  uid: string,
  id: string,
  patch: UpdatePromptMetaRequest,
  fallbackItem?: SavedItemDTO
): Promise<void> {
  if (!isSafeId(uid) || !isSafeId(id)) return;
  const path = `users/${uid}/saved/${id}`;
  const docRef = doc(db, 'users', uid, 'saved', id);

  const updatePayload: Record<string, unknown | FieldValue> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.pinned !== undefined) {
    updatePayload.pinned = Boolean(patch.pinned);
  }
  if (patch.folder !== undefined) {
    const cleanFolder = patch.folder === null ? '' : patch.folder.trim().slice(0, 40);
    updatePayload.folder = cleanFolder ? cleanFolder : deleteField();
  }
  if (patch.tags !== undefined) {
    const cleanTags = sanitizeTags(patch.tags);
    updatePayload.tags = cleanTags ? cleanTags : deleteField();
  }

  try {
    await updateDoc(docRef, updatePayload);
  } catch (error) {
    if (fallbackItem && isFirestoreUnavailableError(error)) {
      const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
      if (msg.includes('no document to update') || msg.includes('not-found')) {
        await createSavedItemInFirestore(uid, {
          ...fallbackItem,
          pinned: patch.pinned !== undefined ? patch.pinned : fallbackItem.pinned,
          folder:
            patch.folder === undefined
              ? fallbackItem.folder
              : patch.folder === null || patch.folder.trim() === ''
                ? undefined
                : patch.folder.trim().slice(0, 40),
          tags: patch.tags !== undefined ? sanitizeTags(patch.tags) : fallbackItem.tags,
        });
        return;
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavedItemFromFirestore(uid: string, id: string): Promise<void> {
  if (!isSafeId(uid) || !isSafeId(id)) return;
  const path = `users/${uid}/saved/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'saved', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listFeedbackFromFirestore(
  uid: string,
  maxLimit = 200
): Promise<FeedbackEntryDTO[]> {
  if (!isSafeId(uid)) return [];
  const path = `users/${uid}/feedback`;
  try {
    const q = query(
      collection(db, 'users', uid, 'feedback'),
      orderBy('updatedAt', 'desc'),
      limit(Math.max(1, Math.min(250, maxLimit)))
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        const reaction =
          data.reaction === 'like' || data.reaction === 'dislike'
            ? (data.reaction as FeedbackReaction)
            : null;
        if (!reaction) return null;

        const entry: FeedbackEntryDTO = {
          promptId: typeof data.promptId === 'string' && data.promptId ? data.promptId : docSnap.id,
          userId: uid,
          reaction,
          updatedAt: timestampToIso(data.updatedAt),
        };
        if (typeof data.reason === 'string' && VALID_REASONS.has(data.reason as FeedbackReason)) {
          entry.reason = data.reason as FeedbackReason;
        }
        if (typeof data.target === 'string' && VALID_TARGETS.has(data.target as TargetKey)) {
          entry.target = data.target as TargetKey;
        }
        if (typeof data.mode === 'string' && VALID_MODES.has(data.mode as ModeKey)) {
          entry.mode = data.mode as ModeKey;
        }
        if (typeof data.idea === 'string') entry.idea = data.idea;
        if (typeof data.promptSnippet === 'string') entry.promptSnippet = data.promptSnippet;
        if (typeof data.outputTokens === 'number') entry.outputTokens = data.outputTokens;
        return entry;
      })
      .filter((entry): entry is FeedbackEntryDTO => entry !== null);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFeedbackToFirestore(
  uid: string,
  entry: {
    promptId: string;
    reaction: FeedbackReaction | null;
    reason?: FeedbackReason;
    target?: TargetKey;
    mode?: ModeKey;
    idea?: string;
    promptSnippet?: string;
    outputTokens?: number;
  }
): Promise<void> {
  if (!isSafeId(uid) || !isSafeId(entry.promptId)) return;
  const path = `users/${uid}/feedback/${entry.promptId}`;
  const docRef = doc(db, 'users', uid, 'feedback', entry.promptId);

  if (entry.reaction === null) {
    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
    return;
  }

  try {
    const payload: Record<string, unknown> = {
      promptId: entry.promptId,
      ownerId: uid,
      reaction: entry.reaction,
      updatedAt: serverTimestamp(),
    };
    if (entry.reason && VALID_REASONS.has(entry.reason)) {
      payload.reason = entry.reason;
    }
    if (entry.target && VALID_TARGETS.has(entry.target)) {
      payload.target = entry.target;
    }
    if (entry.mode && VALID_MODES.has(entry.mode)) {
      payload.mode = entry.mode;
    }
    if (entry.idea && entry.idea.trim()) {
      payload.idea = clampString(entry.idea.trim(), 600);
    }
    if (entry.promptSnippet && entry.promptSnippet.trim()) {
      payload.promptSnippet = clampString(entry.promptSnippet.trim(), 900);
    }
    if (typeof entry.outputTokens === 'number' && Number.isFinite(entry.outputTokens)) {
      payload.outputTokens = clampInt(entry.outputTokens, 0, 50000, 0);
    }

    await setDoc(docRef, payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
