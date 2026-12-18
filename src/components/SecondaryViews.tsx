import React, { useCallback, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Braces,
  Check,
  Copy,
  Pin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  CONSTRAINT_CATEGORIES,
  DEFAULT_PLAYGROUND_TOGGLES,
  PLAYGROUND_CONSTRAINTS,
  type ConstraintCategoryId,
} from '../data/playgroundConstraints';
import {
  DOCS_PATTERNS,
  MODE_LABELS,
  TARGET_LABELS,
} from '../data/uiConfig';
import type {
  HistoryItemDTO,
  ModeKey,
  PlaygroundToggles,
  SavedItemDTO,
  TargetKey,
  TemplateCategory,
  TemplateDTO,
  UpdatePromptMetaRequest,
} from '../types/prompt';
import { formatRelativeTime, formatSavedPercent, toCalibratedMs, useNowTick } from '../utils/time';
import {
  UsageLineChart,
  type UsageBucketPoint,
  type UsageMetricUnit,
  type UsageTimeframe,
} from './UsageLineChart';
import {
  AnimatedNumber,
  ElasticGradientSwitch,
  MOTION_EASE_OUT,
  SPRING_TACTILE,
  SpotlightCard,
} from './MotionPrimitives';
import { gradePromptQuality } from '../utils/promptQuality';
import {
  extractPromptVariables,
  insertVariableIntoPrompt,
  loadSavedPromptOverrides,
  loadStoredVariableValues,
  removeSavedPromptOverride,
  resolvePromptVariables,
  saveSavedPromptOverride,
  saveStoredVariableValues,
} from '../utils/promptVariables';
import { DynamicVariablesPanel, renderLineWithVariables } from './DynamicVariablesPanel';
import { ExportMenuButton } from './ExportMenuButton';
import {
  CollectionFilterBar,
  loadSavedCollections,
  PromptOrganizePopover,
  saveCustomCollection,
  type CollectionFilterValue,
} from './OrganizationControls';
import { getScoreTone } from './PromptQualityPanel';
import { getTemplateTheme, TemplateAnimatedLogo } from './TemplateAnimatedLogo';

interface SavedViewProps {
  items: SavedItemDTO[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenSaved: (item: SavedItemDTO) => void;
  onDeleteSaved: (id: string) => void;
  onUpdateSavedMeta?: (id: string, patch: UpdatePromptMetaRequest) => void;
  onCopy: (text: string, toastMessage?: string) => void;
  onNotify?: (message: string) => void;
  onCreateNew: () => void;
}

export const SavedView: React.FC<SavedViewProps> = ({
  items,
  loading,
  error,
  onRetry,
  onOpenSaved,
  onDeleteSaved,
  onUpdateSavedMeta,
  onCopy,
  onNotify,
  onCreateNew,
}) => {
  const [query, setQuery] = useState('');
  const [activeCollection, setActiveCollection] = useState<CollectionFilterValue>('__all__');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [customFolders, setCustomFolders] = useState<string[]>(() => loadSavedCollections());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openVarCardId, setOpenVarCardId] = useState<string | null>(null);
  const [localPromptOverrides, setLocalPromptOverrides] = useState<Record<string, string>>(() =>
    loadSavedPromptOverrides()
  );
  const [varValues, setVarValues] = useState<Record<string, string>>(() =>
    loadStoredVariableValues()
  );
  const nowMs = useNowTick(30_000);
  const prefersReducedMotion = useReducedMotion();

  const handleVarChange = useCallback((name: string, nextVal: string) => {
    setVarValues((prev) => {
      const updated = { ...prev, [name]: nextVal };
      saveStoredVariableValues(updated);
      return updated;
    });
  }, []);

  const handleClearCardVars = useCallback((varNames: string[]) => {
    setVarValues((prev) => {
      const next = { ...prev };
      for (const name of varNames) {
        delete next[name];
      }
      saveStoredVariableValues(next);
      return next;
    });
  }, []);

  const handleInsertSavedVariable = useCallback(
    (itemId: string, basePrompt: string, varName: string) => {
      const updated = insertVariableIntoPrompt(basePrompt, varName);
      if (updated === basePrompt) {
        onNotify?.(`{{${varName}}} is already in this saved prompt`);
        return;
      }
      setLocalPromptOverrides(saveSavedPromptOverride(itemId, updated));
      onNotify?.(`Added {{${varName}}} placeholder`);
    },
    [onNotify]
  );

  const handleRegisterFolder = useCallback((name: string) => {
    setCustomFolders(saveCustomCollection(name));
  }, []);

