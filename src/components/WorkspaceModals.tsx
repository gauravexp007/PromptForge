import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Keyboard,
  LayoutTemplate,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Moon,
  Pencil,
  RotateCcw,
  Search,
  Settings,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  mapFirebaseAuthError,
  type PromptForgeUser,
  sendAccountPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutAccount,
  signUpWithEmail,
  updateAccountDisplayName,
} from '../lib/firebase';
import { saveUserPreferencesToFirestore } from '../lib/firestoreDb';
import { MODE_OPTIONS, TARGET_LABELS, TARGET_OPTIONS } from '../data/uiConfig';
import type {
  HistoryItemDTO,
  ModeKey,
  NotificationItem,
  TargetKey,
  TemplateDTO,
} from '../types/prompt';
import { formatPromptHeading, getPromptLogo } from '../utils/promptHeading';
import {
  areShortcutsEqual,
  DEFAULT_SHORTCUTS,
  eventToShortcutBinding,
  formatShortcutKeys,
  hasCustomShortcuts,
  matchesShortcut,
  SHORTCUT_DEFINITIONS,
  type ShortcutActionId,
  type ShortcutBinding,
  type ShortcutMap,
} from '../utils/shortcuts';
import { useSmoothFlowScroll } from '../hooks/useSmoothFlowScroll';
import { BrandLogo } from './BrandLogo';
import { LiquidGlassFilterDefs, LiquidGlassPanel } from './LiquidGlassSurface';
import {
  ElasticGradientSwitch,
  MOTION_EASE_IN,
  MOTION_EASE_OUT,
  SPRING_GENTLE,
} from './MotionPrimitives';
import { SparkleToggleSwitch, type SwitchToggleOrigin } from './SparkleToggleSwitch';

const LIQUID_EASE_IN_OUT = [0.42, 0, 0.14, 1] as const;
const LIQUID_EASE_EXIT = [0.4, 0, 0.2, 1] as const;
const DROPDOWN_EASE = [0.22, 1, 0.36, 1] as const;

interface SettingsDropdownOption<T extends string> {
  value: T;
  label: string;
  hint: string;
}

interface SettingsDropdownProps<T extends string> {
  label: string;
  value: T;
  options: SettingsDropdownOption<T>[];
  isOpen: boolean;
  onToggleOpen: () => void;
  onSelect: (value: T) => void;
  reducedMotion: boolean;
}

