import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Bookmark,
  ChevronRight,
  KeyRound,
  Layers,
  LayoutTemplate,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useOverscrollBounce } from '../hooks/useOverscrollBounce';
import { NavSection } from '../types/prompt';
import {
  DEFAULT_SHORTCUTS,
  formatShortcutInline,
  matchesShortcut,
  type ShortcutMap,
} from '../utils/shortcuts';
import type { PromptForgeUser } from '../lib/firebase';
import { GUEST_FREE_PROMPT_LIMIT } from '../utils/guestQuota';
import { BrandLogo } from './BrandLogo';

const SPRING_TAB_BOUNCE = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 19,
  mass: 0.82,
};

interface SidebarProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  collapsed: boolean;
  hidden?: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  savedCount: number;
  historyCount: number;
  unreadNotifications: number;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onOpenShortcuts: () => void;
  onOpenAccount: () => void;
  onOpenGetStarted?: () => void;
  user?: PromptForgeUser | null;
  guestPromptsUsed?: number;
  hideLogoMark?: boolean;
  thinking?: boolean;
  shortcuts?: ShortcutMap;
}

interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  chevron?: boolean;
  count?: number;
  locked?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  collapsed,
  hidden = false,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  savedCount,
  historyCount,
  unreadNotifications,
  onOpenNotifications,
  onOpenSettings,
  onOpenSearch,
  onOpenShortcuts,
  onOpenAccount,
  onOpenGetStarted,
  user = null,
  guestPromptsUsed = 0,
  hideLogoMark = false,
  thinking = false,
  shortcuts = DEFAULT_SHORTCUTS,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [logoSmileCount, setLogoSmileCount] = useState(0);
  const toggleSidebarHint = formatShortcutInline(shortcuts.toggleSidebar);
  const quickSearchHint = formatShortcutInline(shortcuts.quickSearch);

  const desktopBounce = useOverscrollBounce({
    enabled: !hidden && !prefersReducedMotion,
    maxPull: 38,
  });

  const mobileBounce = useOverscrollBounce({
    enabled: mobileOpen && !hidden && !prefersReducedMotion,
    maxPull: 38,
  });

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (matchesShortcut(e, shortcuts.closeDialog) || e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile, shortcuts.closeDialog]);

  const sections: { title: string; items: NavItemConfig[] }[] = [
    {
      title: 'CREATE',
      items: [
        { id: 'new-prompt', label: 'New prompt', icon: Plus },
        { id: 'playground', label: 'Playground', icon: SlidersHorizontal },
      ],
    },
    {
      title: 'LIBRARY',
      items: [
        { id: 'my-prompts', label: 'My Prompts', icon: Layers, count: historyCount },
        { id: 'saved', label: 'Saved prompts', icon: Bookmark, count: savedCount },
        { id: 'templates', label: 'Templates', icon: LayoutTemplate, locked: !user },
      ],
    },
    {
      title: 'MANAGE',
      items: [
        { id: 'usage', label: 'Usage', icon: BarChart3, chevron: true },
        { id: 'docs', label: 'Docs', icon: BookOpen, chevron: true },
      ],
    },
  ];

  const handleNavClick = (id: NavSection) => {
    onSelectNav(id);
    if (mobileOpen) onCloseMobile();
  };

  const displayName =
    user?.displayName?.trim() ||
    (user?.email ? user.email.split('@')[0] : null) ||
    'PromptForge User';
  const displayEmail = user?.email ?? '';
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'PF';
  const guestRemaining = Math.max(0, GUEST_FREE_PROMPT_LIMIT - guestPromptsUsed);

  const renderSidebarBody = (isCollapsed: boolean, isMobile = false) => {
    const bounce = isMobile ? mobileBounce : desktopBounce;
    return (
    <div className="flex h-full flex-col overflow-hidden rounded-[26px] border border-slate-900/[0.08] bg-white/[0.96] shadow-[0_14px_38px_rgba(15,23,42,0.08)] select-none dark:border-white/[0.09] dark:bg-[#141416]/[0.96] dark:shadow-[0_18px_48px_rgba(0,0,0,0.48)]">
      {/* Top Wordmark + Collapse/Close Control */}
      <div
        className={`flex h-16 shrink-0 items-center ${
          isCollapsed ? 'justify-center px-3' : 'justify-between px-5'
        }`}
      >
        {!isCollapsed && (
          <button
            type="button"
            onClick={() => {
              setLogoSmileCount((c) => c + 1);
              handleNavClick('new-prompt');
            }}
            className="group flex items-center gap-2.5 rounded-xl py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70"
          >
            <span
              data-pf-logo-target={!isMobile ? 'true' : undefined}
              className={`inline-flex shrink-0 items-center justify-center ${
                hideLogoMark ? 'opacity-0' : 'opacity-100'
              }`}
            >
              <BrandLogo
                width={38}
                interactive
                glow="normal"
                smileTrigger={logoSmileCount}
                thinking={thinking}
              />
            </span>
            <span className="font-display text-[21px] font-semibold leading-[1.25] tracking-[-0.015em] text-slate-900 whitespace-nowrap dark:text-white/95">
              PromptForge
            </span>
          </button>
        )}

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation drawer"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition-colors duration-150 hover:bg-slate-900/[0.06] hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white/90"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={
              isCollapsed
                ? `Expand sidebar (${toggleSidebarHint})`
                : `Collapse sidebar (${toggleSidebarHint})`
            }
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors duration-150 hover:bg-slate-900/[0.06] hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:text-white/50 dark:hover:bg-white/[0.08] dark:hover:text-white/90"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="h-[18px] w-[18px]" />
            ) : (
              <PanelLeftClose className="h-[18px] w-[18px]" />
            )}
          </button>
        )}
      </div>

      {/* Navigation Sections */}
      <nav
        ref={bounce.scrollRef}
        aria-label="Primary workspace navigation"
        className="flex-1 overflow-y-auto overscroll-contain px-3 py-2"
      >
        <div ref={bounce.contentRef} className="space-y-6">
        {sections.map((section, sectionIdx) => (
          <div key={section.title}>
            {!isCollapsed ? (
              <div className="mb-2 px-3 text-[12px] font-medium uppercase tracking-[0.08em] text-slate-400 dark:text-white/40">
                {section.title}
              </div>
            ) : (
              sectionIdx > 0 && (
                <div className="mx-auto my-3 h-px w-6 bg-slate-900/[0.08] dark:bg-white/[0.08]" />
              )
            )}

            <ul className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.id;

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      title={
                        isCollapsed
                          ? item.locked
                            ? `${item.label} · Sign in required`
                            : item.label
                          : item.locked
                            ? 'Sign in or create an account to access Templates'
                            : undefined
                      }
                      aria-label={
                        isCollapsed
                          ? item.locked
                            ? `${item.label} (locked, sign in required)`
                            : item.label
                          : undefined
                      }
                      aria-current={isActive ? 'page' : undefined}
                      className={`group relative flex w-full items-center rounded-2xl transition-colors duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                        isCollapsed
                          ? 'h-10 justify-center px-0'
                          : 'h-10 justify-between px-3.5'
                      } ${
                        isActive
                          ? 'text-slate-950 font-medium dark:text-white/95 dark:font-normal'
                          : 'text-slate-600 hover:bg-slate-900/[0.045] hover:text-slate-900 dark:text-white/60 dark:hover:bg-white/[0.055] dark:hover:text-white/90'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId={isMobile ? 'pf-sidebar-active-mobile' : 'pf-sidebar-active-desktop'}
                          initial={false}
                          animate={
                            prefersReducedMotion
                              ? undefined
                              : {
                                  scaleX: [0.95, 1.032, 0.988, 1.008, 1],
                                  scaleY: [0.92, 1.06, 0.975, 1.015, 1],
                                }
                          }
                          transition={
                            prefersReducedMotion
                              ? { duration: 0 }
                              : {
                                  layout: SPRING_TAB_BOUNCE,
                                  scaleX: { duration: 0.44, ease: [0.22, 1, 0.36, 1] },
                                  scaleY: { duration: 0.44, ease: [0.22, 1, 0.36, 1] },
                                }
                          }
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded-2xl border border-slate-900/[0.06] bg-slate-900/[0.075] shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-white/[0.09] dark:shadow-none"
                        />
                      )}

                      <span className="relative z-10 flex min-w-0 items-center gap-3">
                        <Icon
                          className={`h-[17px] w-[17px] shrink-0 transition-transform duration-200 ease-out group-hover:scale-105 ${
                            isActive
                              ? 'text-slate-950 dark:text-white/95'
                              : 'text-slate-400 group-hover:text-slate-700 dark:text-white/50 dark:group-hover:text-white/85'
                          }`}
                        />
                        {!isCollapsed && (
                          <span className="truncate text-[14px] whitespace-nowrap">
                            {item.label}
                          </span>
                        )}
                      </span>

                      {!isCollapsed && item.count !== undefined && item.count > 0 && (
                        <span className="relative z-10 ml-2 font-mono text-[11px] tabular-nums text-slate-400 dark:text-white/35">
                          {item.count}
                        </span>
                      )}

                      {!isCollapsed && item.locked && (
                        <Lock
                          aria-hidden="true"
                          className="relative z-10 ml-2 h-3.5 w-3.5 shrink-0 text-slate-400/80 dark:text-white/35"
                        />
                      )}

                      {!isCollapsed && item.chevron && (
                        <ChevronRight className="relative z-10 ml-2 h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ease-out group-hover:translate-x-0.5 group-hover:text-slate-600 dark:text-white/35 dark:group-hover:text-white/60" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        </div>
      </nav>

      {/* Bottom Utility Row + User Card */}
      <div className="shrink-0 border-t border-slate-900/[0.07] p-3 dark:border-white/[0.06]">
        {/* 4 Square Icon Buttons */}
        <div
          className={`mb-3 flex ${
            isCollapsed
              ? 'flex-col items-center gap-2'
              : 'items-center justify-between gap-2 px-0.5'
          }`}
        >
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="Notifications"
            title="Notifications"
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-900/[0.08] bg-slate-900/[0.025] text-slate-600 transition-all duration-150 hover:bg-slate-900/[0.07] hover:text-slate-900 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white/95"
          >
            <Bell className="h-[16px] w-[16px]" />
            {unreadNotifications > 0 && (
              <span
                aria-label={`${unreadNotifications} unread notifications`}
                className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#7c5cff]"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Workspace settings"
            title="Settings"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-900/[0.08] bg-slate-900/[0.025] text-slate-600 transition-all duration-150 hover:bg-slate-900/[0.07] hover:text-slate-900 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white/95"
          >
            <Settings className="h-[16px] w-[16px]" />
          </button>

          <button
            type="button"
            onClick={onOpenSearch}
            aria-label={`Quick search (${quickSearchHint})`}
            title={`Quick search (${quickSearchHint})`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-900/[0.08] bg-slate-900/[0.025] text-slate-600 transition-all duration-150 hover:bg-slate-900/[0.07] hover:text-slate-900 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white/95"
          >
            <Search className="h-[16px] w-[16px]" />
          </button>

          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts and access"
            title="Shortcuts & access"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-900/[0.08] bg-slate-900/[0.025] text-slate-600 transition-all duration-150 hover:bg-slate-900/[0.07] hover:text-slate-900 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white/95"
          >
            <KeyRound className="h-[16px] w-[16px]" />
          </button>
        </div>

        {/* User Card: Signed-in profile OR Guest skeleton + "Generate 5 free prompts" + "Get started" */}
        {user ? (
          <button
            type="button"
            onClick={() => {
              onOpenAccount();
              if (mobileOpen) onCloseMobile();
            }}
            aria-label={`Manage account for ${displayName}`}
            title={`${displayName} · Manage account`}
            className={`flex w-full items-center rounded-2xl transition-colors duration-150 hover:bg-slate-900/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:hover:bg-white/[0.06] ${
              isCollapsed ? 'justify-center p-1.5' : 'gap-3 px-2.5 py-2'
            }`}
          >
            {/* Avatar Ring */}
            <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#4285f4] via-[#7c5cff] to-[#ec4899] p-[1.5px]">
              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white text-[12px] font-medium text-slate-800 dark:bg-[#1c1c1e] dark:text-white/90">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </span>
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-[#141416]"
              />
            </span>

            {!isCollapsed && (
              <div className="min-w-0 flex-1 text-left">
                <div className="truncate text-[13.5px] font-medium text-slate-900 dark:text-white/90">
                  {displayName}
                </div>
                {displayEmail && (
                  <div className="truncate text-[11.5px] text-slate-500 dark:text-white/40">
                    {displayEmail}
                  </div>
                )}
              </div>
            )}
          </button>
        ) : isCollapsed ? (
          <button
            type="button"
            onClick={() => {
              (onOpenGetStarted ?? onOpenAccount)();
              if (mobileOpen) onCloseMobile();
            }}
            aria-label={
              guestRemaining > 0
                ? `Get started — ${guestRemaining} free prompt${guestRemaining === 1 ? '' : 's'} remaining`
                : 'Get started — free prompt limit reached'
            }
            title={
              guestRemaining > 0
                ? `Get started · Generate ${guestRemaining} free prompt${guestRemaining === 1 ? '' : 's'}`
                : 'Get started · 0 free prompts left'
            }
            className="flex w-full items-center justify-center rounded-2xl p-1.5 transition-colors duration-150 hover:bg-slate-900/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:hover:bg-white/[0.06]"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-900/10 bg-slate-200/80 text-slate-400 dark:border-white/[0.14] dark:bg-white/[0.09] dark:text-white/40">
              <svg
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
                className="h-full w-full"
              >
                <circle cx="16" cy="12" r="5" fill="currentColor" />
                <path
                  d="M6.5 27.5c1.1-5.1 4.9-8 9.5-8s8.4 2.9 9.5 8"
                  fill="currentColor"
                />
              </svg>
            </span>
          </button>
        ) : (
          <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-900/[0.07] bg-slate-900/[0.025] p-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
            <div className="flex items-center gap-2.5">
              {/* Skeleton User Avatar Circle */}
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-900/10 bg-slate-200/80 text-slate-400 dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-white/35"
              >
                <svg
                  viewBox="0 0 36 36"
                  fill="none"
                  className="h-full w-full animate-pulse"
                >
                  <circle cx="18" cy="13.5" r="5.5" fill="currentColor" />
                  <path
                    d="M7.5 31c1.3-5.8 5.4-9 10.5-9s9.2 3.2 10.5 9"
                    fill="currentColor"
                  />
                </svg>
              </span>

              <div className="min-w-0 flex-1 text-left">
                <div className="text-[12.5px] font-medium leading-snug tabular-nums text-slate-900 dark:text-white/90">
                  {guestRemaining > 0
                    ? `Generate ${guestRemaining} free prompt${guestRemaining === 1 ? '' : 's'}`
                    : '0 free prompts left'}
                </div>
                <div className="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-white/45">
                  {guestRemaining > 0
                    ? `${guestRemaining} of ${GUEST_FREE_PROMPT_LIMIT} remaining`
                    : 'Create account to continue'}
                </div>
              </div>
            </div>

            {/*
              From Uiverse.io by Masoodaykhan - https://uiverse.io/Masoodaykhan/gentle-fox-8
              MIT License, Copyright (c) nathAd17 (nathan ady), Masoodaykhan (Masood Ahmed Khan)
            */}
            <button
              type="button"
              onClick={() => {
                (onOpenGetStarted ?? onOpenAccount)();
                if (mobileOpen) onCloseMobile();
              }}
              className="pf-jelly-btn pf-promptforge-cta group relative z-10 isolate flex h-9.5 w-full items-center justify-center gap-2 overflow-hidden rounded-full border border-white/25 pl-4 pr-1.5 text-[13px] font-semibold text-white shadow-xl backdrop-blur-md transition-[border-color,box-shadow] duration-300 hover:border-white/40 before:pointer-events-none before:absolute before:top-1/2 before:-left-full before:-z-10 before:aspect-square before:w-full before:-translate-y-1/2 before:rounded-full before:bg-[linear-gradient(125deg,#312e81_0%,#5b21b6_34%,#a21caf_68%,#ec4899_100%)] before:shadow-[inset_0_0_26px_rgba(244,114,182,0.42)] before:transition-all before:duration-700 before:ease-[cubic-bezier(0.22,1,0.36,1)] hover:before:left-0 hover:before:w-full hover:before:scale-150 hover:before:duration-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 motion-reduce:before:transition-none"
            >
              <span className="relative z-10 flex-1 text-center">Get started</span>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 16 19"
                aria-hidden="true"
                className="relative z-10 h-7 w-7 shrink-0 rotate-45 rounded-full border border-white/40 bg-white/95 p-1.5 text-white transition-transform duration-300 ease-linear group-hover:rotate-90 group-hover:border-transparent group-hover:bg-white motion-reduce:transition-none"
              >
                <path
                  className="fill-slate-800 group-hover:fill-slate-900"
                  d="M7 18C7 18.5523 7.44772 19 8 19C8.55228 19 9 18.5523 9 18H7ZM8.70711 0.292893C8.31658 -0.0976311 7.68342 -0.0976311 7.29289 0.292893L0.928932 6.65685C0.538408 7.04738 0.538408 7.68054 0.928932 8.07107C1.31946 8.46159 1.95262 8.46159 2.34315 8.07107L8 2.41421L13.6569 8.07107C14.0474 8.46159 14.6805 8.46159 15.0711 8.07107C15.4616 7.68054 15.4616 7.04738 15.0711 6.65685L8.70711 0.292893ZM9 18L9 1H7L7 18H9Z"
                />
              </svg>
            </button>
          </div>
        )}
      </div>
    </div>
    );
  };

  const easeInOutFlow = [0.4, 0, 0.2, 1] as const;

  const panelWidth = collapsed ? 76 : 272;
  // Outer animated width includes 16px left space + 6px right shadow clearance
  const outerWidth = hidden ? 0 : panelWidth + 22;

  return (
    <>
      {/* Desktop Floating Rounded Sidebar with space on Left, Top, and Bottom */}
      <motion.aside
        data-theme-section="sidebar"
        initial={prefersReducedMotion ? false : { x: -24, opacity: 0 }}
        animate={{
          x: hidden ? -24 : 0,
          opacity: hidden ? 0 : 1,
          width: outerWidth,
        }}
        transition={{
          x: { duration: prefersReducedMotion ? 0 : 0.34, ease: easeInOutFlow },
          opacity: { duration: prefersReducedMotion ? 0 : 0.26, ease: easeInOutFlow },
          width: { duration: prefersReducedMotion ? 0 : 0.34, ease: easeInOutFlow },
        }}
        aria-hidden={hidden || undefined}
        className={`relative z-20 hidden h-screen shrink-0 overflow-hidden md:block ${
          hidden ? 'pointer-events-none' : ''
        }`}
      >
        <div
          className="h-full py-4 pl-4 pr-1.5 transition-[width] duration-300 ease-in-out"
          style={{ width: panelWidth + 22 }}
        >
          {renderSidebarBody(collapsed, false)}
        </div>
      </motion.aside>

      {/* Mobile Floating Slide-Over Drawer */}
      <AnimatePresence>
        {mobileOpen && !hidden && (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: easeInOutFlow }}
              onClick={onCloseMobile}
              aria-hidden="true"
              className="absolute inset-0 bg-slate-950/45 backdrop-blur-xs dark:bg-black/70"
            />
            <motion.aside
              data-theme-section="sidebar"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.28, ease: easeInOutFlow }}
              aria-label="Mobile navigation"
              className="relative z-10 h-full w-[296px] max-w-[88vw] p-3.5"
            >
              {renderSidebarBody(false, true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