  const organizationSummary = useMemo(() => {
    const folderCounts = new Map<string, number>();
    for (const custom of customFolders) {
      folderCounts.set(custom, 0);
    }
    const tagCounts = new Map<string, number>();
    let pinnedCount = 0;

    for (const item of items) {
      if (item.pinned) pinnedCount += 1;
      if (item.folder) {
        folderCounts.set(item.folder, (folderCounts.get(item.folder) ?? 0) + 1);
      }
      if (item.tags) {
        for (const tag of item.tags) {
          tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
        }
      }
    }

    const folders = Array.from(folderCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const allTags = Array.from(tagCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    return {
      pinnedCount,
      folders,
      availableFolderNames: folders.map((f) => f.name),
      allTags,
    };
  }, [items, customFolders]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (activeCollection === '__pinned__' && !item.pinned) return false;
      if (
        activeCollection !== '__all__' &&
        activeCollection !== '__pinned__' &&
        item.folder !== activeCollection
      ) {
        return false;
      }
      if (activeTag) {
        const hasTag = (item.tags ?? []).some(
          (t) => t.toLowerCase() === activeTag.toLowerCase()
        );
        if (!hasTag) return false;
      }
      if (!q) return true;
      const effectivePrompt = localPromptOverrides[item.id] ?? item.prompt;
      return (
        item.title.toLowerCase().includes(q) ||
        effectivePrompt.toLowerCase().includes(q) ||
        (item.folder?.toLowerCase().includes(q) ?? false) ||
        (item.tags?.some((t) => t.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [items, localPromptOverrides, query, activeCollection, activeTag]);

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto w-full max-w-[1000px] pt-6 pb-16"
    >
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[38px] font-medium leading-[1.08] tracking-[-0.02em] text-slate-900 sm:text-[46px] dark:text-white/95">
            Saved prompts
          </h1>
          <p className="mt-1.5 text-[14.5px] text-slate-500 dark:text-white/50">
            Bookmarked high-signal build prompts organized by collection and tags.
          </p>
        </div>

        <div className="relative w-full sm:w-[260px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-white/35" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter saved prompts…"
            aria-label="Filter saved prompts"
            className="h-10 w-full rounded-2xl border border-slate-900/10 bg-white/90 pl-10 pr-4 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-slate-900/25 dark:border-white/10 dark:bg-[#18181b] dark:text-white/90 dark:placeholder:text-white/35 dark:focus:border-white/25"
          />
        </div>
      </div>

      {items.length > 0 && (
        <CollectionFilterBar
          totalCount={items.length}
          pinnedCount={organizationSummary.pinnedCount}
          folders={organizationSummary.folders}
          allTags={organizationSummary.allTags}
          activeCollection={activeCollection}
          onSelectCollection={setActiveCollection}
          activeTag={activeTag}
          onSelectTag={setActiveTag}
          onCreateCollection={handleRegisterFolder}
        />
      )}

      {error ? (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-red-500/25 bg-red-500/[0.07] p-5 text-[13.5px] text-red-800 dark:text-red-200">
          <span className="flex items-center gap-2.5">
            <AlertCircle className="h-4.5 w-4.5 shrink-0 text-red-600 dark:text-red-400" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-500/25 bg-red-500/10 px-3 text-[12.5px] font-medium text-red-800 hover:bg-red-500/20 dark:border-red-400/25 dark:bg-red-500/15 dark:text-red-100 dark:hover:bg-red-500/25"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : loading ? (
        <div className="space-y-4">
          {[0, 1].map((n) => (
            <div
              key={n}
              className="rounded-[22px] border border-slate-900/[0.08] bg-white/85 p-5 dark:border-white/[0.08] dark:bg-[#161618]/85"
            >
              <div className="pf-shimmer-line mb-3 h-4 w-56 rounded-md" />
              <div className="pf-shimmer-line h-16 w-full rounded-xl" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[24px] border border-slate-900/[0.08] bg-white/[0.95] px-6 py-16 text-center shadow-[0_8px_28px_rgba(15,23,42,0.05)] dark:border-white/[0.08] dark:bg-[#161618]/[0.94] dark:shadow-none">
          <p className="max-w-md text-[15px] text-slate-600 dark:text-white/55">
            {query
              ? `No saved prompts matching "${query}".`
              : items.length === 0
                ? 'You have not saved any prompts yet. Click Save on any optimized output to bookmark it here.'
                : activeCollection === '__pinned__'
                  ? 'No pinned saved prompts yet. Click the pin icon on any saved prompt to pin it here.'
                  : activeTag
                    ? `No saved prompts tagged #${activeTag} in this view.`
                    : `No saved prompts in "${activeCollection}" yet.`}
          </p>
          {items.length === 0 && (
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-full border border-slate-900/10 bg-slate-900 px-5 text-[13.5px] font-medium text-white transition-colors hover:bg-slate-800 dark:border-white/10 dark:bg-white/[0.08] dark:text-white/90 dark:hover:bg-white/[0.14]"
            >
              <span>Create new prompt</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const effectivePrompt = localPromptOverrides[item.id] ?? item.prompt;
            const detectedVars = extractPromptVariables(effectivePrompt);
            const resolved = resolvePromptVariables(effectivePrompt, varValues);
            const quality = gradePromptQuality(effectivePrompt, item.target, item.mode);
            const qualityTone = getScoreTone(quality.overall);
            const isVarsOpen = openVarCardId === item.id;

            return (
              <SpotlightCard
                key={item.id}
                as="article"
                hoverLift={true}
                className={`rounded-[22px] border bg-white/[0.96] p-5 shadow-[0_6px_22px_rgba(15,23,42,0.05)] transition-colors hover:border-slate-900/15 dark:bg-[#161618]/[0.95] dark:shadow-none dark:hover:border-white/[0.15] ${
                  item.pinned
                    ? 'border-amber-500/30 dark:border-amber-400/25'
                    : 'border-slate-900/[0.08] dark:border-white/[0.08]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-500 dark:text-white/45">
                      {item.pinned && (
                        <>
                          <span className="font-medium text-amber-600 dark:text-amber-300">
                            Pinned
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {item.folder && (
                        <>
                          <span className="font-medium text-[#5b38e6] dark:text-[#c4b5fd]">
                            {item.folder}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {item.target && (
                        <>
                          <span className="text-slate-700 dark:text-white/75">
                            {TARGET_LABELS[item.target]}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {item.mode && (
                        <>
                          <span>{MODE_LABELS[item.mode]}</span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span className={`font-mono font-medium tabular-nums ${qualityTone.text}`}>
                        {quality.overall}/100
                      </span>
                      <span aria-hidden="true">·</span>
                      {item.tokens && (
                        <>
                          <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400/90">
                            -{formatSavedPercent(item.tokens.savedPercent)}%
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>{formatRelativeTime(item.createdAt, nowMs)}</span>
                      {item.tags && item.tags.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-500 dark:text-white/50">
                            {item.tags.map((t) => `#${t}`).join(' ')}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="font-display mt-1.5 text-[20px] font-semibold leading-[1.2] tracking-[-0.01em] text-slate-900 dark:text-white/95">
                      {item.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenSaved({ ...item, prompt: effectivePrompt })}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-900/10 bg-slate-900/[0.05] px-3 text-[12.5px] font-medium text-slate-900 whitespace-nowrap transition-colors hover:bg-slate-900/[0.1] dark:border-white/10 dark:bg-white/[0.06] dark:text-white/90 dark:hover:bg-white/[0.12]"
                    >
                      <span>Open</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setOpenVarCardId((curr) => (curr === item.id ? null : item.id))
                      }
                      aria-expanded={isVarsOpen}
                      title="Fill or insert dynamic {{variables}}"
                      className={`inline-flex h-9 items-center gap-1 rounded-xl border px-2.5 text-[12px] font-medium transition-colors ${
                        isVarsOpen || detectedVars.length > 0
                          ? 'border-[#7c5cff]/35 bg-[#7c5cff]/[0.09] text-[#5b38e6] hover:bg-[#7c5cff]/[0.15] dark:border-[#7c5cff]/40 dark:bg-[#7c5cff]/[0.15] dark:text-[#d0c1ff]'
                          : 'border-slate-900/10 bg-slate-900/[0.03] text-slate-600 hover:bg-slate-900/[0.08] hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/65 dark:hover:bg-white/[0.09] dark:hover:text-white'
                      }`}
                    >
                      <Braces className="h-3.5 w-3.5" />
                      <span>
                        {detectedVars.length > 0
                          ? `${resolved.filledCount}/${detectedVars.length}`
                          : 'Vars'}
                      </span>
                    </button>

                    <ExportMenuButton
                      variant="button"
                      align="right"
                      direction="down"
                      payload={{
                        title: item.title,
                        idea: item.title,
                        prompt: resolved.resolved,
                        target: item.target,
                        mode: item.mode,
                        tokens: item.tokens,
                        folder: item.folder,
                        tags: item.tags,
                      }}
                      onCopyFormatted={(text, toastMsg) => onCopy(text, toastMsg)}
                      onNotify={onNotify}
                    />

                    <button
                      type="button"
                      onClick={() => {
                        const toastMsg =
                          resolved.filledCount > 0
                            ? `Copied with ${resolved.filledCount} ${
                                resolved.filledCount === 1 ? 'variable' : 'variables'
                              } filled`
                            : undefined;
                        onCopy(resolved.resolved, toastMsg);
                        setCopiedId(item.id);
                        window.setTimeout(
                          () => setCopiedId((prev) => (prev === item.id ? null : prev)),
                          1600
                        );
                      }}
                      aria-label="Copy saved prompt"
                      title={
                        resolved.filledCount > 0
                          ? `Copy with ${resolved.filledCount} filled variables`
                          : 'Copy prompt'
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-900/10 bg-slate-900/[0.03] text-slate-600 transition-colors hover:bg-slate-900/[0.08] hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/65 dark:hover:bg-white/[0.09] dark:hover:text-white"
                    >
                      {copiedId === item.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>

                    {onUpdateSavedMeta && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSavedMeta(item.id, { pinned: !item.pinned })
                          }
                          aria-label={item.pinned ? 'Unpin saved prompt' : 'Pin saved prompt'}
                          aria-pressed={Boolean(item.pinned)}
                          title={item.pinned ? 'Pinned' : 'Pin to top'}
                          className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                            item.pinned
                              ? 'border-amber-500/35 bg-amber-500/12 text-amber-600 dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-300'
                              : 'border-slate-900/10 bg-slate-900/[0.03] text-slate-500 hover:bg-slate-900/[0.08] hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/55 dark:hover:bg-white/[0.09] dark:hover:text-white'
                          }`}
                        >
                          <Pin className={`h-3.5 w-3.5 ${item.pinned ? 'fill-current' : ''}`} />
                        </button>

                        <PromptOrganizePopover
                          variant="icon"
                          pinned={item.pinned}
                          folder={item.folder}
                          tags={item.tags}
                          availableFolders={organizationSummary.availableFolderNames}
                          onRegisterFolder={handleRegisterFolder}
                          onUpdateMeta={(patch) => onUpdateSavedMeta(item.id, patch)}
                        />
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setLocalPromptOverrides(removeSavedPromptOverride(item.id));
                        onDeleteSaved(item.id);
                      }}
                      aria-label="Remove saved prompt"
                      title="Remove saved prompt"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-900/10 bg-slate-900/[0.03] text-slate-500 transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/45 dark:hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <AnimatePresence initial={false}>
                  {isVarsOpen && (
                    <DynamicVariablesPanel
                      compact
                      detectedVariables={detectedVars}
                      values={varValues}
                      onChangeValue={handleVarChange}
                      onClearValues={() => handleClearCardVars(detectedVars)}
                      onInsertVariable={(varName) =>
                        handleInsertSavedVariable(item.id, effectivePrompt, varName)
                      }
                      onClose={() => setOpenVarCardId(null)}
                    />
                  )}
                </AnimatePresence>

                <pre className="mt-4 max-h-[160px] overflow-hidden rounded-2xl border border-slate-900/[0.07] bg-slate-50 px-4 py-3 font-mono text-[12.5px] leading-relaxed text-slate-700 whitespace-pre-wrap dark:border-white/[0.06] dark:bg-[#111113] dark:text-white/65">
                  {effectivePrompt.split('\n').map((line, lineIdx) => (
                    <span key={lineIdx} className="block">
                      {renderLineWithVariables(line, varValues, () => setOpenVarCardId(item.id))}
                    </span>
                  ))}
                </pre>
              </SpotlightCard>
            );
          })}
        </div>
      )}
    </motion.div>
  );
};

interface TemplatesGalleryViewProps {
  templates: TemplateDTO[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onSelectTemplate: (template: TemplateDTO) => void;
}

const TEMPLATE_CATEGORY_TABS: ReadonlyArray<{
  value: 'all' | TemplateCategory;
  label: string;
}> = [
  { value: 'all', label: 'All' },
  { value: 'food', label: 'Food' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'drinks', label: 'Drinks' },
  { value: 'fashion', label: 'Fashion' },
  { value: 'portfolio', label: 'Portfolio' },
  { value: 'tech', label: 'Tech' },
  { value: 'hospitality', label: 'Travel & Stays' },
  { value: 'wellness', label: 'Wellness' },
  { value: 'creative', label: 'Creative' },
];

export const TemplatesGalleryView: React.FC<TemplatesGalleryViewProps> = ({
  templates,
  loading,
  error,
  onRetry,
  onSelectTemplate,
}) => {
  const [filter, setFilter] = useState<'all' | TemplateCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredTemplateId, setHoveredTemplateId] = useState<string | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: templates.length };
    for (const tpl of templates) {
      counts[tpl.category] = (counts[tpl.category] ?? 0) + 1;
    }
    return counts;
  }, [templates]);

  const visible = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (filter !== 'all' && tpl.category !== filter) return false;
      if (!q) return true;
      return (
        tpl.title.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q)
      );
    });
  }, [templates, filter, searchQuery]);

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto w-full max-w-[1000px] pt-6 pb-16"
    >
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[38px] font-medium leading-[1.08] tracking-[-0.02em] text-slate-900 sm:text-[46px] dark:text-white/95">
            Prompt templates
          </h1>
          <p className="mt-1.5 text-[14.5px] text-slate-500 dark:text-white/50">
            Curated blueprints across food, dining, drinks, fashion, portfolio, tech, and lifestyle.
          </p>
        </div>

        <div className="relative w-full sm:w-[250px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-white/35" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search templates…"
            aria-label="Search templates"
            className="h-10 w-full rounded-2xl border border-slate-900/10 bg-white/85 pl-10 pr-4 text-[13.5px] text-slate-900 placeholder:text-slate-400 backdrop-blur-md outline-none transition-colors focus:border-slate-900/25 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/90 dark:placeholder:text-white/35 dark:focus:border-white/25"
          />
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Filter templates by category"
        className="mb-7 flex flex-wrap items-center gap-1.5"
      >
        {TEMPLATE_CATEGORY_TABS.map((cat) => {
          const active = filter === cat.value;
          const count = categoryCounts[cat.value] ?? 0;
          return (
            <button
              key={cat.value}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => setFilter(cat.value)}
              className={`relative inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                active
                  ? 'font-medium text-white dark:text-white'
                  : 'border border-slate-900/[0.07] bg-white/75 text-slate-600 backdrop-blur-md hover:bg-white hover:text-slate-950 dark:border-white/[0.06] dark:bg-white/[0.035] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white/92'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="pf-template-filter-pill"
                  transition={prefersReducedMotion ? { duration: 0 } : SPRING_TACTILE}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-slate-900 shadow-xs dark:bg-white/[0.15]"
                />
              )}
              <span className="relative z-10">{cat.label}</span>
              {count > 0 && (
                <span
                  className={`relative z-10 font-mono text-[11px] tabular-nums ${
                    active ? 'text-white/75' : 'text-slate-400 dark:text-white/35'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error ? (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-red-500/25 bg-red-500/[0.07] p-5 text-[13.5px] text-red-800 dark:text-red-200">
          <span className="flex items-center gap-2.5">
            <AlertCircle className="h-4.5 w-4.5 shrink-0 text-red-600 dark:text-red-400" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-500/25 bg-red-500/10 px-3 text-[12.5px] font-medium text-red-800 hover:bg-red-500/20 dark:border-red-400/25 dark:bg-red-500/15 dark:text-red-100 dark:hover:bg-red-500/25"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className="pf-frost-card h-[196px] rounded-[26px] p-6"
            >
              <div className="pf-shimmer-line mb-5 h-13 w-13 rounded-2xl" />
              <div className="pf-shimmer-line mb-2.5 h-6 w-40 rounded-md" />
              <div className="pf-shimmer-line mb-1.5 h-3.5 w-full rounded-md" />
              <div className="pf-shimmer-line h-3.5 w-4/5 rounded-md" />
            </div>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="pf-frost-card rounded-[26px] px-6 py-16 text-center text-[14.5px] text-slate-600 dark:text-white/55">
          No templates match “{searchQuery}”.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((tpl, idx) => {
            const isHovered = hoveredTemplateId === tpl.id;
            const theme = getTemplateTheme(tpl.iconKey, tpl.category);
            return (
              <motion.div
                key={tpl.id}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: {
                    duration: 0.28,
                    delay: Math.min(idx * 0.03, 0.24),
                    ease: MOTION_EASE_OUT,
                  },
                }}
                whileHover={prefersReducedMotion ? undefined : { y: -3 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
                className="flex"
              >
                <button
                  type="button"
                  onClick={() => onSelectTemplate(tpl)}
                  onMouseEnter={() => setHoveredTemplateId(tpl.id)}
                  onMouseLeave={() =>
                    setHoveredTemplateId((curr) => (curr === tpl.id ? null : curr))
                  }
                  onFocus={() => setHoveredTemplateId(tpl.id)}
                  onBlur={() =>
                    setHoveredTemplateId((curr) => (curr === tpl.id ? null : curr))
                  }
                  className="pf-frost-card group relative flex w-full flex-col justify-between overflow-hidden rounded-[26px] p-6 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70"
                >
                  {/* Soft category-tinted frosted mist blooming gently behind the emblem on hover */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -left-10 -top-10 h-44 w-44 rounded-full blur-3xl transition-opacity duration-500 ease-out"
                    style={{
                      background: theme.glowRgbaDark,
                      opacity: isHovered ? 0.88 : 0.22,
                    }}
                  />

                  <div className="relative z-10 flex flex-col">
                    <TemplateAnimatedLogo
                      iconKey={tpl.iconKey}
                      category={tpl.category}
                      hovered={isHovered}
                    />

                    <h2 className="font-display mt-5 text-[24px] font-semibold leading-[1.14] tracking-[-0.015em] text-slate-900 dark:text-white/95">
                      {tpl.title}
                    </h2>

                    <p className="mt-2.5 text-[13.5px] leading-[1.62] text-slate-600 dark:text-white/58">
                      {tpl.description}
                    </p>
                  </div>
                </button>
              </motion.div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
};

interface PlaygroundControlsBarProps {
  toggles: PlaygroundToggles;
  onChange: (next: PlaygroundToggles) => void;
  target: TargetKey;
  mode: ModeKey;
}

export const PlaygroundControlsBar: React.FC<PlaygroundControlsBarProps> = ({
  toggles,
  onChange,
  target,
  mode,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [activeCategory, setActiveCategory] = useState<'all' | ConstraintCategoryId>('all');

  const totalActiveCount = useMemo(
    () => PLAYGROUND_CONSTRAINTS.filter((item) => toggles[item.key]).length,
    [toggles]
  );

  const visibleGroups = useMemo(() => {
    const categories =
      activeCategory === 'all'
        ? CONSTRAINT_CATEGORIES
        : CONSTRAINT_CATEGORIES.filter((cat) => cat.id === activeCategory);

    return categories.map((cat) => {
      const items = PLAYGROUND_CONSTRAINTS.filter((item) => item.category === cat.id);
      const includedCount = items.filter((item) => toggles[item.key]).length;
      return { ...cat, items, includedCount };
    });
  }, [activeCategory, toggles]);

  const visibleItems = useMemo(
    () => visibleGroups.flatMap((g) => g.items),
    [visibleGroups]
  );

  const allVisibleIncluded = useMemo(
    () => visibleItems.length > 0 && visibleItems.every((item) => toggles[item.key]),
    [toggles, visibleItems]
  );

  const isDefaultState = useMemo(
    () =>
      PLAYGROUND_CONSTRAINTS.every(
        (item) => toggles[item.key] === DEFAULT_PLAYGROUND_TOGGLES[item.key]
      ),
    [toggles]
  );

  const handleToggleVisibleAll = () => {
    const nextValue = !allVisibleIncluded;
    const next: PlaygroundToggles = { ...toggles };
    for (const item of visibleItems) {
      next[item.key] = nextValue;
    }
    onChange(next);
  };

  const handleResetDefaults = () => {
    onChange({ ...DEFAULT_PLAYGROUND_TOGGLES });
  };

  return (
    <SpotlightCard
      hoverLift={false}
      className="w-full max-w-[1000px] rounded-[24px] border border-slate-900/[0.08] bg-white/[0.96] p-5 shadow-[0_8px_28px_rgba(15,23,42,0.05)] dark:border-white/[0.08] dark:bg-[#161618]/[0.95] dark:shadow-none"
    >
      {/* Top Header: Title, Live Included Counter, Bulk Actions & Target/Mode Metadata */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-[13.5px] font-medium text-slate-900 dark:text-white/90">
          <SlidersHorizontal className="h-4 w-4 text-[#6d4aff] dark:text-[#7c5cff]" />
          <span>Constraint switches</span>
          <span className="font-mono text-[11.5px] tabular-nums text-slate-400 dark:text-white/40">
            {totalActiveCount}/{PLAYGROUND_CONSTRAINTS.length} included
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-[12px]">
            <button
              type="button"
              onClick={handleToggleVisibleAll}
              className="whitespace-nowrap font-medium text-slate-600 transition-colors hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 rounded-md px-1.5 py-0.5 dark:text-white/55 dark:hover:text-white"
            >
              {allVisibleIncluded ? 'Exclude shown' : 'Include shown'}
            </button>
            {!isDefaultState && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-white/20">
                  ·
                </span>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="whitespace-nowrap font-medium text-[#6d4aff] transition-colors hover:text-[#5835f2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 rounded-md px-1.5 py-0.5 dark:text-[#a890ff] dark:hover:text-[#c7b6ff]"
                >
                  Reset defaults
                </button>
              </>
            )}
          </div>

          <span
            aria-hidden="true"
            className="hidden h-3.5 w-px bg-slate-900/10 sm:inline-block dark:bg-white/10"
          />

          <span className="font-mono text-[12px] text-slate-500 dark:text-white/45">
            {TARGET_LABELS[target]} · {MODE_LABELS[mode]}
          </span>
        </div>
      </div>

      {/* Interactive Category Filter Tabs */}
      <div
        role="tablist"
        aria-label="Constraint categories"
        className="mt-3.5 flex flex-wrap items-center gap-1.5 border-b border-slate-900/[0.07] pb-3.5 dark:border-white/[0.07]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeCategory === 'all'}
          onClick={() => setActiveCategory('all')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
            activeCategory === 'all'
              ? 'bg-slate-900 text-white dark:bg-[#7c5cff]'
              : 'bg-slate-900/[0.04] text-slate-600 hover:bg-slate-900/[0.08] hover:text-slate-950 dark:bg-white/[0.04] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white'
          }`}
        >
          <span>All</span>
          <span
            className={`font-mono text-[10.5px] tabular-nums ${
              activeCategory === 'all' ? 'text-white/75' : 'text-slate-400 dark:text-white/35'
            }`}
          >
            {totalActiveCount}/{PLAYGROUND_CONSTRAINTS.length}
          </span>
        </button>

        {CONSTRAINT_CATEGORIES.map((cat) => {
          const active = activeCategory === cat.id;
          const catItems = PLAYGROUND_CONSTRAINTS.filter((i) => i.category === cat.id);
          const catActive = catItems.filter((i) => toggles[i.key]).length;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveCategory(cat.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                active
                  ? 'bg-slate-900 text-white dark:bg-[#7c5cff]'
                  : 'bg-slate-900/[0.04] text-slate-600 hover:bg-slate-900/[0.08] hover:text-slate-950 dark:bg-white/[0.04] dark:text-white/60 dark:hover:bg-white/[0.08] dark:hover:text-white'
              }`}
            >
              <span>{cat.label}</span>
              <span
                className={`font-mono text-[10.5px] tabular-nums ${
                  active ? 'text-white/75' : 'text-slate-400 dark:text-white/35'
                }`}
              >
                {catActive}/{catItems.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Categorized Constraint Blocks with Uiverse.io Javierrocadev/soft-tiger-98 Include/Exclude Switch */}
      <div className="mt-4 space-y-5">
        {visibleGroups.map((group) => (
          <div key={group.id}>
            <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <h3 className="text-[12.5px] font-semibold tracking-[-0.01em] text-slate-800 dark:text-white/85">
                  {group.label}
                </h3>
                <span className="text-[11.5px] text-slate-400 dark:text-white/38">
                  {group.tagline}
                </span>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-white/38">
                {group.includedCount}/{group.items.length} active
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {group.items.map((item) => {
                const active = toggles[item.key];
                return (
                  <label
                    key={item.key}
                    className={`group relative flex cursor-pointer select-none items-center justify-between gap-3 rounded-2xl border p-3 text-left transition-colors duration-200 ${
                      active
                        ? 'border-emerald-500/35 bg-emerald-500/[0.06] text-slate-950 shadow-[0_6px_18px_rgba(16,185,129,0.07)] dark:border-emerald-400/30 dark:bg-emerald-500/[0.09] dark:text-white dark:shadow-none'
                        : 'border-slate-900/[0.08] bg-slate-900/[0.02] text-slate-600 hover:border-rose-400/35 hover:text-slate-900 dark:border-white/[0.08] dark:bg-white/[0.02] dark:text-white/55 dark:hover:border-rose-400/30 dark:hover:text-white/80'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => onChange({ ...toggles, [item.key]: !active })}
                      aria-label={`${item.label}: ${active ? 'included' : 'excluded'}`}
                      className="peer sr-only"
                    />

                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium leading-snug">
                        {item.label}
                      </span>
                      <span className="mt-0.5 block line-clamp-1 text-[11.5px] text-slate-500 dark:text-white/45">
                        {item.desc}
                      </span>
                      <span
                        className={`mt-1 inline-block font-mono text-[10px] tracking-[0.02em] ${
                          active
                            ? 'text-emerald-700 dark:text-emerald-300/90'
                            : 'text-rose-600/80 dark:text-rose-300/75'
                        }`}
                      >
                        {active ? 'Included' : 'Excluded'}
                      </span>
                    </div>

                    {/* Uiverse.io by Javierrocadev (soft-tiger-98): Rose-400 <-> Emerald-500 ring,
                        inner white disk shrinks to scale-75 on hover and spins -rotate-180 <-> rotate-0 over 500ms */}
                    <div
                      aria-hidden="true"
                      className={`relative h-10 w-10 shrink-0 rounded-full shadow-md outline-none ring-0 transition-colors duration-300 peer-focus-visible:ring-2 peer-focus-visible:ring-[#7c5cff]/75 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-white dark:peer-focus-visible:ring-offset-[#161618] ${
                        active ? 'bg-emerald-500' : 'bg-rose-400'
                      }`}
                    >
                      <span
                        className={`absolute top-1 left-1 flex h-8 w-8 items-center justify-center rounded-full bg-gray-50 shadow-xs transition-transform ${
                          prefersReducedMotion ? 'duration-0' : 'duration-500'
                        } ${
                          active
                            ? 'rotate-0 text-emerald-600'
                            : '-rotate-180 text-rose-500'
                        } ${
                          prefersReducedMotion
                            ? ''
                            : 'group-hover:scale-75 group-active:scale-70'
                        }`}
                      >
                        {active ? (
                          <Check className="h-4 w-4 stroke-[2.8]" />
                        ) : (
                          <X className="h-4 w-4 stroke-[2.8]" />
                        )}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </SpotlightCard>
  );
};

interface UsageViewProps {
  history: HistoryItemDTO[];
  savedCount: number;
  savedItems?: SavedItemDTO[];
  onLoadItem: (item: HistoryItemDTO) => void;
}

interface UsageEventSample {
  ts: number;
  outputTokens: number;
  savedPercent: number;
}

function formatHourShort(hour: number): string {
  if (hour === 0) return '12a';
  if (hour < 12) return `${hour}a`;
  if (hour === 12) return '12p';
  return `${hour - 12}p`;
}

function formatHourRange(hour: number): string {
  const fmt = (h: number) => {
    const normalized = ((h % 24) + 24) % 24;
    const suffix = normalized < 12 ? 'AM' : 'PM';
    const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
    return `${h12}:00 ${suffix}`;
  };
  return `${fmt(hour)} – ${fmt(hour + 1)}`;
}

export const UsageView: React.FC<UsageViewProps> = ({
  history,
  savedCount,
  savedItems,
  onLoadItem,
}) => {
  const nowMs = useNowTick(30_000);
  const prefersReducedMotion = useReducedMotion();
  const [timeframe, setTimeframe] = useState<UsageTimeframe>('daily');
  const [unit, setUnit] = useState<UsageMetricUnit>('runs');

  // Flatten initial generations AND follow-up refinement turns into individual usage events
  const allUsageEvents = useMemo<UsageEventSample[]>(() => {
    const events: UsageEventSample[] = [];
    for (const item of history) {
      if (item.turns && item.turns.length > 0) {
        for (const turn of item.turns) {
          const ts = toCalibratedMs(turn.createdAt);
          if (!Number.isNaN(ts)) {
            events.push({
              ts,
              outputTokens: turn.tokens.output,
              savedPercent: turn.tokens.savedPercent,
            });
          }
        }
      } else {
        const ts = toCalibratedMs(item.createdAt);
        if (!Number.isNaN(ts)) {
          events.push({
            ts,
            outputTokens: item.tokens.output,
            savedPercent: item.tokens.savedPercent,
          });
        }
      }
    }
    return events;
  }, [history]);

  const { points, periodLabel, stats } = useMemo(() => {
    const nowDate = new Date(nowMs);
    const year = nowDate.getFullYear();
    const month = nowDate.getMonth();
    const todayDate = nowDate.getDate();
    const currentHour = nowDate.getHours();

    const shortMonth = nowDate.toLocaleDateString(undefined, { month: 'short' });
    const fullMonth = nowDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const todayLabel = nowDate.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    const isInPeriod = (ts: number): boolean => {
      const d = new Date(ts);
      if (timeframe === 'daily') {
        return d.getFullYear() === year && d.getMonth() === month && d.getDate() === todayDate;
      }
      return d.getFullYear() === year && d.getMonth() === month;
    };

    const scopedEvents = allUsageEvents.filter((ev) => isInPeriod(ev.ts));

    let chartPoints: UsageBucketPoint[];

    if (timeframe === 'daily') {
      const hourAccum = Array.from({ length: 24 }, () => ({
        runs: 0,
        tokens: 0,
        savedSum: 0,
      }));

      for (const ev of scopedEvents) {
        const h = new Date(ev.ts).getHours();
        hourAccum[h].runs += 1;
        hourAccum[h].tokens += ev.outputTokens;
        hourAccum[h].savedSum += ev.savedPercent;
      }

      chartPoints = hourAccum.map((acc, hour) => ({
        key: `h-${hour}`,
        shortLabel: formatHourShort(hour),
        fullLabel: formatHourRange(hour),
        runs: acc.runs,
        tokens: acc.tokens,
        avgSavedPct: acc.runs > 0 ? Math.round((acc.savedSum / acc.runs) * 10) / 10 : 0,
        isCurrent: hour === currentHour,
      }));
    } else {
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const dayAccum = Array.from({ length: daysInMonth }, () => ({
        runs: 0,
        tokens: 0,
        savedSum: 0,
      }));

      for (const ev of scopedEvents) {
        const dayIdx = new Date(ev.ts).getDate() - 1;
        if (dayIdx >= 0 && dayIdx < daysInMonth) {
          dayAccum[dayIdx].runs += 1;
          dayAccum[dayIdx].tokens += ev.outputTokens;
          dayAccum[dayIdx].savedSum += ev.savedPercent;
        }
      }

      chartPoints = dayAccum.map((acc, idx) => {
        const dayNum = idx + 1;
        return {
          key: `d-${dayNum}`,
          shortLabel: `${shortMonth} ${dayNum}`,
          fullLabel: `${shortMonth} ${dayNum}, ${year}`,
          runs: acc.runs,
          tokens: acc.tokens,
          avgSavedPct: acc.runs > 0 ? Math.round((acc.savedSum / acc.runs) * 10) / 10 : 0,
          isCurrent: dayNum === todayDate,
        };
      });
    }

    const totalRuns = scopedEvents.length;
    const totalOutputTokens = scopedEvents.reduce((sum, ev) => sum + ev.outputTokens, 0);
    const avgSavedPct =
      totalRuns > 0
        ? Math.round(
            (scopedEvents.reduce((sum, ev) => sum + ev.savedPercent, 0) / totalRuns) * 10
          ) / 10
        : 0;

    const scopedSavedCount = savedItems
      ? savedItems.filter((item) => {
          const ts = toCalibratedMs(item.createdAt);
          return !Number.isNaN(ts) && isInPeriod(ts);
        }).length
      : savedCount;

    return {
      points: chartPoints,
      periodLabel: timeframe === 'daily' ? `Today · ${todayLabel}` : fullMonth,
      stats: {
        totalRuns,
        totalOutputTokens,
        avgSavedPct,
        scopedSavedCount,
      },
    };
  }, [allUsageEvents, savedItems, savedCount, timeframe, nowMs]);

  const periodNoun = timeframe === 'daily' ? 'today' : 'this month';

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto w-full max-w-[1000px] pt-6 pb-16"
    >
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[38px] font-medium leading-[1.08] tracking-[-0.02em] text-slate-900 sm:text-[46px] dark:text-white/95">
            Usage & token efficiency
          </h1>
          <p className="mt-1.5 text-[14.5px] text-slate-500 dark:text-white/50">
            Track your daily hourly peaks and monthly PromptForge activity.
          </p>
        </div>

        <ElasticGradientSwitch
          ariaLabel="Usage timeframe"
          value={timeframe}
          onChange={setTimeframe}
          options={
            [
              { value: 'daily', label: 'Daily' },
              { value: 'monthly', label: 'Monthly' },
            ] as const
          }
        />
      </div>

      {/* Synchronized 4-field display strip matching Daily / Monthly selection */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Prompts forged',
            node: <AnimatedNumber value={stats.totalRuns} />,
            unit: `runs ${periodNoun}`,
          },
          {
            label: 'Output tokens',
            node: <AnimatedNumber value={stats.totalOutputTokens} formatLocale />,
            unit: `compiled ${periodNoun}`,
          },
          {
            label: 'Avg compression',
            node: (
              <AnimatedNumber
                value={stats.avgSavedPct}
                decimals={1}
                prefix="-"
                suffix="%"
              />
            ),
            unit: 'vs naive baseline',
          },
          {
            label: 'Saved library',
            node: <AnimatedNumber value={stats.scopedSavedCount} />,
            unit:
              savedCount > stats.scopedSavedCount
                ? `bookmarked ${periodNoun} · ${savedCount} total`
                : `bookmarked ${periodNoun}`,
          },
        ].map((metric) => (
          <SpotlightCard
            key={metric.label}
            className="rounded-[20px] border border-slate-900/[0.08] bg-white/[0.96] p-5 shadow-[0_6px_22px_rgba(15,23,42,0.05)] transition-colors hover:border-slate-900/15 dark:border-white/[0.08] dark:bg-[#161618]/[0.95] dark:shadow-none dark:hover:border-white/[0.15]"
          >
            <div className="text-[12.5px] text-slate-500 dark:text-white/45">{metric.label}</div>
            <div className="mt-2 font-mono text-[26px] font-medium tracking-tight tabular-nums text-slate-900 dark:text-white/95">
              {metric.node}
            </div>
            <div className="mt-1 text-[12px] text-slate-400 dark:text-white/35">{metric.unit}</div>
          </SpotlightCard>
        ))}
      </div>

      {/* Interactive Daily (hourly peaks) & Monthly line graph */}
      <UsageLineChart
        timeframe={timeframe}
        unit={unit}
        onUnitChange={setUnit}
        points={points}
        periodLabel={periodLabel}
      />

      <div className="overflow-hidden rounded-[22px] border border-slate-900/[0.08] bg-white/[0.96] shadow-[0_6px_22px_rgba(15,23,42,0.05)] dark:border-white/[0.08] dark:bg-[#161618]/[0.95] dark:shadow-none">
        <h2 className="font-display border-b border-slate-900/[0.08] px-5 py-3.5 text-[20px] font-semibold tracking-[-0.01em] text-slate-900 dark:border-white/[0.08] dark:text-white/92">
          Recent optimization runs
        </h2>
        {history.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13.5px] text-slate-500 dark:text-white/45">
            Run your first prompt optimization to populate usage metrics.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-slate-900/[0.07] text-[12px] text-slate-500 dark:border-white/[0.06] dark:text-white/40">
                  <th className="px-5 py-3 font-medium">Idea</th>
                  <th className="px-4 py-3 font-medium">Target</th>
                  <th className="px-4 py-3 font-medium text-right">Output</th>
                  <th className="px-4 py-3 font-medium text-right">Saved</th>
                  <th className="px-5 py-3 font-medium text-right">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.05]">
                {history.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => onLoadItem(item)}
                    className="cursor-pointer transition-colors hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.04]"
                  >
                    <td className="max-w-[340px] truncate px-5 py-3.5 text-slate-900 dark:text-white/85">
                      {item.idea}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap dark:text-white/55">
                      {TARGET_LABELS[item.target]} · {MODE_LABELS[item.mode]}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-white/75">
                      {item.tokens.output}t
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      -{formatSavedPercent(item.tokens.savedPercent)}%
                    </td>
                    <td className="px-5 py-3.5 text-right text-slate-500 whitespace-nowrap dark:text-white/40">
                      {formatRelativeTime(item.createdAt, nowMs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </motion.div>
  );
};

interface DocsViewProps {
  onCopy: (text: string) => void;
}

export const DocsView: React.FC<DocsViewProps> = ({ onCopy }) => {
  const prefersReducedMotion = useReducedMotion();
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto w-full max-w-[1000px] pt-6 pb-16"
    >
      <div className="mb-8">
        <h1 className="font-display text-[38px] font-medium leading-[1.08] tracking-[-0.02em] text-slate-900 sm:text-[46px] dark:text-white/95">
          Token-efficient prompt guide
        </h1>
        <p className="mt-1.5 text-[14.5px] text-slate-500 dark:text-white/50">
          Three structural patterns PromptForge enforces to eliminate token bloat without losing build fidelity.
        </p>
      </div>

      <div className="space-y-4">
        {DOCS_PATTERNS.map((pattern, idx) => (
          <section
            key={pattern.title}
            className="rounded-[22px] border border-slate-900/[0.08] bg-white/[0.96] p-6 shadow-[0_6px_22px_rgba(15,23,42,0.05)] dark:border-white/[0.08] dark:bg-[#161618]/[0.95] dark:shadow-none"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-[22px] font-semibold leading-[1.2] tracking-[-0.01em] text-slate-900 dark:text-white/95">
                0{idx + 1}. {pattern.title}
              </h2>
              <span className="font-mono text-[12px] tabular-nums text-emerald-700 dark:text-emerald-400/90">
                {pattern.tokensSaved}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-900/[0.07] bg-slate-50 p-4 dark:border-white/[0.06] dark:bg-[#111113]">
                <div className="mb-2 text-[11.5px] font-medium text-slate-500 dark:text-white/40">
                  Verbose draft
                </div>
                <p className="text-[13px] leading-relaxed text-slate-600 dark:text-white/55">
                  {pattern.before}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-900/[0.1] bg-slate-100/80 p-4 dark:border-white/[0.1] dark:bg-[#19191e]">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11.5px] font-medium text-slate-700 dark:text-white/65">
                    Optimized clause
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onCopy(pattern.after);
                      setCopiedIdx(idx);
                      window.setTimeout(() => setCopiedIdx(null), 1500);
                    }}
                    className="inline-flex items-center gap-1 text-[11.5px] text-slate-600 transition-colors hover:text-slate-950 dark:text-white/55 dark:hover:text-white"
                  >
                    {copiedIdx === idx ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <code className="block font-mono text-[12.5px] leading-relaxed text-slate-900 dark:text-white/90">
                  {pattern.after}
                </code>
              </div>
            </div>
          </section>
        ))}
      </div>
    </motion.div>
  );
};
