import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { Lock, Menu, Search } from 'lucide-react';
import { CornerDotMatrix } from './components/CornerDotMatrix';
import { GradientBackground } from './components/GradientBackground';
import {
  type ActiveDraftPrompt,
  MyPromptsView,
  type PendingFollowUp,
} from './components/MyPromptsView';
import { OutputCard, type PromptFeedbackEvent } from './components/OutputCard';
import {
  type CanvasArchitectureDraft,
  PlaygroundCanvas,
} from './components/PlaygroundCanvas';
import { PlaygroundCompare } from './components/PlaygroundCompare';
import { PlaygroundGuided } from './components/PlaygroundGuided';
import { PromptBox } from './components/PromptBox';
import { PromptSuggestions, type QuickSuggestion } from './components/PromptSuggestions';
import { RotatingTagline } from './components/RotatingTagline';
import {
  ElasticGradientSwitch,
  MOTION_EASE_IN,
  MOTION_EASE_OUT,
} from './components/MotionPrimitives';
import {
  DocsView,
  PlaygroundControlsBar,
  SavedView,
  TemplatesGalleryView,
  UsageView,
} from './components/SecondaryViews';
import { BrandIntroOverlay } from './components/BrandIntroOverlay';
import { BrandLogo } from './components/BrandLogo';
import { Sidebar } from './components/Sidebar';
import { Toast } from './components/Toast';
import { TopBadge } from './components/TopBadge';
import { WelcomeDoll } from './components/WelcomeDoll';
import { type SwitchToggleOrigin } from './components/SparkleToggleSwitch';
import { ActiveModalType, WorkspaceModals } from './components/WorkspaceModals';
import {
  buildConstraintContextDirectives,
  DEFAULT_PLAYGROUND_TOGGLES,
} from './data/playgroundConstraints';
import { INITIAL_NOTIFICATIONS, MODE_LABELS, TARGET_LABELS } from './data/uiConfig';
import { useGeneratePrompt } from './hooks/useGeneratePrompt';
import { useHistory } from './hooks/useHistory';
import { useSaved } from './hooks/useSaved';
import { useSmoothFlowScroll } from './hooks/useSmoothFlowScroll';
import { useTemplates } from './hooks/useTemplates';
import { useTokenCount } from './hooks/useTokenCount';
import { api } from './lib/api';
import { type PromptForgeUser, subscribeToFirebaseAuth } from './lib/firebase';
import {
  type FirestoreUserPreferences,
  listFeedbackFromFirestore,
  loadUserPreferencesFromFirestore,
  saveFeedbackToFirestore,
  saveUserPreferencesToFirestore,
  syncUserPrivateInfoToFirestore,
} from './lib/firestoreDb';
import type {
  CanvasArchitectureDTO,
  ContextAttachment,
  HistoryItemDTO,
  ModeKey,
  NavSection,
  NotificationItem,
  PlaygroundToggles,
  SavedItemDTO,
  TargetKey,
  TemplateDTO,
  UpdatePromptMetaRequest,
} from './types/prompt';
import { formatPromptHeading } from './utils/promptHeading';
import { carryOverPromptVersions } from './utils/promptDiff';
import {
  GUEST_FREE_PROMPT_LIMIT,
  getGuestPromptCount,
  getGuestPromptsRemaining,
  incrementGuestPromptCount,
} from './utils/guestQuota';
import {
  DEFAULT_SHORTCUTS,
  formatShortcutInline,
  loadShortcuts,
  matchesShortcut,
  saveShortcuts,
  SHORTCUT_DEFINITIONS,
  type ShortcutActionId,
  type ShortcutBinding,
  type ShortcutMap,
} from './utils/shortcuts';
import { analyzeTargetFromText } from './utils/targetAnalyzer';