function SettingsDropdown<T extends string>({
  label,
  value,
  options,
  isOpen,
  onToggleOpen,
  onSelect,
  reducedMotion,
}: SettingsDropdownProps<T>) {
  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];

  return (
    <div
      className={`pf-liquid-glass-row overflow-hidden rounded-2xl transition-colors duration-300 ${
        isOpen
          ? 'ring-1 ring-[#54a8fc]/40 dark:ring-[#54a8fc]/35'
          : ''
      }`}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        onClick={onToggleOpen}
        className="group flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-200 hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#54a8fc]/60 dark:hover:bg-white/[0.04]"
      >
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-medium text-slate-900 dark:text-white/95">
            {label}
          </div>
          <div className="mt-0.5 truncate text-[12px] text-slate-600 transition-colors duration-200 dark:text-white/60">
            {selectedOption?.hint}
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/65 bg-white/55 px-3 py-1.5 text-[12.5px] font-medium text-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] transition-all duration-200 group-hover:border-[#54a8fc]/55 group-hover:bg-white/75 dark:border-white/15 dark:bg-white/[0.08] dark:text-white/95 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] dark:group-hover:border-[#54a8fc]/45 dark:group-hover:bg-white/[0.13]">
          <span className="max-w-[132px] truncate">{selectedOption?.label}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] dark:text-white/65 ${
              isOpen ? 'rotate-180 text-[#54a8fc] dark:text-[#7cc0ff]' : ''
            }`}
          />
        </span>
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="dropdown-panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{
              height: 'auto',
              opacity: 1,
              transition: {
                height: { duration: reducedMotion ? 0.12 : 0.34, ease: DROPDOWN_EASE },
                opacity: { duration: reducedMotion ? 0.1 : 0.24, delay: reducedMotion ? 0 : 0.05 },
              },
            }}
            exit={{
              height: 0,
              opacity: 0,
              transition: {
                height: { duration: reducedMotion ? 0.1 : 0.26, ease: DROPDOWN_EASE },
                opacity: { duration: reducedMotion ? 0.08 : 0.16 },
              },
            }}
            className="overflow-hidden"
          >
            <div className="border-t border-slate-900/[0.08] px-2.5 pb-2.5 pt-2 dark:border-white/[0.08]">
              <div
                role="listbox"
                aria-label={label}
                className="pf-liquid-scroll max-h-[224px] space-y-1 overflow-y-auto pr-0.5"
              >
                {options.map((opt) => {
                  const isSelected = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => onSelect(opt.value)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-all duration-200 ${
                        isSelected
                          ? 'border-[#54a8fc]/60 bg-[#54a8fc]/18 text-slate-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] dark:border-[#54a8fc]/55 dark:bg-[#54a8fc]/20 dark:text-white dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                          : 'border-transparent bg-transparent text-slate-800 hover:border-white/50 hover:bg-white/55 hover:text-slate-950 dark:text-white/80 dark:hover:border-white/10 dark:hover:bg-white/[0.08] dark:hover:text-white'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium leading-snug">
                          {opt.label}
                        </div>
                        <div className="truncate text-[11.5px] text-slate-600 dark:text-white/55">
                          {opt.hint}
                        </div>
                      </div>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${
                          isSelected
                            ? 'scale-100 bg-[#54a8fc]/25 text-[#0f6bd6] opacity-100 dark:bg-[#54a8fc]/30 dark:text-[#8cc8ff]'
                            : 'scale-75 opacity-0'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export type ActiveModalType = null | 'notifications' | 'settings' | 'search' | 'shortcuts' | 'account';

interface WorkspaceModalsProps {
  activeModal: ActiveModalType;
  initialAuthTab?: 'signup' | 'signin';
  onClose: () => void;
  user: PromptForgeUser | null;
  onUserUpdated?: (user: PromptForgeUser) => void;
  onNotify: (msg: string) => void;
  onNavigateUsage: () => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  defaultTarget: TargetKey;
  onDefaultTargetChange: (t: TargetKey) => void;
  defaultMode: ModeKey;
  onDefaultModeChange: (m: ModeKey) => void;
  isDarkMode: boolean;
  onToggleDarkMode: (origin?: SwitchToggleOrigin) => void;
  reducedMotionOverride: boolean;
  onToggleReducedMotion: () => void;
  showWelcomeDoll: boolean;
  onToggleWelcomeDoll: () => void;
  templates: TemplateDTO[];
  history: HistoryItemDTO[];
  onSelectTemplate: (tpl: TemplateDTO) => void;
  onSelectHistory: (item: HistoryItemDTO) => void;
  shortcuts: ShortcutMap;
  onUpdateShortcut: (id: ShortcutActionId, binding: ShortcutBinding) => void;
  onResetShortcuts: () => void;
}

export const WorkspaceModals: React.FC<WorkspaceModalsProps> = ({
  activeModal,
  initialAuthTab = 'signup',
  onClose,
  user,
  onUserUpdated,
  onNotify,
  onNavigateUsage,
  notifications,
  onMarkAllRead,
  defaultTarget,
  onDefaultTargetChange,
  defaultMode,
  onDefaultModeChange,
  isDarkMode,
  onToggleDarkMode,
  reducedMotionOverride,
  onToggleReducedMotion,
  showWelcomeDoll,
  onToggleWelcomeDoll,
  templates,
  history,
  onSelectTemplate,
  onSelectHistory,
  shortcuts,
  onUpdateShortcut,
  onResetShortcuts,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isEditingShortcuts, setIsEditingShortcuts] = useState(false);
  const [recordingAction, setRecordingAction] = useState<ShortcutActionId | null>(null);
  const [shortcutFeedback, setShortcutFeedback] = useState<string | null>(null);
  const [openSettingsDropdown, setOpenSettingsDropdown] = useState<'target' | 'mode' | null>(null);
  const [authTab, setAuthTab] = useState<'signup' | 'signin'>('signup');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [accountLogoPulse, setAccountLogoPulse] = useState(0);
  const settingsScrollRef = useRef<HTMLDivElement>(null);
  const notificationsScrollRef = useRef<HTMLDivElement>(null);
  const searchScrollRef = useRef<HTMLDivElement>(null);
  const accountScrollRef = useRef<HTMLDivElement>(null);

  useSmoothFlowScroll(settingsScrollRef, activeModal === 'settings' && !reducedMotionOverride);
  useSmoothFlowScroll(
    notificationsScrollRef,
    activeModal === 'notifications' && !reducedMotionOverride
  );
  useSmoothFlowScroll(searchScrollRef, activeModal === 'search' && !reducedMotionOverride);
  useSmoothFlowScroll(accountScrollRef, activeModal === 'account' && !reducedMotionOverride);

  // Reset modal-local states when modal closes or switches
  useEffect(() => {
    if (activeModal !== 'shortcuts') {
      setIsEditingShortcuts(false);
      setRecordingAction(null);
      setShortcutFeedback(null);
    }
    if (activeModal !== 'settings') {
      setOpenSettingsDropdown(null);
    }
    if (activeModal === 'account') {
      setAuthTab(initialAuthTab);
      setAuthError(null);
      setAuthInfo(null);
      setAuthPassword('');
      setShowPassword(false);
      setProfileNameDraft(user?.displayName ?? '');
      setAccountLogoPulse(0);
    }
  }, [activeModal, initialAuthTab, user?.displayName]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthError(null);
    setAuthInfo(null);

    const trimmedEmail = authEmail.trim();
    if (!trimmedEmail) {
      setAuthError('Please enter your email address.');
      return;
    }
    if (authPassword.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }

    setAuthBusy(true);
    try {
      if (authTab === 'signup') {
        const created = await signUpWithEmail({
          displayName: authName,
          email: trimmedEmail,
          password: authPassword,
        });
        const cleanName = authName.trim();
        const syncedUser: PromptForgeUser =
          cleanName && !created.displayName ? { ...created, displayName: cleanName } : created;
        onUserUpdated?.(syncedUser);
        if (syncedUser.displayName) {
          void saveUserPreferencesToFirestore(syncedUser.uid, {
            displayName: syncedUser.displayName,
          }).catch(() => {});
        }
        onNotify(`Account created for ${syncedUser.displayName || syncedUser.email || 'user'}`);
        onClose();
      } else {
        const signedIn = await signInWithEmail({
          email: trimmedEmail,
          password: authPassword,
        });
        onNotify(`Signed in as ${signedIn.displayName || signedIn.email || 'user'}`);
        onClose();
      }
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleAuth = async () => {
    if (authBusy) return;
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      const signedIn = await signInWithGoogle();
      onNotify(`Signed in as ${signedIn.displayName || signedIn.email || 'user'}`);
      onClose();
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResetPassword = async () => {
    if (authBusy) return;
    setAuthError(null);
    setAuthInfo(null);
    const trimmedEmail = authEmail.trim();
    if (!trimmedEmail) {
      setAuthError('Enter your email address above first to receive a password reset link.');
      return;
    }
    setAuthBusy(true);
    try {
      await sendAccountPasswordReset(trimmedEmail);
      setAuthInfo(`Password reset link sent to ${trimmedEmail}.`);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy || !user) return;
    const trimmed = profileNameDraft.trim();
    if (!trimmed) {
      setAuthError('Display name cannot be empty.');
      return;
    }
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      const updated = await updateAccountDisplayName(trimmed);
      onUserUpdated?.({ ...updated, displayName: updated.displayName?.trim() || trimmed });
      void saveUserPreferencesToFirestore(user.uid, { displayName: trimmed }).catch(() => {});
      setAuthInfo('Display name updated.');
      onNotify('Account name updated');
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (authBusy) return;
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      await signOutAccount();
      onNotify('Signed out');
      onClose();
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  // Capture key combination while recording a shortcut
  useEffect(() => {
    if (activeModal !== 'shortcuts' || !recordingAction) return;

    const handleRecordKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const nextBinding = eventToShortcutBinding(e);
      if (!nextBinding) return;

      const conflict = SHORTCUT_DEFINITIONS.find(
        (def) => def.id !== recordingAction && areShortcutsEqual(shortcuts[def.id], nextBinding)
      );
      if (conflict) {
        setShortcutFeedback(`Already assigned to “${conflict.label}”`);
        return;
      }

      onUpdateShortcut(recordingAction, nextBinding);
      setShortcutFeedback(null);
      setRecordingAction(null);
    };

    window.addEventListener('keydown', handleRecordKeyDown, true);
    return () => window.removeEventListener('keydown', handleRecordKeyDown, true);
  }, [activeModal, recordingAction, shortcuts, onUpdateShortcut]);

  useEffect(() => {
    if (!activeModal) return;
    setSearchQuery('');
    const handleKey = (e: KeyboardEvent) => {
      if (recordingAction) return;
      if (e.key === 'Escape' && activeModal === 'settings' && openSettingsDropdown) {
        e.preventDefault();
        setOpenSettingsDropdown(null);
        return;
      }
      if (matchesShortcut(e, shortcuts.closeDialog) || e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeModal, onClose, openSettingsDropdown, recordingAction, shortcuts.closeDialog]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedTemplates = user
      ? templates
          .filter(
            (t) =>
              !q ||
              t.title.toLowerCase().includes(q) ||
              t.description.toLowerCase().includes(q) ||
              t.category.toLowerCase().includes(q) ||
              TARGET_LABELS[t.target].toLowerCase().includes(q)
          )
          .slice(0, 6)
      : [];

    const matchedHistory = history
      .filter(
        (h) =>
          !q ||
          h.idea.toLowerCase().includes(q) ||
          TARGET_LABELS[h.target].toLowerCase().includes(q)
      )
      .slice(0, 4);

    return { matchedTemplates, matchedHistory };
  }, [searchQuery, templates, history, user]);

  const isLiquidGlassModal =
    activeModal === 'settings' || activeModal === 'notifications' || activeModal === 'account';

  return (
    <>
      <LiquidGlassFilterDefs />
      <AnimatePresence mode="wait">
        {activeModal && (
          <motion.div
            key={activeModal}
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{
              opacity: 1,
              transition: { duration: isLiquidGlassModal ? 0.34 : 0.16 },
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{
                opacity: 1,
                transition: isLiquidGlassModal
                  ? { duration: 0.36, ease: LIQUID_EASE_IN_OUT }
                  : { duration: 0.2, ease: MOTION_EASE_OUT },
              }}
              exit={{
                opacity: 0,
                transition: isLiquidGlassModal
                  ? { duration: 0.28, ease: LIQUID_EASE_EXIT }
                  : { duration: 0.14, ease: MOTION_EASE_IN },
              }}
              onClick={onClose}
              aria-hidden="true"
              className={
                isLiquidGlassModal
                  ? activeModal === 'account'
                    ? 'absolute inset-0 bg-black/45 backdrop-blur-[3px] dark:bg-black/60'
                    : 'absolute inset-0 bg-slate-950/[0.12] dark:bg-black/[0.26]'
                  : 'absolute inset-0 bg-slate-950/40 backdrop-blur-xs dark:bg-black/70'
              }
            />

            <motion.div
              initial={
                isLiquidGlassModal
                  ? { opacity: 0, scale: 0.92, y: 20 }
                  : { opacity: 0, scale: 0.95, y: 12 }
              }
              animate={
                isLiquidGlassModal
                  ? {
                      opacity: 1,
                      scale: 1,
                      y: 0,
                      transition: { duration: 0.42, ease: LIQUID_EASE_IN_OUT },
                    }
                  : { opacity: 1, scale: 1, y: 0, transition: SPRING_GENTLE }
              }
              exit={
                isLiquidGlassModal
                  ? {
                      opacity: 0,
                      scale: 0.94,
                      y: 16,
                      transition: { duration: 0.3, ease: LIQUID_EASE_EXIT },
                    }
                  : {
                      opacity: 0,
                      scale: 0.96,
                      y: 8,
                      transition: { duration: 0.14, ease: MOTION_EASE_IN },
                    }
              }
              style={{ transformOrigin: 'center 60%' }}
              className={
                isLiquidGlassModal
                  ? activeModal === 'account'
                    ? 'relative z-10 mt-8 w-full max-w-[376px] will-change-transform'
                    : 'relative z-10 w-full max-w-[536px] will-change-transform'
                  : 'relative z-10 w-full max-w-[520px] overflow-hidden rounded-[24px] border border-slate-900/10 bg-white shadow-[0_24px_70px_rgba(15,23,42,0.2)] dark:border-white/12 dark:bg-[#18181b] dark:shadow-[0_28px_80px_rgba(0,0,0,0.75)]'
              }
            >
            {activeModal === 'search' && (
              <div>
                <div className="flex items-center gap-3 border-b border-slate-900/[0.08] px-5 py-4 dark:border-white/[0.08]">
                  <Search className="h-4 w-4 text-slate-400 dark:text-white/45" />
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={user ? 'Search templates and My Prompts…' : 'Search My Prompts…'}
                    aria-label={user ? 'Search templates and My Prompts' : 'Search My Prompts'}
                    className="flex-1 bg-transparent text-[15px] text-slate-900 placeholder:text-slate-400 outline-none dark:text-white/95 dark:placeholder:text-white/35"
                  />
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close search"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div
                  ref={searchScrollRef}
                  className="pf-liquid-scroll max-h-[420px] overflow-y-auto overscroll-none p-3"
                >
                  <div className="space-y-4">
                  {searchResults.matchedTemplates.length > 0 && (
                    <div>
                      <div className="px-2.5 pb-1.5 text-[11.5px] font-medium text-slate-400 dark:text-white/40">
                        Templates
                      </div>
                      <div className="space-y-1">
                        {searchResults.matchedTemplates.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => {
                              onSelectTemplate(tpl);
                              onClose();
                            }}
                            className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07]"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <LayoutTemplate className="h-4 w-4 shrink-0 text-slate-400 dark:text-white/45" />
                              <div className="min-w-0">
                                <div className="truncate text-[13.5px] font-medium text-slate-900 dark:text-white/90">
                                  {tpl.title}
                                </div>
                                <div className="truncate text-[12px] text-slate-500 dark:text-white/45">
                                  {TARGET_LABELS[tpl.target]} · -{tpl.savingsPercent}% tokens
                                </div>
                              </div>
                            </div>
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-white/35" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {searchResults.matchedHistory.length > 0 && (
                    <div>
                      <div className="px-2.5 pb-1.5 text-[11.5px] font-medium text-slate-400 dark:text-white/40">
                        My Prompts
                      </div>
                      <div className="space-y-1">
                        {searchResults.matchedHistory.map((item) => {
                          const logo = getPromptLogo(item.idea, item.target);
                          const LogoIcon = logo.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                onSelectHistory(item);
                                onClose();
                              }}
                              className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07]"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span
                                  aria-hidden="true"
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${logo.badgeClass}`}
                                >
                                  <LogoIcon className={`h-4 w-4 ${logo.iconColor}`} />
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-[13.5px] font-medium text-slate-900 dark:text-white/90">
                                    {formatPromptHeading(item.idea)}
                                  </div>
                                </div>
                              </div>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-white/35" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {searchResults.matchedTemplates.length === 0 &&
                    searchResults.matchedHistory.length === 0 && (
                      <div className="py-10 text-center text-[13.5px] text-slate-500 dark:text-white/45">
                        {!user && !searchQuery.trim()
                          ? 'No session prompts yet. Sign in or create an account to access Templates.'
                          : `No matches for “${searchQuery}”.`}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeModal === 'notifications' && (
              <LiquidGlassPanel themeSection="settings">
                <div className="flex items-center justify-between border-b border-slate-900/[0.08] px-5 py-4 dark:border-white/[0.12]">
                  <div className="flex items-center gap-2.5">
                    <Bell className="h-4 w-4 text-slate-700 dark:text-white/75" />
                    <h2 className="font-display text-[21px] font-semibold leading-none tracking-[-0.01em] text-slate-900 dark:text-white/95">
                      Updates
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="rounded-lg px-2.5 py-1 text-[12px] font-medium text-slate-700 transition-colors hover:bg-white/50 hover:text-slate-950 dark:text-white/70 dark:hover:bg-white/[0.1] dark:hover:text-white"
                    >
                      Mark all read
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close notifications"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-white/55 hover:text-slate-950 dark:text-white/60 dark:hover:bg-white/[0.1] dark:hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div
                  ref={notificationsScrollRef}
                  className="pf-liquid-scroll max-h-[min(420px,calc(100vh-140px))] space-y-2.5 overflow-y-auto p-4"
                >
                  {notifications.map((n, idx) => (
                    <motion.div
                      key={n.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        transition: {
                          duration: 0.34,
                          delay: 0.06 + idx * 0.045,
                          ease: LIQUID_EASE_IN_OUT,
                        },
                      }}
                      exit={{
                        opacity: 0,
                        y: 6,
                        transition: { duration: 0.2, ease: LIQUID_EASE_EXIT },
                      }}
                      className="pf-liquid-glass-row flex items-start gap-3 rounded-2xl px-4 py-3.5"
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          n.unread
                            ? 'bg-[#54a8fc] shadow-[0_0_8px_rgba(84,168,252,0.8)]'
                            : 'bg-slate-400/70 dark:bg-white/25'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13.5px] font-medium text-slate-900 dark:text-white/95">
                            {n.title}
                          </span>
                          <span className="shrink-0 text-[11.5px] text-slate-600 dark:text-white/50">
                            {n.time}
                          </span>
                        </div>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-slate-700 dark:text-white/70">
                          {n.detail}
                        </p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </LiquidGlassPanel>
            )}

            {activeModal === 'settings' && (
              <LiquidGlassPanel themeSection="settings">
                <div className="flex items-center justify-between border-b border-slate-900/[0.08] px-5 py-4 dark:border-white/[0.12]">
                  <div className="flex items-center gap-2.5">
                    <Settings className="h-4 w-4 text-slate-700 dark:text-white/75" />
                    <h2 className="font-display text-[21px] font-semibold leading-none tracking-[-0.01em] text-slate-900 dark:text-white/95">
                      Workspace preferences
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close settings"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-white/55 hover:text-slate-950 dark:text-white/60 dark:hover:bg-white/[0.1] dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <motion.div
                  ref={settingsScrollRef}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: { duration: 0.38, delay: 0.05, ease: LIQUID_EASE_IN_OUT },
                  }}
                  exit={{
                    opacity: 0,
                    y: 8,
                    transition: { duration: 0.22, ease: LIQUID_EASE_EXIT },
                  }}
                  className="pf-liquid-scroll max-h-[calc(100vh-120px)] space-y-4 overflow-y-auto p-5"
                >
                  {/* Dark Mode Switch */}
                  <div className="pf-liquid-glass-row flex items-center justify-between gap-4 rounded-2xl px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/70 bg-white/65 text-slate-800 shadow-xs dark:border-white/15 dark:bg-white/[0.08] dark:text-[#c4b5fd] dark:shadow-none"
                      >
                        <AnimatePresence mode="wait" initial={false}>
                          {isDarkMode ? (
                            <motion.span
                              key="moon"
                              initial={{ opacity: 0, rotate: -35, scale: 0.7 }}
                              animate={{ opacity: 1, rotate: 0, scale: 1 }}
                              exit={{ opacity: 0, rotate: 35, scale: 0.7 }}
                              transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                              className="flex items-center justify-center"
                            >
                              <Moon className="h-4 w-4" />
                            </motion.span>
                          ) : (
                            <motion.span
                              key="sun"
                              initial={{ opacity: 0, rotate: 35, scale: 0.7 }}
                              animate={{ opacity: 1, rotate: 0, scale: 1 }}
                              exit={{ opacity: 0, rotate: -35, scale: 0.7 }}
                              transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                              className="flex items-center justify-center"
                            >
                              <Sun className="h-4 w-4 text-amber-500" />
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </span>
                      <div>
                        <div className="text-[13.5px] font-medium text-slate-900 dark:text-white/95">
                          Dark mode
                        </div>
                        <div className="text-[12px] text-slate-600 dark:text-white/60">
                          {isDarkMode
                            ? 'Dark workspace active · switch to light mode'
                            : 'Light workspace active · switch to dark mode'}
                        </div>
                      </div>
                    </div>

                    <SparkleToggleSwitch
                      checked={isDarkMode}
                      onChange={onToggleDarkMode}
                      ariaLabel="Toggle dark mode"
                    />
                  </div>

                  <SettingsDropdown
                    label="Default build target"
                    value={defaultTarget}
                    options={TARGET_OPTIONS}
                    isOpen={openSettingsDropdown === 'target'}
                    onToggleOpen={() =>
                      setOpenSettingsDropdown((prev) => (prev === 'target' ? null : 'target'))
                    }
                    onSelect={(nextTarget) => {
                      onDefaultTargetChange(nextTarget);
                      setOpenSettingsDropdown(null);
                    }}
                    reducedMotion={reducedMotionOverride}
                  />

                  <SettingsDropdown
                    label="Default density mode"
                    value={defaultMode}
                    options={MODE_OPTIONS}
                    isOpen={openSettingsDropdown === 'mode'}
                    onToggleOpen={() =>
                      setOpenSettingsDropdown((prev) => (prev === 'mode' ? null : 'mode'))
                    }
                    onSelect={(nextMode) => {
                      onDefaultModeChange(nextMode);
                      setOpenSettingsDropdown(null);
                    }}
                    reducedMotion={reducedMotionOverride}
                  />

                  <div className="pf-liquid-glass-row flex items-center justify-between gap-4 rounded-2xl px-4 py-3">
                    <div>
                      <div className="text-[13.5px] font-medium text-slate-900 dark:text-white/95">
                        Companion doll
                      </div>
                      <div className="text-[12px] text-slate-600 dark:text-white/60">
                        Show interactive doll inside the New Prompt window
                      </div>
                    </div>
                    <SparkleToggleSwitch
                      checked={showWelcomeDoll}
                      onChange={onToggleWelcomeDoll}
                      ariaLabel="Toggle companion doll in New Prompt window"
                    />
                  </div>

                  <div className="pf-liquid-glass-row flex items-center justify-between gap-4 rounded-2xl px-4 py-3">
                    <div>
                      <div className="text-[13.5px] font-medium text-slate-900 dark:text-white/95">
                        Reduced motion
                      </div>
                      <div className="text-[12px] text-slate-600 dark:text-white/60">
                        Pause background blob drift and rotating border glow
                      </div>
                    </div>
                    <SparkleToggleSwitch
                      checked={reducedMotionOverride}
                      onChange={onToggleReducedMotion}
                      ariaLabel="Toggle reduced motion"
                    />
                  </div>
                </motion.div>
              </LiquidGlassPanel>
            )}

            {activeModal === 'shortcuts' && (
              <div>
                <div className="flex items-center justify-between border-b border-slate-900/[0.08] px-5 py-4 dark:border-white/[0.08]">
                  <div className="flex items-center gap-2.5">
                    <Keyboard className="h-4 w-4 text-slate-500 dark:text-white/60" />
                    <h2 className="font-display text-[21px] font-semibold leading-none tracking-[-0.01em] text-slate-900 dark:text-white/95">
                      Shortcuts & workspace access
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close shortcuts"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-4 p-5">
                  <div className="divide-y divide-slate-900/[0.06] rounded-2xl border border-slate-900/[0.08] bg-slate-900/[0.02] dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-white/[0.02]">
                    {SHORTCUT_DEFINITIONS.map((def) => {
                      const binding = shortcuts[def.id];
                      const keys = formatShortcutKeys(binding);
                      const isRecording = recordingAction === def.id;
                      const isModified = !areShortcutsEqual(binding, DEFAULT_SHORTCUTS[def.id]);

                      return (
                        <div
                          key={def.id}
                          className={`flex items-center justify-between gap-3 px-4 py-3 text-[13px] transition-colors ${
                            isRecording
                              ? 'bg-[#7c5cff]/[0.08] dark:bg-[#7c5cff]/[0.14]'
                              : isEditingShortcuts
                                ? 'hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.03]'
                                : ''
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-slate-700 dark:text-white/75">
                              {def.label}
                            </span>
                            {isModified && (
                              <span className="shrink-0 text-[10.5px] font-medium text-[#7c5cff] dark:text-[#a78bfa]">
                                Edited
                              </span>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {isRecording ? (
                              <div className="flex items-center gap-1.5">
                                <span className="inline-flex items-center rounded-md border border-[#7c5cff]/50 bg-[#7c5cff]/12 px-2.5 py-0.5 font-mono text-[11.5px] font-medium text-[#6d4aff] dark:border-[#a78bfa]/50 dark:bg-[#7c5cff]/20 dark:text-[#c4b5fd]">
                                  Press keys…
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRecordingAction(null);
                                    setShortcutFeedback(null);
                                  }}
                                  aria-label="Cancel shortcut recording"
                                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-700 dark:text-white/45 dark:hover:bg-white/[0.08] dark:hover:text-white"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <>
                                {isEditingShortcuts && isModified && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onUpdateShortcut(def.id, DEFAULT_SHORTCUTS[def.id]);
                                      setShortcutFeedback(null);
                                    }}
                                    title={`Reset ${def.label} to default`}
                                    aria-label={`Reset ${def.label} to default`}
                                    className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-700 dark:text-white/40 dark:hover:bg-white/[0.08] dark:hover:text-white/85"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsEditingShortcuts(true);
                                    setRecordingAction(def.id);
                                    setShortcutFeedback(null);
                                  }}
                                  title={`Click to edit shortcut for ${def.label}`}
                                  aria-label={`Edit shortcut for ${def.label}`}
                                  className={`group flex items-center gap-1 rounded-lg transition-all ${
                                    isEditingShortcuts
                                      ? 'cursor-pointer px-1.5 py-1 ring-1 ring-slate-900/12 hover:bg-slate-900/[0.05] hover:ring-[#7c5cff]/50 dark:ring-white/14 dark:hover:bg-white/[0.06] dark:hover:ring-[#a78bfa]/50'
                                      : 'cursor-pointer px-1 py-0.5 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06]'
                                  }`}
                                >
                                  {keys.map((k, idx) => (
                                    <kbd
                                      key={`${def.id}-${k}-${idx}`}
                                      className="rounded-md border border-slate-900/12 bg-white px-2 py-0.5 font-mono text-[11.5px] text-slate-700 dark:border-white/12 dark:bg-white/[0.06] dark:text-white/85"
                                    >
                                      {k}
                                    </kbd>
                                  ))}
                                  {isEditingShortcuts && (
                                    <Pencil className="ml-0.5 h-3 w-3 text-slate-400 transition-colors group-hover:text-[#7c5cff] dark:text-white/40 dark:group-hover:text-[#a78bfa]" />
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Shortcut editor bar (replaces previous API status banner) */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-900/[0.08] bg-slate-900/[0.025] px-4 py-3 text-[12.5px] dark:border-white/[0.08] dark:bg-white/[0.03]">
                    <div className="min-w-0 flex-1">
                      {shortcutFeedback ? (
                        <span className="font-medium text-amber-700 dark:text-amber-300">
                          {shortcutFeedback}
                        </span>
                      ) : recordingAction ? (
                        <span className="text-slate-700 dark:text-white/75">
                          Press a new key combination for{' '}
                          <span className="font-medium text-slate-900 dark:text-white">
                            {SHORTCUT_DEFINITIONS.find((d) => d.id === recordingAction)?.label}
                          </span>
                        </span>
                      ) : isEditingShortcuts ? (
                        <span className="text-slate-600 dark:text-white/60">
                          Click any shortcut above to record new keys
                        </span>
                      ) : (
                        <span className="text-slate-600 dark:text-white/60">
                          Customize your keyboard shortcuts
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {hasCustomShortcuts(shortcuts) && (
                        <button
                          type="button"
                          onClick={() => {
                            onResetShortcuts();
                            setRecordingAction(null);
                            setShortcutFeedback(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/10 bg-white px-2.5 py-1.5 text-[12px] font-medium text-slate-600 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/70 dark:hover:bg-white/[0.09] dark:hover:text-white"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Reset</span>
                        </button>
                      )}

                      {isEditingShortcuts ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingShortcuts(false);
                            setRecordingAction(null);
                            setShortcutFeedback(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-white/90"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Done</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingShortcuts(true);
                            setShortcutFeedback(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/12 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-800 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-950 dark:border-white/14 dark:bg-white/[0.07] dark:text-white/90 dark:hover:bg-white/[0.12] dark:hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit shortcuts</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {activeModal === 'account' && (
              <div className="dark relative">
                {/* Centered Hero Smiling-Eyes Logo (opens both eyes when cursor hovers over it) */}
                <div className="pointer-events-none absolute -top-9 right-0 left-0 z-20 flex flex-col items-center">
                  {/* Ambient PromptForge Pink-Violet Frosted Aura */}
                  <motion.div
                    aria-hidden="true"
                    initial={reducedMotionOverride ? { opacity: 0.7 } : { opacity: 0, scale: 0.6 }}
                    animate={
                      reducedMotionOverride
                        ? { opacity: 0.72, scale: 1 }
                        : {
                            opacity: [0.64, 0.92, 0.64],
                            scale: [0.95, 1.08, 0.95],
                          }
                    }
                    transition={
                      reducedMotionOverride
                        ? { duration: 0.2 }
                        : { duration: 3.6, ease: 'easeInOut', repeat: Infinity }
                    }
                    style={{
                      background:
                        'radial-gradient(circle, rgba(255, 184, 224, 0.68) 0%, rgba(124, 92, 255, 0.36) 50%, rgba(66, 133, 244, 0.14) 76%, transparent 100%)',
                    }}
                    className="pointer-events-none absolute -top-4 h-22 w-56 rounded-full blur-2xl"
                  />

                  <motion.div
                    key="account-hero-logo"
                    initial={
                      reducedMotionOverride
                        ? { opacity: 1 }
                        : {
                            opacity: 0,
                            y: 20,
                            scale: 0.72,
                            scaleX: 1.2,
                            scaleY: 0.8,
                          }
                    }
                    animate={
                      reducedMotionOverride
                        ? { opacity: 1 }
                        : {
                            opacity: 1,
                            y: 0,
                            scale: 1,
                            scaleX: 1,
                            scaleY: 1,
                          }
                    }
                    transition={{
                      duration: 0.54,
                      ease: DROPDOWN_EASE,
                    }}
                    className="pointer-events-auto relative"
                  >
                    <BrandLogo
                      width={88}
                      glow="hero"
                      interactive
                      persistentSmile
                      hoverEffect="bloom"
                      openEyesOnHover
                      smileTrigger={accountLogoPulse}
                    />
                  </motion.div>
                </div>

                <LiquidGlassPanel themeSection="account" variant="black-frost" className="w-full pt-8.5">
                  {/* Soft PromptForge top frost halo bleeding smoothly beneath the hero logo */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#ffb8e0]/14 via-[#7c5cff]/10 to-transparent"
                  />

                  {/* Top-Right Frosted Close Button */}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close account dialog"
                    className="pf-jelly-btn pf-frost-black-btn absolute top-3 right-3 z-20 flex h-8.5 w-8.5 items-center justify-center rounded-xl text-white/75 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  {/* Fixed-Height Centered PromptForge Header */}
                  <div className="relative z-10 min-h-[40px] px-12 pt-1 text-center">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={user ? 'account' : authTab}
                        initial={reducedMotionOverride ? { opacity: 0 } : { opacity: 0, y: 3 }}
                        animate={{
                          opacity: 1,
                          y: 0,
                          transition: { duration: reducedMotionOverride ? 0.08 : 0.18, ease: DROPDOWN_EASE },
                        }}
                        exit={
                          reducedMotionOverride
                            ? { opacity: 0, transition: { duration: 0.06 } }
                            : { opacity: 0, y: -3, transition: { duration: 0.12, ease: DROPDOWN_EASE } }
                        }
                      >
                        <h2 className="font-display truncate text-[19px] font-semibold leading-tight tracking-[-0.015em] text-white">
                          {user
                            ? 'Your Account'
                            : authTab === 'signup'
                              ? 'Join PromptForge'
                              : 'Welcome back'}
                        </h2>
                        <p className="mt-0.5 truncate text-[12px] text-white/60">
                          {user
                            ? 'Profile & synced prompts'
                            : authTab === 'signup'
                              ? 'Sync prompts and canvas flows'
                              : 'Access your saved workspace'}
                        </p>
                      </motion.div>
                    </AnimatePresence>
                  </div>

                  {/* Fixed-Size Scrollable Body so window never resizes across Account / Sign In / Create Account */}
                  <div
                    ref={accountScrollRef}
                    className="pf-liquid-scroll relative z-10 flex h-[398px] max-h-[calc(100dvh-10rem)] flex-col overflow-x-hidden overflow-y-auto px-4.5 pt-3 pb-4.5"
                  >
                    {user ? (
                      <div className="flex flex-1 flex-col justify-between gap-3">
                        <div className="space-y-3">
                          <div className="pf-liquid-glass-row flex items-center gap-3 rounded-2xl p-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#4285f4] via-[#7c5cff] to-[#ffb8e0] p-[2px]">
                              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#14141c] text-[13px] font-semibold text-white">
                                {user.photoURL ? (
                                  <img
                                    src={user.photoURL}
                                    alt={user.displayName ?? 'User avatar'}
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  (user.displayName || user.email || 'PF')
                                    .split(/\s+/)
                                    .filter(Boolean)
                                    .slice(0, 2)
                                    .map((p) => p[0]?.toUpperCase() ?? '')
                                    .join('')
                                )}
                              </span>
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[13.5px] font-semibold text-white/95">
                                {user.displayName || user.email?.split('@')[0] || 'PromptForge Member'}
                              </div>
                              <div className="truncate text-[12px] text-white/55">
                                {user.email}
                              </div>
                            </div>
                            <span className="shrink-0 text-[11.5px] font-medium text-emerald-300">
                              Active
                            </span>
                          </div>

                          <form onSubmit={(e) => void handleSaveDisplayName(e)} className="space-y-1.5">
                            <label
                              htmlFor="pf-account-display-name"
                              className="block text-[11.5px] font-medium text-white/75"
                            >
                              Display name
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                id="pf-account-display-name"
                                type="text"
                                value={profileNameDraft}
                                onChange={(e) => setProfileNameDraft(e.target.value)}
                                placeholder="Your name"
                                maxLength={60}
                                className="pf-frost-black-input h-9 min-w-0 flex-1 rounded-xl px-3 text-[12.5px] text-white/95 placeholder:text-white/35"
                              />
                              <button
                                type="submit"
                                disabled={authBusy}
                                className="pf-jelly-btn pf-promptforge-cta inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold text-white whitespace-nowrap disabled:opacity-50"
                              >
                                {authBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                                <span>Save</span>
                              </button>
                            </div>
                          </form>

                          {authError && (
                            <div
                              role="alert"
                              className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/[0.14] px-3 py-2 text-[12px] text-rose-200 backdrop-blur-sm"
                            >
                              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>{authError}</span>
                            </div>
                          )}

                          {authInfo && (
                            <div
                              role="status"
                              className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.14] px-3 py-2 text-[12px] text-emerald-200 backdrop-blur-sm"
                            >
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>{authInfo}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.1] pt-3">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onNavigateUsage();
                            }}
                            className="pf-jelly-btn pf-frost-black-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium text-white/90 whitespace-nowrap"
                          >
                            <BarChart3 className="h-3.5 w-3.5 text-[#ffb8e0]" />
                            <span>Workspace usage</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleSignOut()}
                            disabled={authBusy}
                            className="pf-jelly-btn inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/[0.14] px-3 text-[12px] font-medium text-rose-200 whitespace-nowrap backdrop-blur-md hover:bg-rose-500/25 disabled:opacity-50"
                          >
                            <LogOut className="h-3.5 w-3.5" />
                            <span>Sign out</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-1 flex-col gap-2.5">
                        <div className="space-y-2.5">
                          {/* Elastic Bouncy Gradient Switcher */}
                          <ElasticGradientSwitch
                            ariaLabel="Authentication mode"
                            value={authTab}
                            onChange={(nextTab) => {
                              setAuthTab(nextTab);
                              setAuthError(null);
                              setAuthInfo(null);
                              setAccountLogoPulse((p) => p + 1);
                              if (accountScrollRef.current) {
                                accountScrollRef.current.scrollTop = 0;
                              }
                            }}
                            options={[
                              { value: 'signup', label: 'Create account' },
                              { value: 'signin', label: 'Sign in' },
                            ]}
                            className="w-full rounded-xl border-white/14 bg-black/40 p-1 backdrop-blur-md"
                            buttonClassName="h-8.5 flex-1 px-2.5 text-[12.5px]"
                          />

                          <form onSubmit={(e) => void handleAuthSubmit(e)}>
                            <AnimatePresence initial={false}>
                              {authTab === 'signup' && (
                                <motion.div
                                  key="pf-auth-name-field"
                                  initial={
                                    reducedMotionOverride
                                      ? { opacity: 0, height: 0, marginBottom: 0 }
                                      : { opacity: 0, height: 0, marginBottom: 0 }
                                  }
                                  animate={{
                                    opacity: 1,
                                    height: 'auto',
                                    marginBottom: 8,
                                    transition: {
                                      height: {
                                        duration: reducedMotionOverride ? 0.08 : 0.24,
                                        ease: DROPDOWN_EASE,
                                      },
                                      marginBottom: {
                                        duration: reducedMotionOverride ? 0.08 : 0.24,
                                        ease: DROPDOWN_EASE,
                                      },
                                      opacity: {
                                        duration: reducedMotionOverride ? 0.06 : 0.18,
                                        delay: reducedMotionOverride ? 0 : 0.04,
                                      },
                                    },
                                  }}
                                  exit={{
                                    opacity: 0,
                                    height: 0,
                                    marginBottom: 0,
                                    transition: {
                                      opacity: { duration: reducedMotionOverride ? 0.05 : 0.12 },
                                      height: {
                                        duration: reducedMotionOverride ? 0.08 : 0.22,
                                        ease: DROPDOWN_EASE,
                                      },
                                      marginBottom: {
                                        duration: reducedMotionOverride ? 0.08 : 0.22,
                                        ease: DROPDOWN_EASE,
                                      },
                                    },
                                  }}
                                  className="overflow-hidden"
                                >
                                  <label
                                    htmlFor="pf-auth-name"
                                    className="mb-1 block text-[11.5px] font-medium leading-4 text-white/75"
                                  >
                                    Full name
                                  </label>
                                  <div className="relative">
                                    <UserIcon className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-white/45" />
                                    <input
                                      id="pf-auth-name"
                                      type="text"
                                      autoComplete="name"
                                      value={authName}
                                      onChange={(e) => setAuthName(e.target.value)}
                                      placeholder="Your name"
                                      maxLength={60}
                                      className="pf-frost-black-input h-9 w-full rounded-xl pr-3 pl-9 text-[12.5px] text-white/95 placeholder:text-white/35"
                                    />
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>

                            <div className="space-y-2">
                              <div>
                                <label
                                  htmlFor="pf-auth-email"
                                  className="mb-1 block text-[11.5px] font-medium leading-4 text-white/75"
                                >
                                  Email address
                                </label>
                                <div className="relative">
                                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-white/45" />
                                  <input
                                    id="pf-auth-email"
                                    type="email"
                                    required
                                    autoComplete="email"
                                    value={authEmail}
                                    onChange={(e) => setAuthEmail(e.target.value)}
                                    placeholder="you@example.com"
                                    className="pf-frost-black-input h-9 w-full rounded-xl pr-3 pl-9 text-[12.5px] text-white/95 placeholder:text-white/35"
                                  />
                                </div>
                              </div>

                              <div>
                                <div className="mb-1 flex h-4 items-center justify-between">
                                  <label
                                    htmlFor="pf-auth-password"
                                    className="block text-[11.5px] font-medium leading-4 text-white/75"
                                  >
                                    Password
                                  </label>
                                  <AnimatePresence initial={false}>
                                    {authTab === 'signin' && (
                                      <motion.button
                                        key="pf-forgot-password-btn"
                                        type="button"
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1, transition: { duration: 0.16 } }}
                                        exit={{ opacity: 0, transition: { duration: 0.1 } }}
                                        onClick={() => void handleResetPassword()}
                                        disabled={authBusy}
                                        className="rounded-md px-1 text-[11px] font-medium leading-4 text-[#ffb8e0] transition-colors hover:text-white hover:underline disabled:opacity-50"
                                      >
                                        Forgot password?
                                      </motion.button>
                                    )}
                                  </AnimatePresence>
                                </div>
                                <div className="relative">
                                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-white/45" />
                                  <input
                                    id="pf-auth-password"
                                    type={showPassword ? 'text' : 'password'}
                                    required
                                    minLength={6}
                                    autoComplete={
                                      authTab === 'signup' ? 'new-password' : 'current-password'
                                    }
                                    value={authPassword}
                                    onChange={(e) => setAuthPassword(e.target.value)}
                                    placeholder="At least 6 characters"
                                    className="pf-frost-black-input h-9 w-full rounded-xl pr-9 pl-9 text-[12.5px] text-white/95 placeholder:text-white/35"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowPassword((v) => !v)}
                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    className="pf-jelly-btn absolute top-1/2 right-2 flex h-6.5 w-6.5 -translate-y-1/2 items-center justify-center rounded-lg text-white/45 hover:text-white"
                                  >
                                    {showPassword ? (
                                      <EyeOff className="h-3.5 w-3.5" />
                                    ) : (
                                      <Eye className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              {authError && (
                                <div
                                  role="alert"
                                  className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/[0.14] px-3 py-1.5 text-[11.5px] text-rose-200 backdrop-blur-sm"
                                >
                                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  <span>{authError}</span>
                                </div>
                              )}

                              {authInfo && (
                                <div
                                  role="status"
                                  className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.14] px-3 py-1.5 text-[11.5px] text-emerald-200 backdrop-blur-sm"
                                >
                                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  <span>{authInfo}</span>
                                </div>
                              )}

                              <button
                                type="submit"
                                disabled={authBusy}
                                onClick={() => setAccountLogoPulse((p) => p + 1)}
                                className="pf-jelly-btn pf-promptforge-cta mt-0.5 inline-flex h-9.5 w-full items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-semibold text-white whitespace-nowrap disabled:opacity-55"
                              >
                                {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                                <span>{authTab === 'signup' ? 'Create account' : 'Sign in'}</span>
                              </button>
                            </div>
                          </form>
                        </div>

                        <div className="space-y-2 pt-0.5">
                          <div className="relative flex items-center">
                            <div className="h-px flex-1 bg-white/[0.12]" />
                            <span className="px-2.5 text-[11px] font-medium text-white/45">
                              or
                            </span>
                            <div className="h-px flex-1 bg-white/[0.12]" />
                          </div>

                          {/* Centered Google Logo with Name */}
                          <button
                            type="button"
                            onClick={() => {
                              setAccountLogoPulse((p) => p + 1);
                              void handleGoogleAuth();
                            }}
                            disabled={authBusy}
                            className="pf-jelly-btn pf-frost-black-btn inline-flex h-9.5 w-full items-center justify-center gap-2.5 rounded-xl px-4 text-[12.5px] font-medium text-white/95 whitespace-nowrap disabled:opacity-55"
                          >
                            {authBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin text-white/85" />
                            ) : (
                              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0">
                                <path
                                  fill="#4285F4"
                                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
                                />
                                <path
                                  fill="#34A853"
                                  d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.225 1.16-3.25 0-6.01-2.19-7-5.15H.98v3.14C3.005 21.17 7.17 24 12 24Z"
                                />
                                <path
                                  fill="#FBBC05"
                                  d="M5 14c-.25-.73-.39-1.52-.39-2.33 0-.81.14-1.6.39-2.33V6.2H.98A11.98 11.98 0 0 0 0 11.67c0 1.93.46 3.75 1.28 5.47L5 14Z"
                                />
                                <path
                                  fill="#EA4335"
                                  d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.17 0 3.005 2.83.98 6.86L5 10c.99-2.96 3.75-5.25 7-5.25Z"
                                />
                              </svg>
                            )}
                            <span>Continue with Google</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </LiquidGlassPanel>
              </div>
            )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