export default function App() {
  const prefersReducedMotion = useReducedMotion();

  // Layout & navigation state
  const [introDone, setIntroDone] = useState(false);
  const handleIntroComplete = useCallback(() => setIntroDone(true), []);
  const [activeNav, setActiveNav] = useState<NavSection>('new-prompt');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveModalType>(null);
  const [accountInitialTab, setAccountInitialTab] = useState<'signup' | 'signin'>('signup');
  const [authUser, setAuthUser] = useState<PromptForgeUser | null>(null);
  const [guestPromptsUsed, setGuestPromptsUsed] = useState<number>(() => getGuestPromptCount());
  const [reducedMotionOverride, setReducedMotionOverride] = useState(false);
  const [showWelcomeDoll, setShowWelcomeDoll] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem('pf-show-doll') !== 'false';
    } catch {
      return true;
    }
  });
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem('pf-theme') !== 'light';
    } catch {
      return true;
    }
  });
  const [shortcuts, setShortcuts] = useState<ShortcutMap>(() => loadShortcuts());
  const themeTransitionTimerRef = useRef<number | null>(null);

  // Prompt workbench inputs (dedicated to creating a new prompt)
  const [input, setInput] = useState('');
  const [defaultTarget, setDefaultTarget] = useState<TargetKey>('web');
  const [target, setTarget] = useState<TargetKey>('web');
  const [isTargetManual, setIsTargetManual] = useState(false);
  const [mode, setMode] = useState<ModeKey>('balanced');
  const [attachments, setAttachments] = useState<ContextAttachment[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [promptFocused, setPromptFocused] = useState(false);
  const [canvasEditDraft, setCanvasEditDraft] = useState<CanvasArchitectureDraft | null>(null);

  const targetAnalysis = useMemo(() => analyzeTargetFromText(input), [input]);
  const autoDetectedTarget: TargetKey | null = targetAnalysis.matched
    ? targetAnalysis.target
    : null;
  const isTargetAuto = !isTargetManual && autoDetectedTarget !== null;

  const prevInputNonEmptyRef = useRef(false);

  // Automatically analyze user text and select the best-fitting target unless manually overridden
  useEffect(() => {
    const hasText = input.trim().length > 0;
    const wasNonEmpty = prevInputNonEmptyRef.current;
    prevInputNonEmptyRef.current = hasText;

    if (!hasText) {
      // Only reset manual override when previously typed text is cleared back to empty
      if (wasNonEmpty) {
        setIsTargetManual(false);
        setTarget(defaultTarget);
      } else if (!isTargetManual) {
        setTarget(defaultTarget);
      }
      return;
    }

    if (isTargetManual) return;

    const timer = window.setTimeout(() => {
      if (targetAnalysis.matched) {
        setTarget(targetAnalysis.target);
      } else {
        setTarget(defaultTarget);
      }
    }, 110);

    return () => window.clearTimeout(timer);
  }, [input, isTargetManual, targetAnalysis, defaultTarget]);

  const handleManualTargetChange = useCallback((nextTarget: TargetKey) => {
    setTarget(nextTarget);
    setIsTargetManual(true);
  }, []);

  const handleResetAutoTarget = useCallback(() => {
    setIsTargetManual(false);
    setTarget(autoDetectedTarget ?? defaultTarget);
  }, [autoDetectedTarget, defaultTarget]);

  // My Prompts selection & in-flight draft / follow-up / background generation context
  const [selectedPromptId, setSelectedPromptId] = useState<string | null>(null);
  const [activeDraft, setActiveDraft] = useState<ActiveDraftPrompt | null>(null);
  const [pendingFollowUp, setPendingFollowUp] = useState<PendingFollowUp | null>(null);
  const [newPromptRunMode, setNewPromptRunMode] = useState<'idle' | 'watching' | 'background'>(
    'idle'
  );
  const [backgroundDraft, setBackgroundDraft] = useState<ActiveDraftPrompt | null>(null);

  const newPromptRunModeRef = useRef(newPromptRunMode);
  newPromptRunModeRef.current = newPromptRunMode;
  const backgroundDraftRef = useRef(backgroundDraft);
  backgroundDraftRef.current = backgroundDraft;

  // Playground constraint switches & Single vs Guided Q&A vs Visual Canvas vs A/B Split Compare mode
  const [playgroundViewMode, setPlaygroundViewMode] = useState<
    'single' | 'guided' | 'canvas' | 'compare'
  >('single');
  const [compareBusy, setCompareBusy] = useState(false);
  const [guidedBusy, setGuidedBusy] = useState(false);
  const [canvasBusy, setCanvasBusy] = useState(false);
  const [promptBoxBusy, setPromptBoxBusy] = useState(false);
  const [playgroundToggles, setPlaygroundToggles] = useState<PlaygroundToggles>(() => ({
    ...DEFAULT_PLAYGROUND_TOGGLES,
  }));

  // Notifications & toast
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const mainScrollRef = useRef<HTMLDivElement>(null);
  const newPromptBoxRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2800);
  }, []);

  // API + Firestore-backed hooks
  const templatesState = useTemplates();
  const authUid = authUser?.uid ?? null;
  const promptsState = useHistory(100, authUid);
  const savedState = useSaved(authUid);

  const authUidRef = useRef<string | null>(authUid);
  authUidRef.current = authUid;
  const prevAuthUidRef = useRef<string | null | undefined>(undefined);
  const inputTrimmedRef = useRef(false);
  inputTrimmedRef.current = Boolean(input.trim());
  const defaultTargetRef = useRef(defaultTarget);
  defaultTargetRef.current = defaultTarget;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const showWelcomeDollRef = useRef(showWelcomeDoll);
  showWelcomeDollRef.current = showWelcomeDoll;
  const reducedMotionOverrideRef = useRef(reducedMotionOverride);
  reducedMotionOverrideRef.current = reducedMotionOverride;

  const persistUserPreferences = useCallback((patch: FirestoreUserPreferences) => {
    const uid = authUidRef.current;
    if (!uid) return;
    void saveUserPreferencesToFirestore(uid, patch).catch(() => {
      // Non-blocking: local state remains updated even if Firestore rules aren't deployed yet
    });
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToFirebaseAuth((nextUser) => {
      setAuthUser(nextUser);
      const nextUid = nextUser?.uid ?? null;
      const prevUid = prevAuthUidRef.current;
      prevAuthUidRef.current = nextUid;

      if (prevUid !== undefined && prevUid !== nextUid) {
        setSelectedPromptId(null);
      }

      if (!nextUser || !nextUid) return;

      // Sync isolated PII (/users/{uid}/private/info)
      void syncUserPrivateInfoToFirestore(nextUser).catch(() => {});

      // Load user workspace preferences from Firestore (or seed initial prefs on first login)
      void loadUserPreferencesFromFirestore(nextUid)
        .then((prefs) => {
          if (authUidRef.current !== nextUid) return;
          if (!prefs) {
            void saveUserPreferencesToFirestore(nextUid, {
              ...(nextUser.displayName ? { displayName: nextUser.displayName } : {}),
              defaultTarget: defaultTargetRef.current,
              defaultMode: modeRef.current,
              isDarkMode: isDarkModeRef.current,
              showWelcomeDoll: showWelcomeDollRef.current,
              reducedMotionOverride: reducedMotionOverrideRef.current,
            }).catch(() => {});
            return;
          }

          if (prefs.defaultTarget) {
            setDefaultTarget(prefs.defaultTarget);
            if (!inputTrimmedRef.current) {
              setTarget(prefs.defaultTarget);
              setIsTargetManual(false);
            }
          }
          if (prefs.defaultMode) {
            setMode(prefs.defaultMode);
          }
          if (typeof prefs.isDarkMode === 'boolean') {
            setIsDarkMode(prefs.isDarkMode);
          }
          if (typeof prefs.showWelcomeDoll === 'boolean') {
            setShowWelcomeDoll(prefs.showWelcomeDoll);
          }
          if (typeof prefs.reducedMotionOverride === 'boolean') {
            setReducedMotionOverride(prefs.reducedMotionOverride);
          }
        })
        .catch(() => {});

      // Sync Firestore feedback reactions into localStorage
      void listFeedbackFromFirestore(nextUid, 200)
        .then((entries) => {
          if (authUidRef.current !== nextUid || entries.length === 0) return;
          try {
            const raw = window.localStorage.getItem('pf-prompt-feedback-v1');
            const existing = raw ? (JSON.parse(raw) as Record<string, 'like' | 'dislike'>) : {};
            const merged: Record<string, 'like' | 'dislike'> = { ...existing };
            for (const entry of entries) {
              merged[entry.promptId] = entry.reaction;
            }
            window.localStorage.setItem('pf-prompt-feedback-v1', JSON.stringify(merged));
          } catch {
            // Ignore storage errors
          }
        })
        .catch(() => {});
    });
    return unsubscribe;
  }, []);

  const versionCarryOverRef = useRef<{
    fromKey: string;
    fallbackPrompt?: string;
    fallbackTokens?: number;
  } | null>(null);

  const activeDraftRef = useRef<ActiveDraftPrompt | null>(activeDraft);
  activeDraftRef.current = activeDraft;

  const openAccountModal = useCallback((tab: 'signup' | 'signin' = 'signup') => {
    setAccountInitialTab(tab);
    setActiveModal('account');
  }, []);

  const ensureCanGenerate = useCallback(
    (needed = 1): boolean => {
      if (authUidRef.current) return true;
      const used = getGuestPromptCount();
      setGuestPromptsUsed(used);
      const remaining = getGuestPromptsRemaining(used);
      if (remaining >= needed) return true;
      if (remaining <= 0) {
        showToast(
          `You've used all ${GUEST_FREE_PROMPT_LIMIT} free prompts. Create a free account to keep generating and save your work.`
        );
        openAccountModal('signup');
        return false;
      }
      showToast(
        `Only ${remaining} free prompt${remaining === 1 ? '' : 's'} left. Run a single prompt or create a free account.`
      );
      return false;
    },
    [openAccountModal, showToast]
  );

  const consumeGuestPrompt = useCallback(() => {
    if (authUidRef.current) return;
    const nextUsed = incrementGuestPromptCount(1);
    setGuestPromptsUsed(nextUsed);
  }, []);

  const guardPlaygroundAction = useCallback(
    (needed = 1): boolean => {
      if (!authUidRef.current) {
        showToast('Create a free account or sign in to use Playground');
        openAccountModal('signup');
        return false;
      }
      return ensureCanGenerate(needed);
    },
    [ensureCanGenerate, openAccountModal, showToast]
  );

  const recordGuestPromptResult = useCallback(
    (res: {
      id: string;
      prompt: string;
      tokens: { input: number; output: number; savedPercent: number };
      meta: { target: TargetKey; mode: ModeKey; model: string; latencyMs: number };
      canvasArchitecture?: CanvasArchitectureDTO;
    }, fallbackIdea: string) => {
      if (authUidRef.current) return;
      promptsState.recordGuestItem({
        id: res.id,
        userId: 'guest',
        idea: fallbackIdea,
        prompt: res.prompt,
        target: res.meta.target,
        mode: res.meta.mode,
        tokens: res.tokens,
        model: res.meta.model,
        latencyMs: res.meta.latencyMs,
        createdAt: new Date().toISOString(),
        ...(res.canvasArchitecture ? { canvasArchitecture: res.canvasArchitecture } : {}),
      });
    },
    [promptsState]
  );

  const generator = useGeneratePrompt({
    onSuccess: (res) => {
      if (!authUidRef.current) {
        consumeGuestPrompt();
        const draftIdea =
          (newPromptRunModeRef.current === 'background'
            ? backgroundDraftRef.current?.idea
            : activeDraftRef.current?.idea) || 'Untitled prompt';
        recordGuestPromptResult(res, draftIdea);
      } else {
        void promptsState.refresh();
      }
      if (newPromptRunModeRef.current === 'background') {
        versionCarryOverRef.current = null;
        const heading = backgroundDraftRef.current
          ? formatPromptHeading(backgroundDraftRef.current.idea)
          : 'Your prompt';
        setNewPromptRunMode('idle');
        setBackgroundDraft(null);
        setActiveDraft(null);
        setPendingFollowUp(null);
        showToast(`${heading} is ready in My Prompts`);
        return;
      }

      if (versionCarryOverRef.current) {
        const carry = versionCarryOverRef.current;
        versionCarryOverRef.current = null;
        carryOverPromptVersions(
          carry.fromKey,
          res.id,
          carry.fallbackPrompt
            ? { prompt: carry.fallbackPrompt, tokens: carry.fallbackTokens }
            : undefined
        );
      }

      setSelectedPromptId(res.id);
      setPendingFollowUp(null);
      setBackgroundDraft(null);
    },
  });

  const attachmentTokens = useMemo(
    () => attachments.reduce((sum, a) => sum + a.tokens, 0),
    [attachments]
  );

  const { inputTokens, estimatedOutputTokens } = useTokenCount(
    input,
    mode,
    attachmentTokens,
    300
  );

  const effectiveReducedMotion = Boolean(prefersReducedMotion || reducedMotionOverride);

  useEffect(() => {
    document.documentElement.setAttribute(
      'data-reduced-motion',
      reducedMotionOverride ? 'true' : 'false'
    );
  }, [reducedMotionOverride]);

  useEffect(() => {
    try {
      window.localStorage.setItem('pf-show-doll', showWelcomeDoll ? 'true' : 'false');
    } catch {
      // Ignore storage failures in private contexts
    }
  }, [showWelcomeDoll]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDarkMode);
    root.style.colorScheme = isDarkMode ? 'dark' : 'light';
    try {
      window.localStorage.setItem('pf-theme', isDarkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage failures in private contexts
    }
  }, [isDarkMode]);

  const isDarkModeRef = useRef(isDarkMode);
  isDarkModeRef.current = isDarkMode;

  const handleToggleDarkMode = useCallback(
    (_origin?: SwitchToggleOrigin) => {
      const root = document.documentElement;
      const nextDark = !isDarkModeRef.current;

      if (effectiveReducedMotion) {
        setIsDarkMode(nextDark);
        persistUserPreferences({ isDarkMode: nextDark });
        return;
      }

      // Apply staggered transition delays before toggling .dark so every section
      // (Settings -> Background -> Sidebar -> Text Box -> Buttons -> Suggestions)
      // locks its pre-toggle colors and fades separately on its own schedule.
      root.classList.remove('pf-vt-active');
      root.classList.add('pf-theme-transitioning');
      void root.offsetHeight;

      if (themeTransitionTimerRef.current) {
        window.clearTimeout(themeTransitionTimerRef.current);
      }
      themeTransitionTimerRef.current = window.setTimeout(() => {
        root.classList.remove('pf-theme-transitioning');
      }, 1150);

      root.classList.toggle('dark', nextDark);
      root.style.colorScheme = nextDark ? 'dark' : 'light';
      setIsDarkMode(nextDark);
      persistUserPreferences({ isDarkMode: nextDark });
    },
    [effectiveReducedMotion, persistUserPreferences]
  );

  useEffect(() => {
    saveShortcuts(shortcuts);
  }, [shortcuts]);

  const handleUpdateShortcut = useCallback(
    (id: ShortcutActionId, binding: ShortcutBinding) => {
      setShortcuts((prev) => ({ ...prev, [id]: binding }));
      const label = SHORTCUT_DEFINITIONS.find((d) => d.id === id)?.label ?? 'Shortcut';
      showToast(`${label} set to ${formatShortcutInline(binding)}`);
    },
    [showToast]
  );

  const handleResetShortcuts = useCallback(() => {
    setShortcuts({ ...DEFAULT_SHORTCUTS });
    showToast('Shortcuts reset to defaults');
  }, [showToast]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (matchesShortcut(e, shortcuts.quickSearch)) {
        e.preventDefault();
        setActiveModal((prev) => (prev === 'search' ? null : 'search'));
      } else if (matchesShortcut(e, shortcuts.toggleSidebar)) {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [shortcuts.quickSearch, shortcuts.toggleSidebar]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (themeTransitionTimerRef.current) window.clearTimeout(themeTransitionTimerRef.current);
    };
  }, []);

  const copyToClipboard = useCallback(
    async (text: string, toastMessage = 'Optimized prompt copied to clipboard') => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const fallback = document.createElement('textarea');
        fallback.value = text;
        fallback.style.position = 'fixed';
        fallback.style.opacity = '0';
        document.body.appendChild(fallback);
        fallback.select();
        document.execCommand('copy');
        document.body.removeChild(fallback);
      }
      showToast(toastMessage);
    },
    [showToast]
  );

  const copyMessageToClipboard = useCallback(
    (text: string) => {
      void copyToClipboard(text, 'Message copied to clipboard');
    },
    [copyToClipboard]
  );

  const sharePrompt = useCallback(
    async (text: string) => {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: 'PromptForge Optimized Prompt',
            text,
          });
          showToast('Prompt shared');
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const fallback = document.createElement('textarea');
        fallback.value = text;
        fallback.style.position = 'fixed';
        fallback.style.opacity = '0';
        document.body.appendChild(fallback);
        fallback.select();
        document.execCommand('copy');
        document.body.removeChild(fallback);
      }
      showToast('Shareable prompt copied to clipboard');
    },
    [showToast]
  );

  // Sync persisted server feedback reactions into localStorage only when signed in
  useEffect(() => {
    if (!authUid) return;
    let active = true;
    void api
      .getFeedback()
      .then((summary) => {
        if (!active) return;
        const map: Record<string, 'like' | 'dislike'> = {};
        for (const [id, entry] of Object.entries(summary.entries)) {
          map[id] = entry.reaction;
        }
        try {
          window.localStorage.setItem('pf-prompt-feedback-v1', JSON.stringify(map));
        } catch {
          // Ignore storage errors
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, [authUid]);

  const handlePromptFeedback = useCallback(
    (event: PromptFeedbackEvent) => {
      if (!authUidRef.current) {
        showToast('Create a free account to save feedback and personalize prompts');
        return;
      }

      if (event.reason) {
        showToast('Feedback saved — future prompts will adapt automatically');
      } else if (event.reaction === 'like') {
        showToast('Liked — saved to tune future prompts to your style');
      } else if (event.reaction === 'dislike') {
        showToast('Feedback recorded — pick a reason below or regenerate');
      }

      const resolvedTarget = event.target ?? activeDraft?.target ?? target;
      const resolvedMode = event.mode ?? activeDraft?.mode ?? mode;
      const resolvedIdea = activeDraft?.idea?.slice(0, 500) || input.trim().slice(0, 500) || undefined;

      void saveFeedbackToFirestore(authUidRef.current, {
        promptId: event.promptId,
        reaction: event.reaction,
        reason: event.reason,
        target: resolvedTarget,
        mode: resolvedMode,
        idea: resolvedIdea,
        promptSnippet: event.promptSnippet,
        outputTokens: event.outputTokens,
      }).catch(() => {});

      void api
        .submitFeedback({
          promptId: event.promptId,
          reaction: event.reaction,
          reason: event.reason,
          target: resolvedTarget,
          mode: resolvedMode,
          idea: resolvedIdea,
          promptSnippet: event.promptSnippet,
          outputTokens: event.outputTokens,
        })
        .catch(() => {
          // Non-blocking: local feedback already saved
        });
    },
    [showToast, activeDraft, target, mode, input]
  );

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );

  const savedByPromptId = useMemo(() => {
    const map = new Map<string, SavedItemDTO>();
    for (const item of savedState.items) {
      if (item.promptId) map.set(item.promptId, item);
    }
    return map;
  }, [savedState.items]);

  const savedPromptIds = useMemo(() => new Set(savedByPromptId.keys()), [savedByPromptId]);

  const currentResultSavedEntry = generator.result
    ? savedByPromptId.get(generator.result.id) ?? null
    : null;

  const buildContextSummary = useCallback(
    (includePlaygroundSwitches: boolean): string | undefined => {
      const parts: string[] = [];
      if (attachments.length > 0) {
        parts.push(attachments.map((a) => `${a.name}: ${a.summary}`).join('; '));
      }
      if (includePlaygroundSwitches) {
        const constraintBlock = buildConstraintContextDirectives(playgroundToggles);
        if (constraintBlock) {
          parts.push(constraintBlock);
        }
      }
      return parts.length > 0 ? parts.join(' | ').slice(0, 1980) : undefined;
    },
    [attachments, playgroundToggles]
  );

  // Redirect smoothly from "New prompt" to "My Prompts" ONLY once streaming starts (if still watching)
  // If user switched tabs while thinking, continue in background without redirecting
  useEffect(() => {
    if (newPromptRunMode === 'watching') {
      if (generator.streamedText.length > 0 || generator.status === 'success') {
        setNewPromptRunMode('idle');
        setInput('');
        setAttachments([]);
        setActiveNav('my-prompts');
        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      if (generator.status === 'error') {
        setNewPromptRunMode('idle');
        setBackgroundDraft(null);
        setValidationError(
          generator.error?.message ?? 'Could not generate prompt. Please try again.'
        );
      }
      return;
    }

    if (newPromptRunMode === 'background' && generator.status === 'error') {
      setNewPromptRunMode('idle');
      setBackgroundDraft(null);
      showToast(generator.error?.message ?? 'Background prompt generation failed');
    }
  }, [newPromptRunMode, generator.streamedText, generator.status, generator.error, showToast]);

  // Submit from "New prompt": stay on New prompt while thinking; redirect once streaming begins
  const handleSubmitNewPrompt = useCallback(() => {
    if (generator.isBusy) {
      setValidationError(
        'A prompt is already generating in the background — view it in My Prompts or wait a moment.'
      );
      return;
    }

    const trimmed = input.trim();
    if (!trimmed) {
      setValidationError('Describe what you want to build before optimizing.');
      textareaRef.current?.focus();
      return;
    }
    if (trimmed.length > 4000) {
      setValidationError('Idea exceeds the 4,000 character limit.');
      textareaRef.current?.focus();
      return;
    }

    if (!ensureCanGenerate(1)) {
      return;
    }

    const resolvedTarget =
      !isTargetManual && targetAnalysis.matched ? targetAnalysis.target : target;
    if (resolvedTarget !== target) {
      setTarget(resolvedTarget);
    }

    const contextSummary = buildContextSummary(false);
    const draft: ActiveDraftPrompt = { idea: trimmed, target: resolvedTarget, mode };

    setValidationError(null);
    versionCarryOverRef.current = null;
    setActiveDraft(draft);
    setBackgroundDraft(draft);
    setPendingFollowUp(null);
    setSelectedPromptId(null);
    setNewPromptRunMode('watching');

    void generator.generate({
      idea: trimmed,
      target: resolvedTarget,
      mode,
      contextSummary,
    });
  }, [input, target, isTargetManual, targetAnalysis, mode, buildContextSummary, generator, ensureCanGenerate]);

  // Send a follow-up / add-on inside the same My Prompts chat
  const handleSendFollowUp = useCallback(
    (params: {
      id: string;
      instruction: string;
      currentPrompt: string;
      idea: string;
      target: TargetKey;
      mode: ModeKey;
    }) => {
      if (generator.isBusy) return;
      if (!ensureCanGenerate(1)) return;
      setNewPromptRunMode('idle');
      setSelectedPromptId(params.id);
      setActiveDraft({ idea: params.idea, target: params.target, mode: params.mode });
      setPendingFollowUp({ promptId: params.id, instruction: params.instruction });

      void generator.refine({
        id: params.id,
        instruction: params.instruction,
        currentPrompt: params.currentPrompt,
        idea: params.idea,
        target: params.target,
        mode: params.mode,
      });
    },
    [generator, ensureCanGenerate]
  );

  const handleCancelGeneration = useCallback(() => {
    versionCarryOverRef.current = null;
    setNewPromptRunMode('idle');
    setBackgroundDraft(null);
    setPendingFollowUp(null);
    generator.cancel();
  }, [generator]);

  // Submit inside Playground (keeps output inline inside Playground)
  const handleSubmitPlayground = useCallback(() => {
    if (!authUidRef.current) {
      showToast('Create a free account or sign in to use Playground');
      openAccountModal('signup');
      return;
    }
    const trimmed = input.trim();
    if (!trimmed) {
      setValidationError('Describe what you want to build before optimizing.');
      textareaRef.current?.focus();
      return;
    }
    if (trimmed.length > 4000) {
      setValidationError('Idea exceeds the 4,000 character limit.');
      textareaRef.current?.focus();
      return;
    }

    if (!ensureCanGenerate(1)) {
      return;
    }

    const resolvedTarget =
      !isTargetManual && targetAnalysis.matched ? targetAnalysis.target : target;
    if (resolvedTarget !== target) {
      setTarget(resolvedTarget);
    }

    setValidationError(null);
    versionCarryOverRef.current = null;
    setActiveDraft({ idea: trimmed, target: resolvedTarget, mode });
    void generator.generate({
      idea: trimmed,
      target: resolvedTarget,
      mode,
      contextSummary: buildContextSummary(true),
    });
  }, [input, target, isTargetManual, targetAnalysis, mode, buildContextSummary, generator, ensureCanGenerate, openAccountModal, showToast]);

  const handleRegeneratePrompt = useCallback(
    (params: { id?: string; idea: string; target: TargetKey; mode: ModeKey }) => {
      if (generator.isBusy) return;
      if (!ensureCanGenerate(1)) return;
      const originKey = params.id ?? selectedPromptId ?? generator.result?.id ?? null;
      if (originKey) {
        const originHistory = promptsState.items.find((item) => item.id === originKey);
        versionCarryOverRef.current = {
          fromKey: originKey,
          fallbackPrompt: originHistory?.prompt ?? generator.result?.prompt,
          fallbackTokens: originHistory?.tokens.output ?? generator.result?.tokens.output,
        };
      }
      setActiveDraft({ idea: params.idea, target: params.target, mode: params.mode });
      void generator.regenerate({
        idea: params.idea,
        target: params.target,
        mode: params.mode,
        variationSeed: Math.floor(Math.random() * 100_000) + 1,
      });
    },
    [generator, promptsState.items, selectedPromptId, ensureCanGenerate]
  );

  const handleShortenPrompt = useCallback(
    (params: { prompt: string; target: TargetKey; mode: ModeKey; idea: string }) => {
      if (generator.isBusy) return;
      if (!ensureCanGenerate(1)) return;
      const originKey = selectedPromptId ?? generator.result?.id ?? null;
      if (originKey) {
        versionCarryOverRef.current = {
          fromKey: originKey,
          fallbackPrompt: params.prompt,
          fallbackTokens: generator.result?.tokens.output,
        };
      }
      setActiveDraft({ idea: params.idea, target: params.target, mode: 'concise' });
      void generator.shorten({
        prompt: params.prompt,
        target: params.target,
        mode: 'concise',
        targetReductionPercent: 30,
      });
    },
    [generator, selectedPromptId, ensureCanGenerate]
  );

  const handleToggleSavePrompt = useCallback(
    async (params: {
      id: string;
      idea: string;
      prompt: string;
      target: TargetKey;
      mode: ModeKey;
    }) => {
      if (!authUidRef.current) {
        showToast('Create a free account to save your prompts');
        openAccountModal('signup');
        return;
      }

      const existing = savedByPromptId.get(params.id);
      if (existing) {
        showToast('Removed from saved prompts');
        try {
          await savedState.removeSaved(existing.id);
        } catch {
          showToast('Could not update saved library');
        }
      } else {
        showToast('Prompt saved to library');
        try {
          await savedState.savePrompt({
            promptId: params.id,
            prompt: params.prompt,
            title: params.idea.slice(0, 72),
            target: params.target,
            mode: params.mode,
          });
        } catch {
          showToast('Could not update saved library');
        }
      }
    },
    [savedByPromptId, savedState, showToast, openAccountModal]
  );

  const handleDeletePrompt = useCallback(
    async (id: string) => {
      try {
        await promptsState.remove(id);
        if (selectedPromptId === id) {
          setSelectedPromptId(null);
          setActiveDraft(null);
          setPendingFollowUp(null);
        }
        if (generator.result?.id === id) {
          generator.setLoadedResult(null);
        }
        showToast('Prompt removed');
      } catch {
        showToast('Failed to delete prompt');
      }
    },
    [promptsState, selectedPromptId, generator, showToast]
  );

  const handleClearPrompts = useCallback(async () => {
    try {
      await promptsState.clearAll();
      setSelectedPromptId(null);
      setActiveDraft(null);
      setPendingFollowUp(null);
      generator.setLoadedResult(null);
      showToast('All prompts cleared');
    } catch {
      showToast('Failed to clear prompts');
    }
  }, [promptsState, generator, showToast]);

  const handleDeleteSaved = useCallback(
    async (id: string) => {
      try {
        await savedState.removeSaved(id);
        showToast('Removed from saved prompts');
      } catch {
        showToast('Failed to remove saved prompt');
      }
    },
    [savedState, showToast]
  );

  const handleUpdateHistoryMeta = useCallback(
    async (id: string, patch: UpdatePromptMetaRequest) => {
      try {
        await promptsState.updateMeta(id, patch);
        if (patch.pinned !== undefined) {
          showToast(patch.pinned ? 'Pinned chat to top' : 'Unpinned chat');
        } else if (patch.folder !== undefined) {
          showToast(
            patch.folder ? `Moved to "${patch.folder}"` : 'Removed from collection'
          );
        }
      } catch {
        showToast('Could not update prompt organization');
      }
    },
    [promptsState, showToast]
  );

  const handleUpdateSavedMeta = useCallback(
    async (id: string, patch: UpdatePromptMetaRequest) => {
      try {
        await savedState.updateMeta(id, patch);
        if (patch.pinned !== undefined) {
          showToast(patch.pinned ? 'Pinned saved prompt to top' : 'Unpinned saved prompt');
        } else if (patch.folder !== undefined) {
          showToast(
            patch.folder ? `Moved to "${patch.folder}"` : 'Removed from collection'
          );
        }
      } catch {
        showToast('Could not update saved prompt organization');
      }
    },
    [savedState, showToast]
  );

  const handleInputChange = (val: string) => {
    setInput(val);
    if (validationError) setValidationError(null);
  };

  const handleToggleAttachment = (ctx: ContextAttachment) => {
    setAttachments((prev) =>
      prev.some((a) => a.id === ctx.id)
        ? prev.filter((a) => a.id !== ctx.id)
        : [...prev, ctx]
    );
  };

  const handleAddCustomAttachment = (ctx: ContextAttachment) => {
    setAttachments((prev) => [...prev.filter((a) => a.id !== ctx.id), ctx]);
    if (!ctx.id.startsWith('visual-')) {
      showToast(`Attached ${ctx.name}`);
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleSelectSuggestion = (suggestion: QuickSuggestion) => {
    setInput(suggestion.idea);
    setIsTargetManual(false);
    setTarget(suggestion.target);
    setMode(suggestion.mode);
    setValidationError(null);
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  };

  const handleSelectTemplate = (tpl: TemplateDTO) => {
    if (!authUidRef.current) {
      showToast('Create a free account or sign in to access Templates');
      openAccountModal('signup');
      return;
    }
    setActiveNav('new-prompt');
    setInput(tpl.idea);
    setIsTargetManual(true);
    setTarget(tpl.target);
    setMode(tpl.mode);
    setValidationError(null);
    mainScrollRef.current?.scrollTo({
      top: 0,
      behavior: effectiveReducedMotion ? 'auto' : 'smooth',
    });
    window.setTimeout(() => textareaRef.current?.focus(), 140);
    showToast(`Loaded "${tpl.title}" template`);
  };

  const handleOpenPromptInMyPrompts = (item: HistoryItemDTO) => {
    setSelectedPromptId(item.id);
    setActiveDraft({
      idea: item.idea,
      target: item.target,
      mode: item.mode,
      canvasArchitecture: item.canvasArchitecture,
    });
    setActiveNav('my-prompts');
    mainScrollRef.current?.scrollTo({
      top: 0,
      behavior: effectiveReducedMotion ? 'auto' : 'smooth',
    });
  };

  const handleEditCanvasArchitecture = useCallback(
    (payload: {
      idea: string;
      target: TargetKey;
      mode: ModeKey;
      architecture: CanvasArchitectureDTO;
    }) => {
      if (!authUidRef.current) {
        showToast('Create a free account or sign in to use Playground');
        openAccountModal('signup');
        return;
      }
      setInput(payload.idea);
      setIsTargetManual(true);
      setTarget(payload.target);
      setMode(payload.mode);
      setValidationError(null);
      setCanvasEditDraft({
        key: `canvas_draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        idea: payload.idea,
        target: payload.target,
        mode: payload.mode,
        architecture: payload.architecture,
      });
      setPlaygroundViewMode('canvas');
      setActiveNav('playground');
      mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      showToast('Loaded blocks architecture in Visual Canvas — edit & generate a new prompt');
    },
    [openAccountModal, showToast]
  );

  const handleOpenSavedItem = (item: SavedItemDTO) => {
    if (item.promptId && promptsState.items.some((p) => p.id === item.promptId)) {
      setSelectedPromptId(item.promptId);
      setActiveNav('my-prompts');
    } else {
      if (generator.isBusy) {
        showToast('Finish background generation before opening unsynced saved drafts');
        return;
      }
      setSelectedPromptId(null);
      setActiveDraft({
        idea: item.title,
        target: item.target ?? target,
        mode: item.mode ?? mode,
      });
      generator.setLoadedResult({
        id: item.promptId ?? item.id,
        prompt: item.prompt,
        tokens: item.tokens ?? {
          input: 0,
          output: Math.ceil(item.prompt.length / 4),
          savedPercent: 30,
        },
        meta: {
          target: item.target ?? target,
          mode: item.mode ?? mode,
          model: 'saved',
          latencyMs: 0,
        },
      });
      setActiveNav('my-prompts');
    }
    mainScrollRef.current?.scrollTo({
      top: 0,
      behavior: effectiveReducedMotion ? 'auto' : 'smooth',
    });
  };

  const handleNavChange = (nav: NavSection) => {
    if (nav === 'templates' && !authUidRef.current) {
      showToast('Create a free account or sign in to access Templates');
      openAccountModal('signup');
      return;
    }
    if (nav !== 'new-prompt' && newPromptRunMode === 'watching' && generator.isBusy) {
      // Do NOT discard generation when switching away while thinking — continue in background!
      setNewPromptRunMode('background');
      setInput('');
      setAttachments([]);
      showToast('Continuing prompt generation in background…');
    }
    setActiveNav(nav);
    if (nav === 'my-prompts') {
      // Clicking "My Prompts" in the sidebar shows the list of all prompt chats
      setSelectedPromptId(null);
      if (!generator.isBusy) {
        setPendingFollowUp(null);
        if (generator.status === 'error') {
          generator.setLoadedResult(null);
          setActiveDraft(null);
        }
      }
    } else if (nav === 'new-prompt') {
      setValidationError(null);
      window.setTimeout(() => textareaRef.current?.focus(), 140);
    }
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleBackToAllChats = useCallback(() => {
    if (generator.isBusy) {
      // Continue streaming in the background instead of discarding
      setNewPromptRunMode('background');
      if (activeDraft && !backgroundDraft) {
        setBackgroundDraft(activeDraft);
      }
      showToast('Continuing generation in background…');
    } else if (generator.status === 'error') {
      generator.setLoadedResult(null);
      setActiveDraft(null);
    } else {
      setActiveDraft(null);
    }
    setSelectedPromptId(null);
    setPendingFollowUp(null);
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [generator, activeDraft, backgroundDraft, showToast]);

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  const isBackgroundGenerating = newPromptRunMode === 'background' && generator.isBusy;

  const isFocusedChat =
    activeNav === 'my-prompts' &&
    (selectedPromptId !== null ||
      (generator.isBusy && !isBackgroundGenerating) ||
      (generator.status === 'error' && activeDraft !== null && !isBackgroundGenerating) ||
      (generator.result !== null && activeDraft !== null && !isBackgroundGenerating));

  useSmoothFlowScroll(mainScrollRef, !isFocusedChat && !effectiveReducedMotion);

  const flowEase = [0.4, 0, 0.2, 1] as const;

  const pageTransition = effectiveReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 12, scale: 0.994 },
        animate: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: 0.28, ease: MOTION_EASE_OUT },
        },
        exit: {
          opacity: 0,
          y: -8,
          scale: 0.994,
          transition: { duration: 0.16, ease: MOTION_EASE_IN },
        },
      };

  const staggerMotion = (delayIndex: number) =>
    effectiveReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: {
            duration: 0.34,
            delay: delayIndex * 0.055,
            ease: MOTION_EASE_OUT,
          },
        };

  return (
    <MotionConfig reducedMotion={reducedMotionOverride ? 'always' : 'user'}>
      <div className="pf-theme-bg relative flex h-screen w-full overflow-hidden bg-[#f4f5f8] text-slate-900 dark:bg-[#0b0b0d] dark:text-white/90">
        <GradientBackground
          boosted={promptFocused || generator.isBusy}
          showTopBlueFlow={
            activeNav === 'new-prompt' ||
            (activeNav === 'my-prompts' && (!isFocusedChat || generator.isBusy)) ||
            activeNav === 'playground'
          }
          hideSecondaryBlobs={activeNav === 'new-prompt' || activeNav === 'my-prompts'}
          thinking={generator.isBusy || compareBusy || guidedBusy || canvasBusy || promptBoxBusy}
        />

        {/* Full-viewport dot matrix on New Prompt: left corners tuck behind the floating Sidebar (z-20) */}
        <AnimatePresence>
          {activeNav === 'new-prompt' && (
            <CornerDotMatrix
              key="new-prompt-corner-dots"
              boosted={promptFocused || generator.isBusy}
              sidebarCollapsed={sidebarCollapsed}
              chatboxRef={newPromptBoxRef}
            />
          )}
        </AnimatePresence>

        <Sidebar
          activeNav={activeNav}
          onSelectNav={handleNavChange}
          collapsed={sidebarCollapsed}
          hidden={isFocusedChat}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          savedCount={savedState.items.length}
          historyCount={promptsState.items.length}
          unreadNotifications={unreadNotifications}
          onOpenNotifications={() => setActiveModal('notifications')}
          onOpenSettings={() => setActiveModal('settings')}
          onOpenSearch={() => setActiveModal('search')}
          onOpenShortcuts={() => setActiveModal('shortcuts')}
          onOpenAccount={() => openAccountModal('signin')}
          onOpenGetStarted={() => openAccountModal('signup')}
          user={authUser}
          guestPromptsUsed={guestPromptsUsed}
          hideLogoMark={!introDone}
          thinking={generator.isBusy || compareBusy || guidedBusy || canvasBusy || promptBoxBusy}
          shortcuts={shortcuts}
        />

        <div
          ref={mainScrollRef}
          className={`relative z-10 flex h-screen min-w-0 flex-1 flex-col overflow-x-hidden [transform:translateZ(0)] ${
            isFocusedChat
              ? 'overflow-hidden'
              : 'overflow-y-auto overscroll-none'
          }`}
        >
          {/* Compact Floating Glassmorphic Mobile Navbar (< 768px) — hides in full-size focused chat */}
          <AnimatePresence initial={false}>
            {!isFocusedChat && (
              <motion.header
                key="mobile-header"
                initial={effectiveReducedMotion ? false : { opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={effectiveReducedMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
                transition={{ duration: effectiveReducedMotion ? 0 : 0.24, ease: flowEase }}
                className="pointer-events-none sticky top-0 z-30 flex h-[52px] shrink-0 items-center justify-between bg-transparent px-3 pt-2.5 md:hidden"
              >
                <button
                  type="button"
                  data-theme-section="buttons"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open navigation menu"
                  className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-[14px] border border-white/80 bg-white/65 text-slate-800 shadow-[0_6px_18px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-150 hover:bg-white/80 hover:text-slate-950 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/[0.14] dark:bg-[#16171f]/60 dark:text-white/85 dark:shadow-[0_8px_22px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.14)] dark:hover:bg-[#1e202b]/75 dark:hover:text-white"
                >
                  <Menu className="h-[18px] w-[18px]" />
                </button>

                <button
                  type="button"
                  data-theme-section="buttons"
                  onClick={() => handleNavChange('new-prompt')}
                  aria-label="Go to New prompt"
                  className="pointer-events-auto group flex h-9 items-center gap-1.5 rounded-[14px] border border-white/80 bg-white/65 px-2.5 text-slate-900 shadow-[0_6px_18px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-150 hover:bg-white/80 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/[0.14] dark:bg-[#16171f]/60 dark:text-white/95 dark:shadow-[0_8px_22px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.14)] dark:hover:bg-[#1e202b]/75"
                >
                  <span
                    data-pf-logo-target="true"
                    className={`inline-flex shrink-0 items-center justify-center ${
                      !introDone ? 'opacity-0' : 'opacity-100'
                    }`}
                  >
                    <BrandLogo
                      width={24}
                      interactive
                      glow="subtle"
                      thinking={generator.isBusy || compareBusy || guidedBusy || canvasBusy || promptBoxBusy}
                    />
                  </span>
                  <span className="font-display text-[15.5px] font-semibold leading-[1.2] tracking-[-0.015em]">
                    PromptForge
                  </span>
                </button>

                <button
                  type="button"
                  data-theme-section="buttons"
                  onClick={() => setActiveModal('search')}
                  aria-label="Quick search"
                  className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-[14px] border border-white/80 bg-white/65 text-slate-800 shadow-[0_6px_18px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-150 hover:bg-white/80 hover:text-slate-950 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/[0.14] dark:bg-[#16171f]/60 dark:text-white/85 dark:shadow-[0_8px_22px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.14)] dark:hover:bg-[#1e202b]/75 dark:hover:text-white"
                >
                  <Search className="h-[17px] w-[17px]" />
                </button>
              </motion.header>
            )}
          </AnimatePresence>

          <main
            className={
              isFocusedChat
                ? 'relative z-10 flex h-screen w-full min-w-0 flex-1 flex-col overflow-hidden px-0'
                : `relative z-10 mx-auto flex w-full min-w-0 flex-1 flex-col ${
                    activeNav === 'playground' && playgroundViewMode === 'canvas'
                      ? 'max-w-none px-2.5 sm:px-4 lg:px-5'
                      : 'max-w-[1100px] px-3.5 sm:px-6 lg:px-7'
                  }`
            }
          >
            <AnimatePresence mode="wait" initial={false}>
              {/* NEW PROMPT TAB: strictly centered hero + compact prompt box + suggestions */}
              {activeNav === 'new-prompt' && (
                <motion.div
                  key="nav-new-prompt"
                  {...pageTransition}
                  className="flex min-h-[calc(100vh-3.25rem)] flex-1 flex-col items-center justify-center py-8 md:min-h-screen"
                >
                  <motion.div {...staggerMotion(0)} className="mb-5">
                    <TopBadge onClick={() => textareaRef.current?.focus()} />
                  </motion.div>

                  <motion.div {...staggerMotion(1)} className="w-full">
                    <RotatingTagline reducedMotion={effectiveReducedMotion} />
                  </motion.div>

                  <motion.div
                    {...staggerMotion(2)}
                    className="flex w-full flex-col items-center"
                  >
                    <div ref={newPromptBoxRef} className="w-full max-w-[760px]">
                      <PromptBox
                        value={input}
                        onChange={handleInputChange}
                        target={target}
                        onTargetChange={handleManualTargetChange}
                        isTargetAuto={isTargetAuto}
                        autoDetectedTarget={autoDetectedTarget}
                        onResetAutoTarget={handleResetAutoTarget}
                        onSuggestedTarget={(suggested) => {
                          if (!isTargetManual) setTarget(suggested);
                        }}
                        mode={mode}
                        onModeChange={setMode}
                        attachments={attachments}
                        onToggleAttachment={handleToggleAttachment}
                        onAddCustomAttachment={handleAddCustomAttachment}
                        onRemoveAttachment={handleRemoveAttachment}
                        inputTokens={inputTokens}
                        estimatedOutputTokens={estimatedOutputTokens}
                        isBusy={newPromptRunMode === 'watching' && generator.isBusy}
                        error={validationError}
                        onFocusChange={setPromptFocused}
                        onActivityChange={setPromptBoxBusy}
                        onNotify={showToast}
                        onSubmit={handleSubmitNewPrompt}
                        onCancel={handleCancelGeneration}
                        textareaRef={textareaRef}
                        shortcuts={shortcuts}
                      />
                    </div>

                    <PromptSuggestions
                      onSelect={handleSelectSuggestion}
                      disabled={newPromptRunMode === 'watching' && generator.isBusy}
                    />
                  </motion.div>
                </motion.div>
              )}

              {/* MY PROMPTS TAB: all prompt chats (logo + heading) OR full-size focused single chat */}
              {activeNav === 'my-prompts' && (
                <motion.div
                  key="nav-my-prompts"
                  {...pageTransition}
                  className={isFocusedChat ? 'flex h-full min-h-0 flex-1 flex-col' : 'flex flex-1 flex-col'}
                >
                  <MyPromptsView
                    items={promptsState.items}
                    selectedPromptId={selectedPromptId}
                    isFocusedChat={isFocusedChat}
                    isBackgroundGenerating={isBackgroundGenerating}
                    backgroundDraft={backgroundDraft}
                    onOpenBackgroundChat={() => {
                      if (backgroundDraft) {
                        setActiveDraft(backgroundDraft);
                      }
                      setSelectedPromptId(null);
                      setNewPromptRunMode('idle');
                      mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
                    }}
                    onOpenChat={(id) => {
                      if (generator.status === 'error') {
                        generator.setLoadedResult(null);
                        setPendingFollowUp(null);
                      }
                      const match = promptsState.items.find((p) => p.id === id);
                      if (match) {
                        setActiveDraft({
                          idea: match.idea,
                          target: match.target,
                          mode: match.mode,
                          canvasArchitecture: match.canvasArchitecture,
                        });
                      }
                      setSelectedPromptId(id);
                      mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
                    }}
                    onBackToAllChats={handleBackToAllChats}
                    activeDraft={activeDraft}
                    pendingFollowUp={pendingFollowUp}
                    generationStatus={generator.status}
                    generationKind={generator.activeKind}
                    streamedText={generator.streamedText}
                    generatedResult={generator.result}
                    generationError={generator.error}
                    savedPromptIds={savedPromptIds}
                    loading={promptsState.loading}
                    loadingMore={promptsState.loadingMore}
                    hasMore={Boolean(promptsState.nextCursor)}
                    error={promptsState.error}
                    onRetryList={() => void promptsState.refresh()}
                    onLoadMore={() => void promptsState.loadMore()}
                    onCopy={copyToClipboard}
                    onNotify={showToast}
                    onCopyMessage={copyMessageToClipboard}
                    onShare={(text) => void sharePrompt(text)}
                    onFeedback={handlePromptFeedback}
                    onUpdateItemMeta={(id, patch) => void handleUpdateHistoryMeta(id, patch)}
                    onSendFollowUp={handleSendFollowUp}
                    onRegeneratePrompt={handleRegeneratePrompt}
                    onShortenPrompt={handleShortenPrompt}
                    onToggleSavePrompt={(p) => void handleToggleSavePrompt(p)}
                    onCancelGeneration={handleCancelGeneration}
                    onRetryGeneration={() => void generator.retry()}
                    onDeleteItem={(id) => void handleDeletePrompt(id)}
                    onClearAll={() => void handleClearPrompts()}
                    onCreateNew={() => handleNavChange('new-prompt')}
                    onEditCanvasArchitecture={handleEditCanvasArchitecture}
                    shortcuts={shortcuts}
                  />
                </motion.div>
              )}

              {activeNav === 'playground' && (
                <motion.div
                  key="nav-playground"
                  {...pageTransition}
                  className={`flex min-w-0 w-full flex-col items-center ${
                    playgroundViewMode === 'canvas'
                      ? 'gap-2.5 pt-2 pb-6 sm:gap-3 sm:pt-3.5 md:pt-4 md:pb-8'
                      : 'gap-5 pt-4 pb-12 sm:gap-6 sm:pt-6 sm:pb-16'
                  }`}
                >
                  <motion.div
                    {...staggerMotion(0)}
                    className={`flex w-full min-w-0 flex-col pb-0.5 transition-[max-width] duration-300 ${
                      playgroundViewMode === 'canvas'
                        ? 'max-w-none gap-2 sm:gap-2.5'
                        : 'max-w-[1000px] gap-3.5 sm:gap-4'
                    }`}
                  >
                    {/* Top row: subtle Playground section kicker + mode switcher */}
                    <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                      <span className="text-[12px] font-medium tracking-[0.06em] text-slate-500 sm:text-[12.5px] dark:text-white/45">
                        Prompt Playground
                      </span>

                      <div
                        aria-hidden={!authUser || undefined}
                        inert={!authUser ? true : undefined}
                        className={
                          !authUser
                            ? 'pointer-events-none select-none opacity-45'
                            : undefined
                        }
                      >
                        <ElasticGradientSwitch
                          ariaLabel="Playground mode"
                          value={playgroundViewMode}
                          onChange={(nextMode) => {
                            if (!authUidRef.current) {
                              showToast('Create a free account or sign in to use Playground');
                              openAccountModal('signup');
                              return;
                            }
                            setPlaygroundViewMode(nextMode);
                          }}
                          className="gap-0.5"
                          buttonClassName="h-8 px-2.5 text-[11.5px] sm:h-9 sm:px-3.5 sm:text-[12.5px]"
                          options={
                            [
                              { value: 'single', label: 'Single' },
                              { value: 'guided', label: 'Guided Q&A' },
                              { value: 'canvas', label: 'Visual Canvas' },
                              { value: 'compare', label: 'A/B Split Compare' },
                            ] as const
                          }
                        />
                      </div>
                    </div>

                    {/* Responsive Luxury Editorial Heading & Specialty Description per Section */}
                    <div
                      className={
                        playgroundViewMode === 'canvas'
                          ? 'min-h-[34px] sm:min-h-[62px]'
                          : 'min-h-[84px] sm:min-h-[112px]'
                      }
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={playgroundViewMode}
                          initial={effectiveReducedMotion ? false : { opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={effectiveReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                          transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
                          className="max-w-[820px]"
                        >
                          <h1
                            className={`font-display font-medium leading-[1.06] tracking-[-0.025em] text-balance text-slate-900 dark:text-white/95 ${
                              playgroundViewMode === 'canvas'
                                ? 'text-[23px] sm:text-[34px] lg:text-[42px] xl:text-[48px]'
                                : 'text-[34px] sm:text-[48px] lg:text-[56px] xl:text-[60px]'
                            }`}
                          >
                            {playgroundViewMode === 'guided'
                              ? 'Guided Discovery Studio'
                              : playgroundViewMode === 'canvas'
                                ? 'Visual Architecture Canvas'
                                : playgroundViewMode === 'compare'
                                  ? 'A/B Variant Arena'
                                  : 'Precision Prompt Studio'}
                          </h1>
                          <p
                            className={`text-slate-600 dark:text-white/58 ${
                              playgroundViewMode === 'canvas'
                                ? 'hidden sm:mt-1.5 sm:block sm:text-[13.5px] sm:leading-[1.5]'
                                : 'mt-2.5 text-[14px] leading-[1.6] sm:mt-3 sm:text-[15.5px]'
                            }`}
                          >
                            {playgroundViewMode === 'guided'
                              ? 'Built for turning raw ideas into exact specifications—enter what you want to create, click Generate, and let PromptForge uncover your goals, aesthetic direction, features, and layout step by step before crafting your prompt.'
                              : playgroundViewMode === 'canvas'
                                ? 'Designed for visual architects—describe an idea or upload a website image, drag modular blocks onto the canvas, connect flows, and compile a lean build prompt.'
                                : playgroundViewMode === 'compare'
                                  ? 'Engineered for side-by-side prompt benchmarking—stream two contrasting strategies simultaneously with live token differentials so you can compare lean speed against full-spec depth and promote the strongest build.'
                                  : 'Crafted for granular control over every engineering clause—dial in explicit tech stacks, strict TypeScript contracts, responsive layouts, and full UI edge states before streaming a lean, production-ready prompt.'}
                          </p>
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </motion.div>

                  <div className="relative flex w-full min-w-0 flex-col items-center">
                    {!authUser && (
                      <div className="absolute inset-x-0 top-0 z-20 flex min-h-[340px] items-start justify-center px-4 pt-10 sm:pt-14">
                        <motion.div
                          initial={effectiveReducedMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ duration: 0.28, ease: MOTION_EASE_OUT }}
                          className="w-full max-w-[440px] rounded-[26px] border border-slate-900/10 bg-white/88 p-6 text-center shadow-[0_24px_60px_rgba(15,23,42,0.14)] backdrop-blur-xl sm:p-7 dark:border-white/12 dark:bg-[#111114]/84 dark:shadow-[0_26px_70px_rgba(0,0,0,0.62)]"
                        >
                          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7c5cff]/25 bg-[#7c5cff]/10 text-[#7c5cff] dark:border-[#7c5cff]/35 dark:bg-[#7c5cff]/15 dark:text-[#a78bfa]">
                            <Lock className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <h2 className="font-display text-[21px] font-medium tracking-[-0.02em] text-slate-900 dark:text-white/95">
                            Sign in to use Playground
                          </h2>
                          <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600 dark:text-white/55">
                            You can explore Playground here, but using options and generating prompts requires a free account.
                          </p>
                          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => openAccountModal('signup')}
                              className="pf-jelly-btn pf-promptforge-cta inline-flex h-10 items-center justify-center rounded-full border border-white/25 px-5 text-[13.5px] font-semibold text-white shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70"
                            >
                              Create account
                            </button>
                            <button
                              type="button"
                              onClick={() => openAccountModal('signin')}
                              className="pf-jelly-btn pf-frost-black-btn inline-flex h-10 items-center justify-center rounded-full border border-slate-900/12 bg-slate-900/[0.05] px-5 text-[13.5px] font-medium text-slate-800 hover:bg-slate-900/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/14 dark:bg-white/[0.06] dark:text-white/90 dark:hover:bg-white/[0.11]"
                            >
                              Sign in
                            </button>
                          </div>
                        </motion.div>
                      </div>
                    )}
                    <div
                      aria-hidden={!authUser || undefined}
                      inert={!authUser ? true : undefined}
                      className={`flex w-full min-w-0 flex-col items-center ${
                        !authUser
                          ? 'min-h-[380px] pointer-events-none select-none opacity-45 blur-[2px]'
                          : ''
                      }`}
                    >
                  <AnimatePresence mode="wait" initial={false}>
                    {playgroundViewMode === 'canvas' ? (
                      <motion.div
                        key="playground-canvas-mode"
                        initial={effectiveReducedMotion ? false : { opacity: 0 }}
                        animate={{
                          opacity: 1,
                          transition: { duration: 0.24, ease: MOTION_EASE_OUT },
                        }}
                        exit={{
                          opacity: 0,
                          transition: { duration: 0.16, ease: MOTION_EASE_IN },
                        }}
                        className="flex min-w-0 w-full justify-center"
                      >
                        <PlaygroundCanvas
                          idea={input}
                          onIdeaChange={handleInputChange}
                          defaultTarget={target}
                          defaultMode={mode}
                          attachments={attachments}
                          savedPromptIds={savedPromptIds}
                          loadedDraft={canvasEditDraft}
                          onCopy={copyToClipboard}
                          onNotify={showToast}
                          onShare={(text) => void sharePrompt(text)}
                          onFeedback={handlePromptFeedback}
                          onToggleSavePrompt={(p) => void handleToggleSavePrompt(p)}
                          onRefreshHistory={() => void promptsState.refresh()}
                          onCanGenerate={guardPlaygroundAction}
                          onConsumeGuestPrompt={consumeGuestPrompt}
                          onPromptGenerated={recordGuestPromptResult}
                          onBusyChange={setCanvasBusy}
                          onOpenInMyPrompts={(canvasResult, canvasIdea) => {
                            void promptsState.refresh();
                            setSelectedPromptId(canvasResult.id);
                            setActiveDraft({
                              idea: canvasIdea || 'Visual canvas prompt',
                              target: canvasResult.meta.target,
                              mode: canvasResult.meta.mode,
                              canvasArchitecture: canvasResult.canvasArchitecture,
                            });
                            setActiveNav('my-prompts');
                            mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
                          }}
                        />
                      </motion.div>
                    ) : playgroundViewMode === 'guided' ? (
                      <motion.div
                        key="playground-guided-mode"
                        initial={
                          effectiveReducedMotion
                            ? false
                            : { opacity: 0, y: 12, scale: 0.994 }
                        }
                        animate={{
                          opacity: 1,
                          y: 0,
                          scale: 1,
                          transition: { duration: 0.28, ease: MOTION_EASE_OUT },
                        }}
                        exit={
                          effectiveReducedMotion
                            ? { opacity: 0 }
                            : {
                                opacity: 0,
                                y: -8,
                                scale: 0.994,
                                transition: { duration: 0.16, ease: MOTION_EASE_IN },
                              }
                        }
                        className="flex w-full justify-center"
                      >
                        <PlaygroundGuided
                          idea={input}
                          onIdeaChange={handleInputChange}
                          defaultTarget={target}
                          defaultMode={mode}
                          attachments={attachments}
                          savedPromptIds={savedPromptIds}
                          onCopy={copyToClipboard}
                          onNotify={showToast}
                          onShare={(text) => void sharePrompt(text)}
                          onFeedback={handlePromptFeedback}
                          onToggleSavePrompt={(p) => void handleToggleSavePrompt(p)}
                          onRefreshHistory={() => void promptsState.refresh()}
                          onCanGenerate={guardPlaygroundAction}
                          onConsumeGuestPrompt={consumeGuestPrompt}
                          onPromptGenerated={recordGuestPromptResult}
                          onBusyChange={setGuidedBusy}
                          onOpenInMyPrompts={(guidedResult, guidedIdea) => {
                            setSelectedPromptId(guidedResult.id);
                            setActiveDraft({
                              idea: guidedIdea || 'Guided prompt',
                              target: guidedResult.meta.target,
                              mode: guidedResult.meta.mode,
                            });
                            setActiveNav('my-prompts');
                            mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
                          }}
                        />
                      </motion.div>
                    ) : playgroundViewMode === 'compare' ? (
                      <motion.div
                        key="playground-compare-mode"
                        initial={
                          effectiveReducedMotion
                            ? false
                            : { opacity: 0, x: 18, y: 4, scale: 0.994 }
                        }
                        animate={{
                          opacity: 1,
                          x: 0,
                          y: 0,
                          scale: 1,
                          transition: { duration: 0.28, ease: MOTION_EASE_OUT },
                        }}
                        exit={
                          effectiveReducedMotion
                            ? { opacity: 0 }
                            : {
                                opacity: 0,
                                x: 14,
                                scale: 0.994,
                                transition: { duration: 0.16, ease: MOTION_EASE_IN },
                              }
                        }
                        className="flex w-full justify-center"
                      >
                        <PlaygroundCompare
                          idea={input}
                          onIdeaChange={handleInputChange}
                          defaultTarget={target}
                          attachments={attachments}
                          savedPromptIds={savedPromptIds}
                          onCopy={copyToClipboard}
                          onNotify={showToast}
                          onToggleSavePrompt={(p) => void handleToggleSavePrompt(p)}
                          onRefreshHistory={() => void promptsState.refresh()}
                          onCanGenerate={guardPlaygroundAction}
                          onConsumeGuestPrompt={consumeGuestPrompt}
                          onPromptGenerated={recordGuestPromptResult}
                          onBusyChange={setCompareBusy}
                          onPromoteWinner={(winnerResult, winnerIdea) => {
                            setSelectedPromptId(winnerResult.id);
                            setActiveDraft({
                              idea: winnerIdea || 'Compared prompt',
                              target: winnerResult.meta.target,
                              mode: winnerResult.meta.mode,
                            });
                            setActiveNav('my-prompts');
                            mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
                          }}
                        />
                      </motion.div>
                    ) : (
                      <motion.div
                        key="playground-single-mode"
                        initial={
                          effectiveReducedMotion
                            ? false
                            : { opacity: 0, x: -18, y: 4, scale: 0.994 }
                        }
                        animate={{
                          opacity: 1,
                          x: 0,
                          y: 0,
                          scale: 1,
                          transition: { duration: 0.28, ease: MOTION_EASE_OUT },
                        }}
                        exit={
                          effectiveReducedMotion
                            ? { opacity: 0 }
                            : {
                                opacity: 0,
                                x: -14,
                                scale: 0.994,
                                transition: { duration: 0.16, ease: MOTION_EASE_IN },
                              }
                        }
                        className="flex w-full flex-col items-center gap-6"
                      >
                        <motion.div
                          {...staggerMotion(1)}
                          className="flex w-full justify-center"
                        >
                          <PlaygroundControlsBar
                            toggles={playgroundToggles}
                            onChange={setPlaygroundToggles}
                            target={target}
                            mode={mode}
                          />
                        </motion.div>

                        <motion.div
                          {...staggerMotion(2)}
                          className="flex w-full justify-center"
                        >
                          <PromptBox
                            value={input}
                            onChange={handleInputChange}
                            target={target}
                            onTargetChange={handleManualTargetChange}
                            isTargetAuto={isTargetAuto}
                            autoDetectedTarget={autoDetectedTarget}
                            onResetAutoTarget={handleResetAutoTarget}
                            onSuggestedTarget={(suggested) => {
                              if (!isTargetManual) setTarget(suggested);
                            }}
                            mode={mode}
                            onModeChange={setMode}
                            attachments={attachments}
                            onToggleAttachment={handleToggleAttachment}
                            onAddCustomAttachment={handleAddCustomAttachment}
                            onRemoveAttachment={handleRemoveAttachment}
                            inputTokens={inputTokens}
                            estimatedOutputTokens={estimatedOutputTokens}
                            isBusy={generator.isBusy}
                            error={validationError}
                            onFocusChange={setPromptFocused}
                            onActivityChange={setPromptBoxBusy}
                            onNotify={showToast}
                            onSubmit={handleSubmitPlayground}
                            onCancel={generator.cancel}
                            textareaRef={textareaRef}
                            shortcuts={shortcuts}
                            glowDismissed={
                              !generator.isBusy && generator.status === 'success' && !promptFocused
                            }
                          />
                        </motion.div>

                        <AnimatePresence mode="wait">
                          {generator.status !== 'idle' && (
                            <motion.div
                              key="playground-single-output"
                              initial={
                                effectiveReducedMotion ? false : { opacity: 0, y: 14, scale: 0.99 }
                              }
                              animate={{
                                opacity: 1,
                                y: 0,
                                scale: 1,
                                transition: { duration: 0.3, ease: MOTION_EASE_OUT },
                              }}
                              exit={
                                effectiveReducedMotion
                                  ? { opacity: 0 }
                                  : {
                                      opacity: 0,
                                      y: -8,
                                      transition: { duration: 0.16, ease: MOTION_EASE_IN },
                                    }
                              }
                              className="flex w-full justify-center"
                            >
                              <OutputCard
                                status={generator.status}
                                streamedText={generator.streamedText}
                                result={generator.result}
                                error={generator.error}
                                isSaved={Boolean(currentResultSavedEntry)}
                                versionThreadKey="playground-single-session"
                                lastGenerationKind={generator.activeKind}
                                exportTitle={formatPromptHeading(
                                  input.trim() || activeDraft?.idea || 'Playground Prompt'
                                )}
                                exportIdea={input.trim() || activeDraft?.idea || undefined}
                                onCopy={copyToClipboard}
                                onNotify={showToast}
                                onShare={(text) => void sharePrompt(text)}
                                onFeedback={handlePromptFeedback}
                                onRegenerate={() => {
                                  const idea = input.trim() || activeDraft?.idea || '';
                                  if (idea) handleRegeneratePrompt({ idea, target, mode });
                                }}
                                onShorten={(currentPrompt) => {
                                  if (!generator.result) return;
                                  handleShortenPrompt({
                                    prompt: currentPrompt ?? generator.result.prompt,
                                    target: generator.result.meta.target,
                                    mode: 'concise',
                                    idea: input.trim() || activeDraft?.idea || '',
                                  });
                                }}
                                onToggleSave={(currentPrompt) => {
                                  if (!generator.result) return;
                                  void handleToggleSavePrompt({
                                    id: generator.result.id,
                                    idea: input.trim() || activeDraft?.idea || 'Optimized prompt',
                                    prompt: currentPrompt ?? generator.result.prompt,
                                    target: generator.result.meta.target,
                                    mode: generator.result.meta.mode,
                                  });
                                }}
                                onCancel={generator.cancel}
                                onRetry={() => void generator.retry()}
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    )}
                  </AnimatePresence>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeNav === 'saved' && (
                <motion.div key="nav-saved" {...pageTransition} className="flex-1">
                  <SavedView
                    items={savedState.items}
                    loading={savedState.loading}
                    error={savedState.error}
                    onRetry={() => void savedState.refresh()}
                    onOpenSaved={handleOpenSavedItem}
                    onDeleteSaved={(id) => void handleDeleteSaved(id)}
                    onUpdateSavedMeta={(id, patch) => void handleUpdateSavedMeta(id, patch)}
                    onCopy={copyToClipboard}
                    onNotify={showToast}
                    onCreateNew={() => handleNavChange('new-prompt')}
                  />
                </motion.div>
              )}

              {activeNav === 'templates' && (
                <motion.div key="nav-templates" {...pageTransition} className="flex flex-1">
                  {authUser ? (
                    <TemplatesGalleryView
                      templates={templatesState.templates}
                      loading={templatesState.loading}
                      error={templatesState.error}
                      onRetry={() => void templatesState.refresh()}
                      onSelectTemplate={handleSelectTemplate}
                    />
                  ) : (
                    <div className="flex flex-1 items-center justify-center px-4 py-16">
                      <div className="w-full max-w-[440px] rounded-[26px] border border-slate-900/10 bg-white/88 p-7 text-center shadow-[0_24px_60px_rgba(15,23,42,0.12)] backdrop-blur-xl dark:border-white/12 dark:bg-[#111114]/84 dark:shadow-[0_26px_70px_rgba(0,0,0,0.6)]">
                        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7c5cff]/25 bg-[#7c5cff]/10 text-[#7c5cff] dark:border-[#7c5cff]/35 dark:bg-[#7c5cff]/15 dark:text-[#a78bfa]">
                          <Lock className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <h2 className="font-display text-[22px] font-medium tracking-[-0.02em] text-slate-900 dark:text-white/95">
                          Templates are locked
                        </h2>
                        <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600 dark:text-white/55">
                          Create a free account or sign in to browse and launch curated PromptForge templates.
                        </p>
                        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openAccountModal('signup')}
                            className="pf-jelly-btn pf-promptforge-cta inline-flex h-10 items-center justify-center rounded-full border border-white/25 px-5 text-[13.5px] font-semibold text-white shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70"
                          >
                            Create account
                          </button>
                          <button
                            type="button"
                            onClick={() => openAccountModal('signin')}
                            className="pf-jelly-btn pf-frost-black-btn inline-flex h-10 items-center justify-center rounded-full border border-slate-900/12 bg-slate-900/[0.05] px-5 text-[13.5px] font-medium text-slate-800 hover:bg-slate-900/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/14 dark:bg-white/[0.06] dark:text-white/90 dark:hover:bg-white/[0.11]"
                          >
                            Sign in
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}

              {activeNav === 'usage' && (
                <motion.div key="nav-usage" {...pageTransition} className="flex-1">
                  <UsageView
                    history={promptsState.items}
                    savedCount={savedState.items.length}
                    savedItems={savedState.items}
                    onLoadItem={handleOpenPromptInMyPrompts}
                  />
                </motion.div>
              )}

              {activeNav === 'docs' && (
                <motion.div key="nav-docs" {...pageTransition} className="flex-1">
                  <DocsView onCopy={copyToClipboard} />
                </motion.div>
              )}
            </AnimatePresence>
          </main>

          {/* Interactive 3D Plush Companion — exclusively in New Prompt when enabled in Settings */}
          {activeNav === 'new-prompt' && introDone && showWelcomeDoll && (
            <WelcomeDoll
              stageRef={mainScrollRef}
              promptBoxRef={newPromptBoxRef}
              promptFocused={promptFocused}
              inputLength={input.trim().length}
              isBusy={newPromptRunMode === 'watching' && generator.isBusy}
              reducedMotion={effectiveReducedMotion}
              onFocusPrompt={() => textareaRef.current?.focus()}
            />
          )}
        </div>

        {/* Full-screen opening brand animation sequence -> flies seamlessly to top-left logo */}
        {!introDone && (
          <BrandIntroOverlay
            reducedMotion={effectiveReducedMotion}
            onComplete={handleIntroComplete}
          />
        )}

        <WorkspaceModals
          activeModal={activeModal}
          initialAuthTab={accountInitialTab}
          onClose={() => setActiveModal(null)}
          user={authUser}
          onUserUpdated={(updated) => setAuthUser(updated)}
          onNotify={showToast}
          onNavigateUsage={() => handleNavChange('usage')}
          notifications={notifications}
          onMarkAllRead={handleMarkAllRead}
          defaultTarget={defaultTarget}
          onDefaultTargetChange={(t) => {
            setDefaultTarget(t);
            if (!input.trim()) {
              setTarget(t);
              setIsTargetManual(false);
            }
            persistUserPreferences({ defaultTarget: t });
            showToast(`Default target set to ${TARGET_LABELS[t]}`);
          }}
          defaultMode={mode}
          onDefaultModeChange={(m) => {
            setMode(m);
            persistUserPreferences({ defaultMode: m });
            showToast(`Default mode set to ${MODE_LABELS[m]}`);
          }}
          isDarkMode={isDarkMode}
          onToggleDarkMode={handleToggleDarkMode}
          reducedMotionOverride={reducedMotionOverride}
          onToggleReducedMotion={() =>
            setReducedMotionOverride((prev) => {
              const next = !prev;
              persistUserPreferences({ reducedMotionOverride: next });
              return next;
            })
          }
          showWelcomeDoll={showWelcomeDoll}
          onToggleWelcomeDoll={() => {
            setShowWelcomeDoll((prev) => {
              const next = !prev;
              persistUserPreferences({ showWelcomeDoll: next });
              showToast(next ? 'Companion doll enabled' : 'Companion doll hidden');
              return next;
            });
          }}
          templates={templatesState.templates}
          history={promptsState.items}
          onSelectTemplate={handleSelectTemplate}
          onSelectHistory={handleOpenPromptInMyPrompts}
          shortcuts={shortcuts}
          onUpdateShortcut={handleUpdateShortcut}
          onResetShortcuts={handleResetShortcuts}
        />

        <Toast message={toastMessage} />
      </div>
    </MotionConfig>
  );
}
