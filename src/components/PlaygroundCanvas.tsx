import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  GitBranch,
  GripVertical,
  ImagePlus,
  Layers,
  LayoutGrid,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  PanelRightClose,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  CANVAS_BLOCK_BY_ID,
  CANVAS_BLOCK_CATALOG,
  CANVAS_BLOCK_CATEGORIES,
  CATEGORY_MAP,
  CONNECTION_LABELS,
  type CanvasBlockCategoryId,
  type CanvasBlockDefinition,
  type ConnectionLabel,
} from '../data/canvasBlocks';
import { MODE_LABELS, MODE_OPTIONS, TARGET_LABELS, TARGET_OPTIONS } from '../data/uiConfig';
import { useGeneratePrompt } from '../hooks/useGeneratePrompt';
import { useSmoothFlowScroll } from '../hooks/useSmoothFlowScroll';
import { api, ApiError } from '../lib/api';
import type {
  AnalyzeImageResponse,
  ArrangeCanvasStageDTO,
  CanvasArchitectureDTO,
  ContextAttachment,
  GeneratePromptResponse,
  ModeKey,
  SuggestBlocksResponse,
  TargetKey,
} from '../types/prompt';
import {
  extractImageFromDataTransfer,
  prepareImageForAnalysis,
  type PreparedImagePayload,
} from '../utils/imageUpload';
import { BrandLogo } from './BrandLogo';
import { CanvasBlockIcon } from './CanvasBlockIcon';
import { MOTION_EASE_OUT, SPRING_TACTILE } from './MotionPrimitives';
import { OutputCard, type PromptFeedbackEvent } from './OutputCard';

export interface CanvasArchitectureDraft {
  key: string;
  idea: string;
  target: TargetKey;
  mode: ModeKey;
  architecture: CanvasArchitectureDTO;
}

interface PlaygroundCanvasProps {
  idea: string;
  onIdeaChange: (val: string) => void;
  defaultTarget: TargetKey;
  defaultMode: ModeKey;
  attachments: ContextAttachment[];
  savedPromptIds: Set<string>;
  loadedDraft?: CanvasArchitectureDraft | null;
  onCopy: (text: string, toastMessage?: string) => void;
  onNotify: (message: string) => void;
  onShare: (prompt: string) => void;
  onFeedback?: (event: PromptFeedbackEvent) => void;
  onToggleSavePrompt: (item: {
    id: string;
    idea: string;
    prompt: string;
    target: TargetKey;
    mode: ModeKey;
  }) => void;
  onRefreshHistory: () => void;
  onCanGenerate?: (count?: number) => boolean;
  onConsumeGuestPrompt?: () => void;
  onPromptGenerated?: (result: GeneratePromptResponse, idea: string) => void;
  onOpenInMyPrompts?: (result: GeneratePromptResponse, idea: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

interface CanvasNode {
  instanceId: string;
  blockId: string;
  x: number;
  y: number;
  note?: string;
}

interface CanvasEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  label: ConnectionLabel;
}

type ActiveWindow = 'canvas' | 'output';
type PaletteFilter = 'all' | 'suggested' | CanvasBlockCategoryId;

interface CanvasVisualRefState {
  id: string;
  prepared: PreparedImagePayload;
  status: 'analyzing' | 'ready' | 'error';
  analysis: AnalyzeImageResponse | null;
  errorMessage: string | null;
}

const NODE_WIDTH = 228;
const NODE_HEIGHT = 96;
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 1.45;
const DND_MIME = 'application/x-promptforge-block';

const CATEGORY_ORDER: Record<CanvasBlockCategoryId, number> = {
  navigation: 0,
  auth: 0,
  hero: 1,
  scroll: 1,
  discovery: 2,
  content: 2,
  commerce: 3,
  system: 3,
};

const CANVAS_SYNTHESIS_STAGES = [
  {
    phase: 'Analyzing Canvas',
    line: 'Inspecting every placed feature block and custom requirement note…',
  },
  {
    phase: 'Tracing Connections',
    line: 'Mapping directional flows, triggers, filters, and route handoffs…',
  },
  {
    phase: 'Creating Roles',
    line: 'Assigning principal frontend, UX motion, and systems engineering roles…',
  },
  {
    phase: 'Architecting',
    line: 'Organizing component seams, shared state, and layout hierarchy…',
  },
  {
    phase: 'Compressing Tokens',
    line: 'Stripping filler prose to forge a lean, low-token execution blueprint…',
  },
  {
    phase: 'Finalizing',
    line: 'Delivering your highest-efficiency visual build prompt…',
  },
] as const;

function buildCubicPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(64, Math.abs(x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function blendHex(hexA: string, hexB: string, ratio = 0.5): string {
  const parse = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return [124, 92, 255];
    const num = Number.parseInt(clean, 16);
    if (Number.isNaN(num)) return [124, 92, 255];
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  const r = Math.round(r1 + (r2 - r1) * ratio);
  const g = Math.round(g1 + (g2 - g1) * ratio);
  const b = Math.round(b1 + (b2 - b1) * ratio);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function getPortPosition(node: CanvasNode, side: 'in' | 'out'): { x: number; y: number } {
  return {
    x: side === 'in' ? node.x : node.x + NODE_WIDTH,
    y: node.y + NODE_HEIGHT / 2,
  };
}

function makeInstanceId(blockId: string): string {
  return `node_${blockId}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildCanvasContextSummary(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  attachments: ContextAttachment[]
): string {
  const nodeMap = new Map<string, CanvasNode>(nodes.map((n) => [n.instanceId, n]));
  const lines: string[] = [
    'Visual Architecture Canvas Blueprint (compile strictly into a compact, high-density, low-token build prompt with zero fluff):',
    'Selected Feature Modules:',
  ];

  for (const node of nodes) {
    const def = CANVAS_BLOCK_BY_ID[node.blockId];
    if (!def) continue;
    const customNote = node.note?.trim() ? ` [Custom: ${node.note.trim()}]` : '';
    lines.push(`- ${def.name} (${CATEGORY_MAP[def.category].label}): ${def.promptSpec}${customNote}`);
  }

  if (edges.length > 0) {
    lines.push('Wired User & Data Flows (Connectors):');
    for (const edge of edges) {
      const fromNode = nodeMap.get(edge.fromNodeId);
      const toNode = nodeMap.get(edge.toNodeId);
      const fromDef = fromNode ? CANVAS_BLOCK_BY_ID[fromNode.blockId] : undefined;
      const toDef = toNode ? CANVAS_BLOCK_BY_ID[toNode.blockId] : undefined;
      if (fromDef && toDef) {
        lines.push(`- ${fromDef.name} --[${edge.label}]--> ${toDef.name}`);
      }
    }
  }

  if (attachments.length > 0) {
    lines.push(
      `Attached Context: ${attachments.map((a) => `${a.name} (${a.summary})`).join('; ')}`
    );
  }

  lines.push(
    'Optimization Goal: Preserve every selected module and wired connection above using ultra-concise, zero-redundancy technical directives.'
  );

  return lines.join('\n').slice(0, 1980);
}

const FLOW_EASE_IN_OUT: [number, number, number, number] = [0.4, 0, 0.2, 1];

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function computeAutoLayout(
  nodes: CanvasNode[],
  stageAssignments?: ArrangeCanvasStageDTO[]
): CanvasNode[] {
  const stageLookup = new Map<string, ArrangeCanvasStageDTO>(
    (stageAssignments ?? []).map((s) => [s.instanceId, s])
  );

  const buckets: Array<Array<{ node: CanvasNode; order: number }>> = [[], [], [], []];
  nodes.forEach((node, idx) => {
    const assigned = stageLookup.get(node.instanceId);
    if (assigned) {
      const col = Math.max(0, Math.min(3, assigned.stage));
      buckets[col].push({ node, order: assigned.order });
      return;
    }
    const def = CANVAS_BLOCK_BY_ID[node.blockId];
    const col = def ? CATEGORY_ORDER[def.category] : 1;
    buckets[col].push({ node, order: idx });
  });

  const nonEmptyCols = buckets
    .map((bucket) => bucket.sort((a, b) => a.order - b.order).map((entry) => entry.node))
    .filter((b) => b.length > 0);

  const colGap = NODE_WIDTH + 104;
  const rowGap = NODE_HEIGHT + 38;
  const startX = 64;
  const startY = 72;
  const maxRows = Math.max(1, ...nonEmptyCols.map((c) => c.length));
  const totalHeight = maxRows * rowGap;

  const positioned: CanvasNode[] = [];
  nonEmptyCols.forEach((colNodes, colIdx) => {
    // Vertically center sparser workflow stages for cleaner, flatter Bézier flow lines
    const colHeight = colNodes.length * rowGap;
    const verticalOffset = Math.round((totalHeight - colHeight) / 2);
    colNodes.forEach((node, rowIdx) => {
      positioned.push({
        ...node,
        x: startX + colIdx * colGap,
        y: startY + verticalOffset + rowIdx * rowGap,
      });
    });
  });

  return positioned;
}

interface FeatureBlocksDrawerProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  prefersReducedMotion: boolean | null;
  blockSearch: string;
  onBlockSearchChange: (val: string) => void;
  paletteFilter: PaletteFilter;
  onPaletteFilterChange: (filter: PaletteFilter) => void;
  suggestionsCount: number | null;
  suggestedIdSet: Set<string>;
  placedCounts: Record<string, number>;
  draggingBlockId: string | null;
  filteredGroupedBlocks: Array<{ category: CanvasBlockCategoryId; items: CanvasBlockDefinition[] }>;
  onAddBlock: (blockId: string) => void;
  onRemoveBlock: (blockId: string) => void;
  onDragStart: (e: React.DragEvent<HTMLElement>, blockId: string) => void;
  onDragEnd: () => void;
}

const FeatureBlocksDrawer = React.memo<FeatureBlocksDrawerProps>(
  ({
    isOpen,
    onToggleOpen,
    prefersReducedMotion,
    blockSearch,
    onBlockSearchChange,
    paletteFilter,
    onPaletteFilterChange,
    suggestionsCount,
    suggestedIdSet,
    placedCounts,
    draggingBlockId,
    filteredGroupedBlocks,
    onAddBlock,
    onRemoveBlock,
    onDragStart,
    onDragEnd,
  }) => {
    const catalogScrollRef = useRef<HTMLDivElement | null>(null);
    useSmoothFlowScroll(catalogScrollRef, !prefersReducedMotion);

    return (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className="pointer-events-none min-h-0 w-full flex-1 max-h-[clamp(176px,38%,272px)] overflow-hidden rounded-[18px]"
      >
        <aside
          aria-label="Feature blocks library"
          onDragOver={(e) => {
            if (draggingBlockId) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
          onDrop={(e) => {
            if (draggingBlockId) {
              e.preventDefault();
              e.stopPropagation();
              onDragEnd();
            }
          }}
          style={{
            transform: isOpen ? 'translate3d(0, 0, 0)' : 'translate3d(calc(100% - 42px), 0, 0)',
          }}
          className={`pointer-events-auto flex h-full w-full overflow-hidden rounded-[18px] border border-slate-900/[0.11] bg-white/95 shadow-[0_16px_38px_rgba(15,23,42,0.13)] backdrop-blur-md will-change-transform dark:border-white/[0.12] dark:bg-[#151519]/94 dark:shadow-[0_20px_48px_rgba(0,0,0,0.56)] ${
            prefersReducedMotion
              ? ''
              : 'transition-[transform,box-shadow,border-color] duration-[480ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
          }`}
        >
          {/* Persistent 42px Right-Edge Vertical Peek Rail */}
          <div className="flex w-[42px] shrink-0 flex-col items-center justify-between border-r border-slate-900/[0.08] bg-slate-50/90 py-2 dark:border-white/[0.08] dark:bg-[#1b1b22]/90">
            <button
              type="button"
              onClick={onToggleOpen}
              aria-expanded={isOpen}
              aria-label={isOpen ? 'Shrink feature blocks sidebar' : 'Expand feature blocks sidebar'}
              title={isOpen ? 'Shrink Feature Blocks' : 'Expand Feature Blocks'}
              className="flex h-7.5 w-7.5 items-center justify-center rounded-xl text-slate-600 transition-[background-color,color,transform] duration-200 hover:bg-slate-900/[0.08] hover:text-slate-950 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:text-white/75 dark:hover:bg-white/[0.1] dark:hover:text-white"
            >
              {isOpen ? (
                <ChevronRight className="h-4 w-4 text-[#7c5cff] transition-transform duration-300" />
              ) : (
                <ChevronLeft className="h-4 w-4 transition-transform duration-300" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleOpen}
              className="group flex flex-1 flex-col items-center justify-center gap-1.5 px-1 text-slate-600 transition-colors duration-200 hover:text-[#6d4aff] focus-visible:outline-none dark:text-white/65 dark:hover:text-[#c4b5fd]"
              title={isOpen ? 'Click to shrink Feature Blocks' : 'Click to expand Feature Blocks'}
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-[#7c5cff] transition-transform duration-300 group-hover:scale-110" />
              <span className="[writing-mode:vertical-rl] rotate-180 text-[10.5px] font-semibold tracking-[0.14em] uppercase">
                Blocks
              </span>
              <span className="rounded-md bg-[#7c5cff]/12 px-1 py-0.5 font-mono text-[9.5px] font-semibold text-[#6d4aff] tabular-nums transition-colors duration-200 dark:bg-[#7c5cff]/20 dark:text-[#c4b5fd]">
                {CANVAS_BLOCK_CATALOG.length}
              </span>
            </button>

            <span
              aria-hidden="true"
              className="flex h-6 w-6 items-center justify-center rounded-lg text-[#7c5cff]"
            >
              {isOpen ? (
                <ChevronRight className="h-3.5 w-3.5 transition-transform duration-300" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-[#7c5cff] shadow-[0_0_8px_rgba(124,92,255,0.65)]" />
              )}
            </span>
          </div>

          {/* Main Feature Blocks Collection Body */}
          <div
            className={`flex min-w-0 flex-1 flex-col overflow-hidden ${
              prefersReducedMotion
                ? isOpen
                  ? 'opacity-100'
                  : 'pointer-events-none opacity-0'
                : `transition-[opacity,transform] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isOpen
                      ? 'translate-x-0 opacity-100'
                      : 'pointer-events-none translate-x-3 opacity-0'
                  }`
            }`}
          >
            <div className="border-b border-slate-900/[0.07] p-2.5 dark:border-white/[0.07]">
              <div className="flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <h2 className="font-display truncate text-[15.5px] font-semibold leading-none tracking-[-0.015em] text-slate-900 dark:text-white/95">
                    Feature Blocks
                  </h2>
                  <p className="mt-0.5 text-[10px] text-slate-500 dark:text-white/45">
                    Click or drag onto canvas
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onToggleOpen}
                  title="Shrink Feature Blocks sidebar"
                  aria-label="Shrink Feature Blocks sidebar"
                  className="inline-flex h-6.5 shrink-0 items-center gap-1 rounded-lg border border-slate-900/10 bg-slate-50 px-1.5 text-[10.5px] font-medium text-slate-600 transition-[background-color,color,transform] duration-200 hover:bg-slate-100 hover:text-slate-950 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/75 dark:hover:bg-white/[0.1] dark:hover:text-white"
                >
                  <PanelRightClose className="h-3 w-3" />
                  <span>Shrink</span>
                </button>
              </div>

              {/* Live Search Box */}
              <div className="relative mt-1.5">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-white/35" />
                <input
                  type="text"
                  value={blockSearch}
                  onChange={(e) => onBlockSearchChange(e.target.value)}
                  placeholder="Search blocks…"
                  aria-label="Search feature blocks"
                  className="h-7.5 w-full rounded-lg border border-slate-900/[0.1] bg-slate-50/80 pr-7 pl-8 text-[11.5px] text-slate-900 placeholder:text-slate-400 transition-[border-color,background-color,box-shadow] duration-200 focus:border-[#7c5cff]/65 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7c5cff]/25 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-white/90 dark:placeholder:text-white/35"
                />
                {blockSearch && (
                  <button
                    type="button"
                    onClick={() => onBlockSearchChange('')}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 transition-colors hover:text-slate-700 dark:text-white/40 dark:hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* Single-Row Scrollable Category Filter Tabs */}
              <div className="mt-1.5 flex flex-nowrap gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => onPaletteFilterChange('all')}
                  className={`shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-[background-color,color,transform] duration-200 active:scale-95 ${
                    paletteFilter === 'all'
                      ? 'bg-slate-900 text-white dark:bg-[#7c5cff]'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-white/[0.05] dark:text-white/60 dark:hover:bg-white/[0.1]'
                  }`}
                >
                  All
                </button>
                {suggestionsCount !== null && (
                  <button
                    type="button"
                    onClick={() => onPaletteFilterChange('suggested')}
                    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-[background-color,color,transform] duration-200 active:scale-95 ${
                      paletteFilter === 'suggested'
                        ? 'bg-[#7c5cff] text-white'
                        : 'bg-[#7c5cff]/12 text-[#5c3aff] hover:bg-[#7c5cff]/20 dark:text-[#bda9ff]'
                    }`}
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    <span>Suggested ({suggestionsCount})</span>
                  </button>
                )}
                {CANVAS_BLOCK_CATEGORIES.map((cat) => {
                  const active = paletteFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => onPaletteFilterChange(cat.id)}
                      className={`shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-[background-color,color,transform] duration-200 active:scale-95 ${
                        active
                          ? 'bg-slate-900 text-white dark:bg-[#7c5cff]'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-white/[0.05] dark:text-white/60 dark:hover:bg-white/[0.1]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Smooth-Momentum Scrollable Categorized Block Catalog */}
            <div
              ref={catalogScrollRef}
              className="pf-blocks-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto p-2.5"
            >
              {filteredGroupedBlocks.length === 0 ? (
                <motion.div
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
                  className="rounded-2xl border border-dashed border-slate-900/12 px-4 py-6 text-center dark:border-white/12"
                >
                  <p className="text-[12.5px] font-medium text-slate-700 dark:text-white/75">
                    No matching feature blocks
                  </p>
                  <p className="mt-1 text-[11.5px] text-slate-500 dark:text-white/45">
                    Try another keyword like &ldquo;hero&rdquo;, &ldquo;scroll&rdquo;, or
                    &ldquo;auth&rdquo;.
                  </p>
                </motion.div>
              ) : (
                filteredGroupedBlocks.map((group) => {
                  const cat = CATEGORY_MAP[group.category];
                  return (
                    <div key={group.category}>
                      <div className="mb-1.5 flex items-center justify-between px-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: cat.accentHex }}
                          />
                          <span className="text-[11px] font-semibold tracking-[0.04em] text-slate-600 uppercase dark:text-white/55">
                            {cat.label}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums dark:text-white/35">
                          {group.items.length}
                        </span>
                      </div>

                      <div className="space-y-1">
                        {group.items.map((block) => {
                          const count = placedCounts[block.id] ?? 0;
                          const isRecommended = suggestedIdSet.has(block.id);
                          const isDraggingThis = draggingBlockId === block.id;

                          return (
                            <div
                              key={block.id}
                              role="button"
                              tabIndex={0}
                              draggable
                              onDragStart={(e) => onDragStart(e, block.id)}
                              onDragEnd={onDragEnd}
                              onClick={() => onAddBlock(block.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onAddBlock(block.id);
                                }
                              }}
                              className={`group flex w-full cursor-grab items-start gap-2 rounded-lg border p-1.5 text-left select-none transition-[transform,opacity,border-color,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] hover:shadow-[0_6px_16px_rgba(15,23,42,0.06)] active:scale-[0.975] active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:hover:shadow-[0_8px_20px_rgba(0,0,0,0.32)] ${
                                isDraggingThis
                                  ? 'scale-[0.97] border-[#7c5cff] opacity-65 ring-2 ring-[#7c5cff]/45'
                                  : isRecommended
                                    ? 'border-[#7c5cff]/35 bg-[#7c5cff]/[0.04] hover:border-[#7c5cff]/65 hover:bg-[#7c5cff]/[0.08] dark:border-[#7c5cff]/35 dark:bg-[#7c5cff]/[0.08] dark:hover:border-[#7c5cff]/60'
                                    : 'border-slate-900/[0.08] bg-slate-50/70 hover:border-slate-900/20 hover:bg-white dark:border-white/[0.08] dark:bg-white/[0.025] dark:hover:border-white/20 dark:hover:bg-white/[0.055]'
                              }`}
                            >
                              <span
                                className="mt-0.5 flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-md transition-transform duration-200 group-hover:scale-105"
                                style={{ backgroundColor: cat.accentSoft, color: cat.accentHex }}
                              >
                                <CanvasBlockIcon name={block.icon} className="h-3 w-3" />
                              </span>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate text-[12px] font-medium text-slate-900 dark:text-white/92">
                                    {block.name}
                                  </span>
                                  <div className="flex shrink-0 items-center gap-1">
                                    {isRecommended && (
                                      <Sparkles
                                        className="h-3 w-3 text-[#7c5cff]"
                                        aria-label="Recommended for your idea"
                                      />
                                    )}
                                    <AnimatePresence mode="popLayout" initial={false}>
                                      {count > 0 ? (
                                        <motion.span
                                          key={`placed-${count}`}
                                          initial={
                                            prefersReducedMotion
                                              ? false
                                              : { opacity: 0, scale: 0.72 }
                                          }
                                          animate={{ opacity: 1, scale: 1 }}
                                          exit={
                                            prefersReducedMotion
                                              ? { opacity: 0 }
                                              : { opacity: 0, scale: 0.72 }
                                          }
                                          transition={{
                                            duration: 0.18,
                                            ease: MOTION_EASE_OUT,
                                          }}
                                          className="inline-flex items-center gap-0.5 rounded-md bg-slate-900/[0.08] py-0.5 pr-1 pl-1.5 font-mono text-[10px] font-semibold text-slate-700 tabular-nums dark:bg-white/[0.12] dark:text-white/85"
                                        >
                                          <span>×{count}</span>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              onRemoveBlock(block.id);
                                            }}
                                            aria-label={`Remove last ${block.name} from canvas`}
                                            title={`Remove one ${block.name}`}
                                            className="ml-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded text-slate-500 transition-[background-color,color,transform] duration-150 hover:bg-rose-500/15 hover:text-rose-600 active:scale-90 dark:text-white/55 dark:hover:bg-rose-500/20 dark:hover:text-rose-400"
                                          >
                                            <Minus className="h-2.5 w-2.5 stroke-[2.6]" />
                                          </button>
                                        </motion.span>
                                      ) : (
                                        <motion.span
                                          key="grip"
                                          initial={
                                            prefersReducedMotion
                                              ? false
                                              : { opacity: 0, scale: 0.72 }
                                          }
                                          animate={{ opacity: 1, scale: 1 }}
                                          exit={
                                            prefersReducedMotion
                                              ? { opacity: 0 }
                                              : { opacity: 0, scale: 0.72 }
                                          }
                                          transition={{
                                            duration: 0.16,
                                            ease: MOTION_EASE_OUT,
                                          }}
                                          className="inline-flex items-center"
                                        >
                                          <GripVertical className="h-3.5 w-3.5 text-slate-300 transition-[color,transform] duration-200 group-hover:translate-x-0.5 group-hover:text-slate-500 dark:text-white/20 dark:group-hover:text-white/55" />
                                        </motion.span>
                                      )}
                                    </AnimatePresence>
                                  </div>
                                </div>
                                <p className="mt-0.5 line-clamp-1 text-[11px] leading-[1.35] text-slate-500 dark:text-white/50">
                                  {block.shortDesc}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </div>
    );
  }
);
FeatureBlocksDrawer.displayName = 'FeatureBlocksDrawer';

export const PlaygroundCanvas: React.FC<PlaygroundCanvasProps> = ({
  idea,
  onIdeaChange,
  defaultTarget,
  defaultMode,
  attachments,
  savedPromptIds,
  loadedDraft = null,
  onCopy,
  onNotify,
  onShare,
  onFeedback,
  onToggleSavePrompt,
  onRefreshHistory,
  onCanGenerate,
  onConsumeGuestPrompt,
  onPromptGenerated,
  onOpenInMyPrompts,
  onBusyChange,
}) => {
  const prefersReducedMotion = useReducedMotion();

  // Separate windows: 'canvas' vs 'output' (instant switchable without losing state)
  const [activeWindow, setActiveWindow] = useState<ActiveWindow>('canvas');
  const [target, setTarget] = useState<TargetKey>(defaultTarget);
  const [mode, setMode] = useState<ModeKey>(defaultMode === 'detailed' ? 'balanced' : defaultMode);

  // Canvas world state
  const [nodes, setNodes] = useState<CanvasNode[]>([]);
  const [edges, setEdges] = useState<CanvasEdge[]>([]);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectingFromId, setConnectingFromId] = useState<string | null>(null);
  const [draftCursorWorld, setDraftCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);
  const [dragGhostWorldPos, setDragGhostWorldPos] = useState<{ x: number; y: number } | null>(null);
  const [isDragOverCanvas, setIsDragOverCanvas] = useState(false);
  const [editingBannerText, setEditingBannerText] = useState<string | null>(null);

  // Feature Blocks & Idea Brief collapsible state (BOTH open by default across all screen sizes)
  const [blockSearch, setBlockSearch] = useState('');
  const [paletteFilter, setPaletteFilter] = useState<PaletteFilter>('all');
  const [blocksPanelOpen, setBlocksPanelOpen] = useState(true);
  const [arrangeLoading, setArrangeLoading] = useState(false);

  // Idea Brief & AI Suggestions state
  const [briefPanelOpen, setBriefPanelOpen] = useState(true);
  const [suggestions, setSuggestions] = useState<SuggestBlocksResponse | null>(null);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const [canvasValidationError, setCanvasValidationError] = useState<string | null>(null);
  const [visualRef, setVisualRef] = useState<CanvasVisualRefState | null>(null);
  const [isDraggingBriefImage, setIsDraggingBriefImage] = useState(false);
  const [copiedBriefPrompt, setCopiedBriefPrompt] = useState(false);

  // Output window synthesis state
  const [graphSpecExpanded, setGraphSpecExpanded] = useState(false);
  const [synthesisIndex, setSynthesisIndex] = useState(0);

  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const worldLayerRef = useRef<HTMLDivElement | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const arrangeAbortRef = useRef<AbortController | null>(null);
  const briefImageAbortRef = useRef<AbortController | null>(null);
  const briefImageInputRef = useRef<HTMLInputElement | null>(null);
  const briefDragDepthRef = useRef(0);
  const layoutAnimRafRef = useRef<number | null>(null);
  const pendingDragRafRef = useRef<number | null>(null);
  const pendingPanRef = useRef<{ x: number; y: number } | null>(null);
  const pendingNodePosRef = useRef<{ nodeId: string; x: number; y: number } | null>(null);
  const appliedDraftKeyRef = useRef<string | null>(null);
  const userPickedTargetRef = useRef(false);
  const nodesRef = useRef<CanvasNode[]>(nodes);
  const panRef = useRef<{ x: number; y: number }>(pan);
  const zoomRef = useRef<number>(zoom);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);
  useEffect(() => {
    panRef.current = pan;
  }, [pan]);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    if (!copiedBriefPrompt) return;
    const t = window.setTimeout(() => setCopiedBriefPrompt(false), 1600);
    return () => window.clearTimeout(t);
  }, [copiedBriefPrompt]);

  // Interaction refs for smooth 60fps pointer drags
  const dragInteractionRef = useRef<
    | { type: 'pan'; startClientX: number; startClientY: number; startPanX: number; startPanY: number }
    | { type: 'node'; nodeId: string; startClientX: number; startClientY: number; startNodeX: number; startNodeY: number }
    | { type: 'wire'; fromNodeId: string }
    | null
  >(null);

  const generator = useGeneratePrompt({
    onSuccess: (res) => {
      onConsumeGuestPrompt?.();
      onPromptGenerated?.(res, idea.trim() || 'Visual canvas prompt');
      onRefreshHistory();
    },
  });

  const hasIdeaText = idea.trim().length > 0;
  const isVisualAnalyzing = visualRef?.status === 'analyzing';
  const isBusy = suggestLoading || arrangeLoading || generator.isBusy || isVisualAnalyzing;

  const cancelLayoutAnimation = useCallback(() => {
    if (layoutAnimRafRef.current !== null) {
      window.cancelAnimationFrame(layoutAnimRafRef.current);
      layoutAnimRafRef.current = null;
    }
  }, []);

  useEffect(() => {
    onBusyChange?.(isBusy);
    return () => onBusyChange?.(false);
  }, [isBusy, onBusyChange]);

  // Hydrate canvas when an existing prompt's architecture is sent here for editing
  useEffect(() => {
    if (!loadedDraft || appliedDraftKeyRef.current === loadedDraft.key) return;
    appliedDraftKeyRef.current = loadedDraft.key;

    const hydratedNodes: CanvasNode[] = loadedDraft.architecture.nodes.map((n) => ({
      instanceId: n.instanceId,
      blockId: n.blockId,
      x: n.x,
      y: n.y,
      ...(n.note ? { note: n.note } : {}),
    }));

    const hydratedEdges: CanvasEdge[] = loadedDraft.architecture.edges.map((e) => {
      const safeLabel = (CONNECTION_LABELS as readonly string[]).includes(e.label)
        ? (e.label as ConnectionLabel)
        : 'flows into';
      return {
        id: e.id,
        fromNodeId: e.fromNodeId,
        toNodeId: e.toNodeId,
        label: safeLabel,
      };
    });

    setNodes(hydratedNodes);
    setEdges(hydratedEdges);
    setTarget(loadedDraft.target);
    setMode(loadedDraft.mode);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectingFromId(null);
    setDraftCursorWorld(null);
    setCanvasValidationError(null);
    setSuggestError(null);
    setBriefPanelOpen(true);
    setActiveWindow('canvas');
    generator.setLoadedResult(null);
    setEditingBannerText(
      `Editing saved architecture (${hydratedNodes.length} blocks · ${hydratedEdges.length} flows) — adjust anything & click Generate Prompt`
    );

    const raf = window.requestAnimationFrame(() => {
      const rect = canvasViewportRef.current?.getBoundingClientRect();
      if (!rect || hydratedNodes.length === 0) {
        setPan({ x: 0, y: 0 });
        setZoom(0.92);
        return;
      }
      const minX = Math.min(...hydratedNodes.map((n) => n.x));
      const minY = Math.min(...hydratedNodes.map((n) => n.y));
      const maxX = Math.max(...hydratedNodes.map((n) => n.x + NODE_WIDTH));
      const maxY = Math.max(...hydratedNodes.map((n) => n.y + NODE_HEIGHT));
      const contentW = Math.max(260, maxX - minX);
      const contentH = Math.max(160, maxY - minY);
      const padX = 56;
      const padTop = 72;
      const padBottom = 56;
      const availW = Math.max(240, rect.width - padX * 2);
      const availH = Math.max(200, rect.height - padTop - padBottom);
      const nextZoom = Math.min(
        1.02,
        Math.max(MIN_ZOOM, Math.min(availW / contentW, availH / contentH))
      );
      const nextPanX = Math.round((rect.width - contentW * nextZoom) / 2 - minX * nextZoom);
      const nextPanY = Math.round(padTop + (availH - contentH * nextZoom) / 2 - minY * nextZoom);
      setZoom(Number(nextZoom.toFixed(2)));
      setPan({ x: nextPanX, y: nextPanY });
    });

    return () => window.cancelAnimationFrame(raf);
  }, [loadedDraft, generator]);

  useEffect(() => {
    return () => {
      suggestAbortRef.current?.abort();
      arrangeAbortRef.current?.abort();
      briefImageAbortRef.current?.abort();
      cancelLayoutAnimation();
      if (pendingDragRafRef.current !== null) {
        window.cancelAnimationFrame(pendingDragRafRef.current);
        pendingDragRafRef.current = null;
      }
    };
  }, [cancelLayoutAnimation]);

  // Unhurried, calm synthesis stage advancement while prompt streams
  useEffect(() => {
    if (activeWindow !== 'output' || !generator.isBusy) return;
    const timer = window.setInterval(() => {
      setSynthesisIndex((prev) =>
        prev < CANVAS_SYNTHESIS_STAGES.length - 1 ? prev + 1 : CANVAS_SYNTHESIS_STAGES.length - 1
      );
    }, 1850);
    return () => window.clearInterval(timer);
  }, [activeWindow, generator.isBusy]);

  // Escape cancels active wire connection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConnectingFromId(null);
        setDraftCursorWorld(null);
        setSelectedEdgeId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const clientToWorld = useCallback((clientX: number, clientY: number): { x: number; y: number } => {
    const rect = canvasViewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 80, y: 80 };
    return {
      x: (clientX - rect.left - panRef.current.x) / zoomRef.current,
      y: (clientY - rect.top - panRef.current.y) / zoomRef.current,
    };
  }, []);

  // Add a block via one-click (staggered neatly inside visible viewport) or exact world drop
  const addBlockToCanvas = useCallback(
    (blockId: string, worldPos?: { x: number; y: number }) => {
      const def = CANVAS_BLOCK_BY_ID[blockId];
      if (!def) return;

      setCanvasValidationError(null);
      const instanceId = makeInstanceId(blockId);

      setNodes((prev) => {
        let x: number;
        let y: number;
        if (worldPos) {
          x = Math.round(worldPos.x - NODE_WIDTH / 2);
          y = Math.round(worldPos.y - NODE_HEIGHT / 2);
        } else {
          // Place cleanly inside visible area without overlapping existing blocks
          const col = prev.length % 3;
          const row = Math.floor(prev.length / 3);
          const baseX = (-panRef.current.x + 56) / zoomRef.current;
          const baseY = (-panRef.current.y + 72) / zoomRef.current;
          x = Math.round(baseX + col * (NODE_WIDTH + 48));
          y = Math.round(baseY + row * (NODE_HEIGHT + 34));
        }
        return [...prev, { instanceId, blockId, x, y }];
      });

      setSelectedNodeId(instanceId);
      setSelectedEdgeId(null);
    },
    []
  );

  const removeNode = useCallback((instanceId: string) => {
    setNodes((prev) => prev.filter((n) => n.instanceId !== instanceId));
    setEdges((prev) => prev.filter((e) => e.fromNodeId !== instanceId && e.toNodeId !== instanceId));
    setSelectedNodeId((curr) => (curr === instanceId ? null : curr));
    setConnectingFromId((curr) => (curr === instanceId ? null : curr));
  }, []);

  const removeLastBlockOfType = useCallback((blockId: string) => {
    const current = nodesRef.current;
    let targetId: string | null = null;
    for (let i = current.length - 1; i >= 0; i--) {
      if (current[i].blockId === blockId) {
        targetId = current[i].instanceId;
        break;
      }
    }
    if (!targetId) return;
    setNodes((prev) => prev.filter((n) => n.instanceId !== targetId));
    setEdges((prev) =>
      prev.filter((e) => e.fromNodeId !== targetId && e.toNodeId !== targetId)
    );
    setSelectedNodeId((curr) => (curr === targetId ? null : curr));
    setConnectingFromId((curr) => (curr === targetId ? null : curr));
  }, []);

  const updateNodeNote = useCallback((instanceId: string, note: string) => {
    setNodes((prev) =>
      prev.map((n) => (n.instanceId === instanceId ? { ...n, note } : n))
    );
  }, []);

  const createConnection = useCallback(
    (fromNodeId: string, toNodeId: string, label: ConnectionLabel = 'flows into') => {
      if (fromNodeId === toNodeId) return;
      setEdges((prev) => {
        const duplicate = prev.some(
          (e) => e.fromNodeId === fromNodeId && e.toNodeId === toNodeId
        );
        if (duplicate) return prev;
        return [
          ...prev,
          {
            id: `edge_${fromNodeId}_${toNodeId}_${Math.random().toString(36).slice(2, 6)}`,
            fromNodeId,
            toNodeId,
            label,
          },
        ];
      });
    },
    []
  );

  const cycleEdgeLabel = useCallback((edgeId: string) => {
    setEdges((prev) =>
      prev.map((e) => {
        if (e.id !== edgeId) return e;
        const idx = CONNECTION_LABELS.indexOf(e.label);
        const next = CONNECTION_LABELS[(idx + 1) % CONNECTION_LABELS.length];
        return { ...e, label: next };
      })
    );
  }, []);

  const removeEdge = useCallback((edgeId: string) => {
    setEdges((prev) => prev.filter((e) => e.id !== edgeId));
    setSelectedEdgeId((curr) => (curr === edgeId ? null : curr));
  }, []);

  const computeFitViewport = useCallback(
    (targetNodes: CanvasNode[]): { pan: { x: number; y: number }; zoom: number } => {
      const rect = canvasViewportRef.current?.getBoundingClientRect();
      if (!rect || targetNodes.length === 0) {
        return { pan: { x: 0, y: 0 }, zoom: 1 };
      }

      const minX = Math.min(...targetNodes.map((n) => n.x));
      const minY = Math.min(...targetNodes.map((n) => n.y));
      const maxX = Math.max(...targetNodes.map((n) => n.x + NODE_WIDTH));
      const maxY = Math.max(...targetNodes.map((n) => n.y + NODE_HEIGHT));
      const contentW = Math.max(260, maxX - minX);
      const contentH = Math.max(160, maxY - minY);
      const padLeft = 56;
      const padRight = 56;
      const padTop = 72;
      const padBottom = 56;
      const availW = Math.max(240, rect.width - padLeft - padRight);
      const availH = Math.max(220, rect.height - padTop - padBottom);
      const nextZoom = Math.min(
        1.04,
        Math.max(MIN_ZOOM, Math.min(availW / contentW, availH / contentH))
      );
      const nextPanX = Math.round(padLeft + (availW - contentW * nextZoom) / 2 - minX * nextZoom);
      const nextPanY = Math.round(padTop + (availH - contentH * nextZoom) / 2 - minY * nextZoom);
      return {
        zoom: Number(nextZoom.toFixed(2)),
        pan: { x: nextPanX, y: nextPanY },
      };
    },
    []
  );

  // Frame-locked 60fps cubic ease-in-out tween so blocks AND every attached SVG Bézier connector glide smoothly together
  const animateCanvasTransform = useCallback(
    (
      targetNodes: CanvasNode[],
      targetView?: { pan: { x: number; y: number }; zoom: number },
      durationMs = 520
    ) => {
      cancelLayoutAnimation();

      if (prefersReducedMotion || durationMs <= 0) {
        setNodes(targetNodes);
        if (targetView) {
          setPan(targetView.pan);
          setZoom(targetView.zoom);
        }
        return;
      }

      const startNodeMap = new Map<string, CanvasNode>(
        nodesRef.current.map((n) => [n.instanceId, n])
      );
      const startPan = { ...panRef.current };
      const startZoom = zoomRef.current;
      const startedAt = performance.now();

      const step = (now: number) => {
        const rawT = Math.min(1, (now - startedAt) / durationMs);
        const eased = easeInOutCubic(rawT);

        setNodes(
          targetNodes.map((targetNode) => {
            const fromNode = startNodeMap.get(targetNode.instanceId);
            const fromX = fromNode ? fromNode.x : targetNode.x - 36;
            const fromY = fromNode ? fromNode.y : targetNode.y + 18;
            return {
              ...targetNode,
              x: fromX + (targetNode.x - fromX) * eased,
              y: fromY + (targetNode.y - fromY) * eased,
            };
          })
        );

        if (targetView) {
          setPan({
            x: startPan.x + (targetView.pan.x - startPan.x) * eased,
            y: startPan.y + (targetView.pan.y - startPan.y) * eased,
          });
          setZoom(startZoom + (targetView.zoom - startZoom) * eased);
        }

        if (rawT < 1) {
          layoutAnimRafRef.current = window.requestAnimationFrame(step);
        } else {
          layoutAnimRafRef.current = null;
          setNodes(
            targetNodes.map((n) => ({
              ...n,
              x: Math.round(n.x),
              y: Math.round(n.y),
            }))
          );
          if (targetView) {
            setPan({
              x: Math.round(targetView.pan.x),
              y: Math.round(targetView.pan.y),
            });
            setZoom(Number(targetView.zoom.toFixed(2)));
          }
        }
      };

      layoutAnimRafRef.current = window.requestAnimationFrame(step);
    },
    [cancelLayoutAnimation, prefersReducedMotion]
  );

  const handleFitView = useCallback(() => {
    const targetView = computeFitViewport(nodesRef.current);
    animateCanvasTransform(nodesRef.current, targetView, 360);
  }, [animateCanvasTransform, computeFitViewport]);

  // AI-powered Arrange: analyzes idea architecture & workflow via Gemini, arranges stages & wires connectors smoothly
  const handleAutoLayout = useCallback(async () => {
    const currentNodes = nodesRef.current;
    if (currentNodes.length === 0) return;

    if (currentNodes.length === 1) {
      const laidOut = computeAutoLayout(currentNodes);
      animateCanvasTransform(laidOut, computeFitViewport(laidOut), 420);
      onNotify('Centered your block on canvas');
      return;
    }

    arrangeAbortRef.current?.abort();
    const controller = new AbortController();
    arrangeAbortRef.current = controller;
    setArrangeLoading(true);
    setCanvasValidationError(null);

    try {
      const payloadNodes = currentNodes
        .map((n) => {
          const def = CANVAS_BLOCK_BY_ID[n.blockId];
          if (!def) return null;
          return {
            instanceId: n.instanceId,
            blockId: n.blockId,
            name: def.name,
            category: def.category,
            ...(n.note?.trim() ? { note: n.note.trim() } : {}),
          };
        })
        .filter((n): n is NonNullable<typeof n> => n !== null);

      const res = await api.arrangeCanvas(
        {
          idea: idea.trim(),
          target,
          nodes: payloadNodes,
        },
        controller.signal
      );

      const latestNodes = nodesRef.current;
      const laidOutNodes = computeAutoLayout(latestNodes, res.stages);
      const validIds = new Set(latestNodes.map((n) => n.instanceId));

      const nextEdges: CanvasEdge[] = res.connections
        .filter(
          (c) =>
            validIds.has(c.fromInstanceId) &&
            validIds.has(c.toInstanceId) &&
            c.fromInstanceId !== c.toInstanceId
        )
        .map((c) => {
          const safeLabel = (CONNECTION_LABELS as readonly string[]).includes(c.label)
            ? (c.label as ConnectionLabel)
            : 'flows into';
          return {
            id: `edge_${c.fromInstanceId}_${c.toInstanceId}_${Math.random().toString(36).slice(2, 6)}`,
            fromNodeId: c.fromInstanceId,
            toNodeId: c.toInstanceId,
            label: safeLabel,
          };
        });

      setEdges(nextEdges);
      animateCanvasTransform(laidOutNodes, computeFitViewport(laidOutNodes), 560);
      onNotify(
        res.summary ||
          `Arranged ${laidOutNodes.length} blocks & wired ${nextEdges.length} workflow flows`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Could not arrange workflow right now. Please retry.';
      setCanvasValidationError(msg);
    } finally {
      setArrangeLoading(false);
    }
  }, [animateCanvasTransform, computeFitViewport, idea, onNotify, target]);

  // Fast domain-aware analysis & block suggestions when user clicks Suggest Blocks
  const handleSuggestBlocks = useCallback(async () => {
    const trimmed = idea.trim();
    if (!trimmed) return;
    if (trimmed.length > 4000) {
      setSuggestError('Idea brief must be 4,000 characters or fewer.');
      return;
    }

    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;

    setSuggestError(null);
    setCanvasValidationError(null);
    setSuggestLoading(true);

    try {
      const res = await api.suggestCanvasBlocks(
        {
          idea: trimmed,
          target,
          availableBlocks: CANVAS_BLOCK_CATALOG.map((b) => ({
            id: b.id,
            name: b.name,
            category: b.category,
          })),
        },
        controller.signal
      );

      setSuggestions(res);
      setPaletteFilter('suggested');
      if (res.suggestedTarget && !userPickedTargetRef.current) {
        setTarget(res.suggestedTarget);
      }
      onNotify(`Suggested ${res.recommendedBlockIds.length} essential blocks for your idea`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Could not fetch block suggestions right now. Please retry in a moment.';
      setSuggestError(msg);
    } finally {
      setSuggestLoading(false);
    }
  }, [idea, onNotify, target]);

  // Gemini Vision Website Image-to-Prompt flow right inside Idea Brief & Build
  const runBriefVisualAnalysis = useCallback(
    async (prepared: PreparedImagePayload, existingId?: string) => {
      briefImageAbortRef.current?.abort();
      const controller = new AbortController();
      briefImageAbortRef.current = controller;

      const id = existingId ?? `canvas_vis_${Date.now()}`;
      setBriefPanelOpen(true);
      setCanvasValidationError(null);
      setSuggestError(null);
      setVisualRef({
        id,
        prepared,
        status: 'analyzing',
        analysis: null,
        errorMessage: null,
      });

      try {
        const trimmedNotes = idea.trim();
        const analysis = await api.analyzeScreenshot(
          {
            imageBase64: prepared.base64,
            mimeType: prepared.mimeType,
            notes:
              trimmedNotes.length > 0 && trimmedNotes.length <= 1000 ? trimmedNotes : undefined,
            target,
            mode,
          },
          controller.signal
        );

        setVisualRef({
          id,
          prepared,
          status: 'ready',
          analysis,
          errorMessage: null,
        });

        onIdeaChange(analysis.structuredIdea);
        const resolvedTarget =
          analysis.suggestedTarget && !userPickedTargetRef.current
            ? analysis.suggestedTarget
            : target;
        if (analysis.suggestedTarget && !userPickedTargetRef.current) {
          setTarget(analysis.suggestedTarget);
        }

        onNotify('Generated website build prompt from image with Gemini');

        // Also match visual canvas blocks automatically for the generated website prompt
        suggestAbortRef.current?.abort();
        const suggestController = new AbortController();
        suggestAbortRef.current = suggestController;
        setSuggestLoading(true);
        try {
          const suggested = await api.suggestCanvasBlocks(
            {
              idea: analysis.structuredIdea,
              target: resolvedTarget,
              availableBlocks: CANVAS_BLOCK_CATALOG.map((b) => ({
                id: b.id,
                name: b.name,
                category: b.category,
              })),
            },
            suggestController.signal
          );
          setSuggestions(suggested);
          setPaletteFilter('suggested');
        } catch {
          // Non-fatal: the generated website prompt is already loaded in Idea Brief
        } finally {
          setSuggestLoading(false);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Could not generate prompt from image. Please retry.';
        setVisualRef({
          id,
          prepared,
          status: 'error',
          analysis: null,
          errorMessage: message,
        });
        setCanvasValidationError(message);
      } finally {
        if (briefImageAbortRef.current === controller) {
          briefImageAbortRef.current = null;
        }
      }
    },
    [idea, mode, onIdeaChange, onNotify, target]
  );

  const handleProcessBriefImage = useCallback(
    async (file: File) => {
      if (generator.isBusy) return;
      setCanvasValidationError(null);
      try {
        const prepared = await prepareImageForAnalysis(file);
        await runBriefVisualAnalysis(prepared);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Please upload a PNG, JPEG, WebP, or GIF image.';
        setCanvasValidationError(msg);
        onNotify(msg);
      }
    },
    [generator.isBusy, onNotify, runBriefVisualAnalysis]
  );

  const handleBriefImageInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void handleProcessBriefImage(file);
    e.target.value = '';
  };

  const handleRemoveBriefVisualRef = useCallback(() => {
    briefImageAbortRef.current?.abort();
    briefImageAbortRef.current = null;
    setVisualRef(null);
  }, []);

  // One-click place & wire all AI-suggested blocks onto the canvas with smooth flow animation
  const handleApplyAllSuggested = useCallback(() => {
    if (!suggestions || suggestions.recommendedBlockIds.length === 0) return;

    const existingByBlockId = new Map<string, CanvasNode>();
    for (const n of nodes) {
      if (!existingByBlockId.has(n.blockId)) {
        existingByBlockId.set(n.blockId, n);
      }
    }

    const nextNodes: CanvasNode[] = [...nodes];
    const blockToInstanceId = new Map<string, string>();

    for (const blockId of suggestions.recommendedBlockIds) {
      const existing = existingByBlockId.get(blockId);
      if (existing) {
        blockToInstanceId.set(blockId, existing.instanceId);
      } else if (CANVAS_BLOCK_BY_ID[blockId]) {
        const instanceId = makeInstanceId(blockId);
        nextNodes.push({ instanceId, blockId, x: 80, y: 80 });
        blockToInstanceId.set(blockId, instanceId);
      }
    }

    const laidOutNodes = computeAutoLayout(nextNodes);

    setEdges((prev) => {
      const merged = [...prev];
      for (const conn of suggestions.suggestedConnections) {
        const fromId = blockToInstanceId.get(conn.from);
        const toId = blockToInstanceId.get(conn.to);
        if (!fromId || !toId || fromId === toId) continue;
        const exists = merged.some((e) => e.fromNodeId === fromId && e.toNodeId === toId);
        if (!exists) {
          const safeLabel = (CONNECTION_LABELS as readonly string[]).includes(conn.label)
            ? (conn.label as ConnectionLabel)
            : 'flows into';
          merged.push({
            id: `edge_${fromId}_${toId}_${Math.random().toString(36).slice(2, 6)}`,
            fromNodeId: fromId,
            toNodeId: toId,
            label: safeLabel,
          });
        }
      }
      return merged;
    });

    animateCanvasTransform(laidOutNodes, computeFitViewport(laidOutNodes), 520);
    setCanvasValidationError(null);
    onNotify('Placed suggested blocks & starter connections on canvas');
  }, [animateCanvasTransform, computeFitViewport, nodes, onNotify, suggestions]);

  // Compile placed blocks + connectors (or direct idea brief if no blocks placed) into an optimized prompt
  const handleGenerateFromCanvas = useCallback(() => {
    const trimmed = idea.trim();
    if (!trimmed) return;
    if (trimmed.length > 4000) {
      setCanvasValidationError('Idea brief must be 4,000 characters or fewer.');
      return;
    }

    if (onCanGenerate && !onCanGenerate(1)) {
      return;
    }

    setCanvasValidationError(null);
    setSuggestError(null);
    setSynthesisIndex(0);
    setActiveWindow('output');

    if (nodes.length === 0) {
      const attachmentContext =
        attachments.length > 0
          ? `Attached Context: ${attachments.map((a) => `${a.name} (${a.summary})`).join('; ')}`
          : undefined;
      void generator.generate({
        idea: trimmed,
        target,
        mode,
        contextSummary: attachmentContext,
      });
      return;
    }

    const contextSummary = buildCanvasContextSummary(nodes, edges, attachments);
    const canvasArchitecture: CanvasArchitectureDTO = {
      nodes: nodes.map((n) => ({
        instanceId: n.instanceId,
        blockId: n.blockId,
        x: Math.round(n.x),
        y: Math.round(n.y),
        ...(n.note?.trim() ? { note: n.note.trim() } : {}),
      })),
      edges: edges.map((e) => ({
        id: e.id,
        fromNodeId: e.fromNodeId,
        toNodeId: e.toNodeId,
        label: e.label,
      })),
    };

    void generator.generate({
      idea: trimmed,
      target,
      mode,
      contextSummary,
      canvasArchitecture,
    });
  }, [attachments, edges, generator, idea, mode, nodes, onCanGenerate, target]);

  // Canvas pointer handlers (panning, dragging nodes, dragging wire connections)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    cancelLayoutAnimation();
    // Clicking empty canvas cancels active connection mode or selection
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    if (connectingFromId) {
      setConnectingFromId(null);
      setDraftCursorWorld(null);
      return;
    }

    dragInteractionRef.current = {
      type: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: panRef.current.x,
      startPanY: panRef.current.y,
    };
    pendingPanRef.current = null;
    setIsPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const interaction = dragInteractionRef.current;
    if (connectingFromId) {
      setDraftCursorWorld(clientToWorld(e.clientX, e.clientY));
    }
    if (!interaction) return;

    if (interaction.type === 'pan') {
      // Direct GPU transform update on DOM during pan — zero React re-renders while panning!
      const nextX = Math.round(interaction.startPanX + (e.clientX - interaction.startClientX));
      const nextY = Math.round(interaction.startPanY + (e.clientY - interaction.startClientY));
      pendingPanRef.current = { x: nextX, y: nextY };
      panRef.current = { x: nextX, y: nextY };
      if (worldLayerRef.current) {
        worldLayerRef.current.style.transform = `translate3d(${nextX}px, ${nextY}px, 0) scale(${zoomRef.current})`;
      }
      if (canvasViewportRef.current) {
        canvasViewportRef.current.style.backgroundPosition = `${nextX}px ${nextY}px`;
      }
      return;
    }

    if (interaction.type === 'node') {
      // Coalesce high-frequency mouse/trackpad moves to at most one React update per animation frame
      const dx = (e.clientX - interaction.startClientX) / zoomRef.current;
      const dy = (e.clientY - interaction.startClientY) / zoomRef.current;
      pendingNodePosRef.current = {
        nodeId: interaction.nodeId,
        x: Math.round(interaction.startNodeX + dx),
        y: Math.round(interaction.startNodeY + dy),
      };
      if (pendingDragRafRef.current === null) {
        pendingDragRafRef.current = window.requestAnimationFrame(() => {
          pendingDragRafRef.current = null;
          const pending = pendingNodePosRef.current;
          if (!pending) return;
          pendingNodePosRef.current = null;
          setNodes((prev) =>
            prev.map((n) =>
              n.instanceId === pending.nodeId ? { ...n, x: pending.x, y: pending.y } : n
            )
          );
        });
      }
      return;
    }

    if (interaction.type === 'wire') {
      setDraftCursorWorld(clientToWorld(e.clientX, e.clientY));
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const interaction = dragInteractionRef.current;
    if (!interaction) return;

    if (interaction.type === 'pan' && pendingPanRef.current) {
      const committed = pendingPanRef.current;
      pendingPanRef.current = null;
      setPan(committed);
    }

    if (interaction.type === 'node') {
      if (pendingDragRafRef.current !== null) {
        window.cancelAnimationFrame(pendingDragRafRef.current);
        pendingDragRafRef.current = null;
      }
      const pending = pendingNodePosRef.current;
      if (pending) {
        pendingNodePosRef.current = null;
        setNodes((prev) =>
          prev.map((n) =>
            n.instanceId === pending.nodeId ? { ...n, x: pending.x, y: pending.y } : n
          )
        );
      }
    }

    if (interaction.type === 'wire') {
      // Check if released over another block node
      const targetEl = document.elementFromPoint(e.clientX, e.clientY);
      const nodeEl = targetEl?.closest<HTMLElement>('[data-canvas-node-id]');
      const targetNodeId = nodeEl?.dataset.canvasNodeId;
      if (targetNodeId && targetNodeId !== interaction.fromNodeId) {
        createConnection(interaction.fromNodeId, targetNodeId);
        setConnectingFromId(null);
        setDraftCursorWorld(null);
      }
      // If user clicked (didn't drag onto another node), keep click-to-connect active so they can click target!
    }

    dragInteractionRef.current = null;
    setIsPanning(false);
    setDraggingNodeId(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setZoom((prev) => Number(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev + delta)).toFixed(2)));
    }
  };

  const handleNodePointerDown = (e: React.PointerEvent<HTMLDivElement>, node: CanvasNode) => {
    e.stopPropagation();
    cancelLayoutAnimation();

    // If user is in click-to-connect mode, clicking a different node connects immediately!
    if (connectingFromId && connectingFromId !== node.instanceId) {
      createConnection(connectingFromId, node.instanceId);
      setConnectingFromId(null);
      setDraftCursorWorld(null);
      return;
    }

    setSelectedNodeId(node.instanceId);
    setSelectedEdgeId(null);
    setDraggingNodeId(node.instanceId);
    dragInteractionRef.current = {
      type: 'node',
      nodeId: node.instanceId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startNodeX: node.x,
      startNodeY: node.y,
    };
    canvasViewportRef.current?.setPointerCapture(e.pointerId);
  };

  const handleOutputPortPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    node: CanvasNode
  ) => {
    e.stopPropagation();
    if (connectingFromId === node.instanceId) {
      setConnectingFromId(null);
      setDraftCursorWorld(null);
      return;
    }
    setConnectingFromId(node.instanceId);
    setDraftCursorWorld(getPortPosition(node, 'out'));
    dragInteractionRef.current = { type: 'wire', fromNodeId: node.instanceId };
    canvasViewportRef.current?.setPointerCapture(e.pointerId);
  };

  const handleInputPortClick = (e: React.MouseEvent<HTMLButtonElement>, node: CanvasNode) => {
    e.stopPropagation();
    if (connectingFromId && connectingFromId !== node.instanceId) {
      createConnection(connectingFromId, node.instanceId);
      setConnectingFromId(null);
      setDraftCursorWorld(null);
    }
  };

  // Drag-and-drop from right palette onto canvas (crisp custom drag ghost + smooth canvas drop preview)
  const handlePaletteDragStart = useCallback(
    (e: React.DragEvent<HTMLElement>, blockId: string) => {
      e.dataTransfer.setData(DND_MIME, blockId);
      e.dataTransfer.setData('text/plain', blockId);
      e.dataTransfer.effectAllowed = 'copy';
      setDraggingBlockId(blockId);

      const def = CANVAS_BLOCK_BY_ID[blockId];
      if (def && typeof document !== 'undefined') {
        const cat = CATEGORY_MAP[def.category];
        const isDark = document.documentElement.classList.contains('dark');
        const ghost = document.createElement('div');
        ghost.style.position = 'fixed';
        ghost.style.top = '-9999px';
        ghost.style.left = '-9999px';
        ghost.style.pointerEvents = 'none';
        ghost.style.display = 'flex';
        ghost.style.alignItems = 'center';
        ghost.style.gap = '9px';
        ghost.style.padding = '9px 14px';
        ghost.style.borderRadius = '14px';
        ghost.style.border = `1.5px solid ${cat.accentHex}`;
        ghost.style.background = isDark ? '#1c1c25' : '#ffffff';
        ghost.style.color = isDark ? '#f8fafc' : '#0f172a';
        ghost.style.boxShadow = `0 12px 28px rgba(0, 0, 0, 0.25), 0 0 18px ${cat.accentHex}44`;
        ghost.style.fontFamily = 'inherit';
        ghost.style.fontSize = '12.5px';
        ghost.style.fontWeight = '600';

        const dot = document.createElement('span');
        dot.style.width = '9px';
        dot.style.height = '9px';
        dot.style.borderRadius = '9999px';
        dot.style.background = cat.accentHex;
        dot.style.boxShadow = `0 0 10px ${cat.accentHex}`;

        const label = document.createElement('span');
        label.textContent = def.name;

        ghost.appendChild(dot);
        ghost.appendChild(label);
        document.body.appendChild(ghost);
        e.dataTransfer.setDragImage(ghost, 96, 20);
        window.requestAnimationFrame(() => {
          ghost.remove();
        });
      }
    },
    []
  );

  const handlePaletteDragEnd = useCallback(() => {
    setDraggingBlockId(null);
    setDragGhostWorldPos(null);
    setIsDragOverCanvas(false);
  }, []);

  const handleToggleBlocksPanel = useCallback(() => {
    setBlocksPanelOpen((prev) => !prev);
  }, []);

  const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOverCanvas) setIsDragOverCanvas(true);
    setDragGhostWorldPos(clientToWorld(e.clientX, e.clientY));
  };

  const handleCanvasDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOverCanvas(false);
      setDragGhostWorldPos(null);
    }
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOverCanvas(false);
    setDraggingBlockId(null);
    setDragGhostWorldPos(null);
    const blockId = e.dataTransfer.getData(DND_MIME) || e.dataTransfer.getData('text/plain');
    if (blockId && CANVAS_BLOCK_BY_ID[blockId]) {
      const worldPos = clientToWorld(e.clientX, e.clientY);
      addBlockToCanvas(blockId, worldPos);
    }
  };

  // Derived palette data — key placedCounts on block IDs only so moving/arranging nodes NEVER re-renders the 51-block palette
  const suggestedIdSet = useMemo(
    () => new Set(suggestions?.recommendedBlockIds ?? []),
    [suggestions]
  );

  const placedBlockSignature = nodes.map((n) => n.blockId).sort().join('|');
  const placedCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!placedBlockSignature) return counts;
    for (const blockId of placedBlockSignature.split('|')) {
      counts[blockId] = (counts[blockId] ?? 0) + 1;
    }
    return counts;
  }, [placedBlockSignature]);

  const filteredGroupedBlocks = useMemo(() => {
    const query = blockSearch.trim().toLowerCase();
    const matches = CANVAS_BLOCK_CATALOG.filter((b) => {
      if (paletteFilter === 'suggested' && !suggestedIdSet.has(b.id)) return false;
      if (
        paletteFilter !== 'all' &&
        paletteFilter !== 'suggested' &&
        b.category !== paletteFilter
      ) {
        return false;
      }
      if (!query) return true;
      return (
        b.name.toLowerCase().includes(query) ||
        b.shortDesc.toLowerCase().includes(query) ||
        CATEGORY_MAP[b.category].label.toLowerCase().includes(query) ||
        b.tags.some((t) => t.toLowerCase().includes(query))
      );
    });

    const groups: Array<{ category: CanvasBlockCategoryId; items: CanvasBlockDefinition[] }> = [];
    for (const cat of CANVAS_BLOCK_CATEGORIES) {
      const items = matches.filter((b) => b.category === cat.id);
      if (items.length > 0) {
        groups.push({ category: cat.id, items });
      }
    }
    return groups;
  }, [blockSearch, paletteFilter, suggestedIdSet]);

  const nodeMap = useMemo(
    () => new Map<string, CanvasNode>(nodes.map((n) => [n.instanceId, n])),
    [nodes]
  );

  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) ?? null : null;
  const hasGeneratedOutput =
    generator.isBusy || Boolean(generator.result) || Boolean(generator.error) || Boolean(generator.streamedText);
  const isOutputSaved = Boolean(generator.result && savedPromptIds.has(generator.result.id));
  const activeSynthesisStage =
    CANVAS_SYNTHESIS_STAGES[synthesisIndex] ?? CANVAS_SYNTHESIS_STAGES[0];
  const showSynthesisSpotlight =
    activeWindow === 'output' && generator.status === 'loading' && !generator.streamedText;

  return (
    <div className="flex w-full min-w-0 flex-col gap-3.5">
      {/* Subtle Editing Loaded Architecture Banner */}
      {editingBannerText && activeWindow === 'canvas' && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#7c5cff]/30 bg-[#7c5cff]/[0.07] px-4 py-2.5 text-[12.5px] text-slate-800 dark:border-[#7c5cff]/35 dark:bg-[#7c5cff]/[0.12] dark:text-white/90">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#6d4aff] dark:text-[#b5a3ff]" />
            <span>{editingBannerText}</span>
          </div>
          <button
            type="button"
            onClick={() => setEditingBannerText(null)}
            aria-label="Dismiss editing banner"
            className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-white/55 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Persistent Window Switcher Bar (switch effortlessly between Architecture Canvas & Generated Prompt Output Window) */}
      {hasGeneratedOutput && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-900/[0.08] bg-white/95 px-4 py-2.5 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#151518]/95">
          <div className="flex items-center gap-2.5 text-[12.5px] text-slate-600 dark:text-white/65">
            {activeWindow === 'output' && (
              <button
                type="button"
                onClick={() => setActiveWindow('canvas')}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-900/12 bg-slate-50 px-3 text-[12.5px] font-medium text-slate-800 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/12 dark:bg-white/[0.05] dark:text-white/90 dark:hover:bg-white/[0.1]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Canvas</span>
              </button>
            )}
            <span className="hidden sm:inline text-slate-500 dark:text-white/45">
              {nodes.length} blocks · {edges.length} connections preserved
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Canvas workspace window"
            className="inline-flex items-center rounded-xl border border-slate-900/[0.09] bg-slate-100/80 p-0.5 dark:border-white/[0.09] dark:bg-white/[0.04]"
          >
            {(
              [
                { id: 'canvas', label: 'Architecture Canvas' },
                { id: 'output', label: generator.isBusy ? 'Prompt Output (Forging…)' : 'Prompt Output' },
              ] as const
            ).map((win) => {
              const active = activeWindow === win.id;
              return (
                <button
                  key={win.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveWindow(win.id)}
                  className={`relative h-8 rounded-[9px] px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                    active
                      ? 'text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-white/60 dark:hover:text-white/95'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="pf-canvas-window-switch"
                      transition={prefersReducedMotion ? { duration: 0 } : SPRING_TACTILE}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[9px] bg-slate-900 dark:bg-[#7c5cff]"
                    />
                  )}
                  <span className="relative z-10">{win.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {/* WINDOW 1: Full-Width Expansive Canvas with Overlaid Right Feature Blocks Sidebar & Bottom-Right Idea Brief */}
        {activeWindow === 'canvas' ? (
          <motion.div
            key="canvas-window-workspace"
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: MOTION_EASE_OUT }}
            className="w-full min-w-0"
          >
            {/* Full-Width Movable Infinite Dot-Grid Canvas Stage extending to the rightmost edge */}
            <section
              aria-label="Movable website architecture canvas"
              className={`relative h-[clamp(500px,calc(100dvh-145px),860px)] w-full min-w-0 overflow-hidden rounded-[22px] border bg-white shadow-[0_14px_40px_rgba(15,23,42,0.08)] transition-colors sm:rounded-[26px] lg:h-[clamp(580px,calc(100dvh-158px),880px)] dark:bg-[#111114] dark:shadow-[0_20px_54px_rgba(0,0,0,0.48)] ${
                isDragOverCanvas
                  ? 'border-[#7c5cff] ring-2 ring-[#7c5cff]/30'
                  : 'border-slate-900/[0.09] dark:border-white/[0.09]'
              }`}
            >
              {/* Interactive Canvas Viewport */}
              <div
                ref={canvasViewportRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onWheel={handleCanvasWheel}
                onDragOver={handleCanvasDragOver}
                onDragLeave={handleCanvasDragLeave}
                onDrop={handleCanvasDrop}
                className={`relative h-full w-full select-none overflow-hidden ${
                  isPanning ? 'cursor-grabbing' : connectingFromId ? 'cursor-crosshair' : 'cursor-grab'
                }`}
                style={{
                  backgroundImage:
                    'radial-gradient(circle, rgba(124, 92, 255, 0.22) 1.15px, transparent 1.15px)',
                  backgroundSize: `${Math.round(24 * zoom)}px ${Math.round(24 * zoom)}px`,
                  backgroundPosition: `${pan.x}px ${pan.y}px`,
                }}
              >
                {/* Top-Left Floating Canvas Toolbar (Zoom, AI Arrange & Wire, Fit, Clear) */}
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute top-2.5 left-2.5 z-20 flex max-w-[calc(100%-1.25rem)] flex-wrap items-center gap-1 rounded-2xl border border-slate-900/[0.09] bg-white/95 p-1.5 shadow-sm sm:top-3.5 sm:left-3.5 sm:gap-1.5 dark:border-white/[0.1] dark:bg-[#18181d]/95"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((z) => Number(Math.max(MIN_ZOOM, z - 0.12).toFixed(2)))
                    }
                    aria-label="Zoom out"
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-950 dark:text-white/65 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[42px] text-center font-mono text-[11.5px] font-medium text-slate-700 tabular-nums dark:text-white/80">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((z) => Number(Math.min(MAX_ZOOM, z + 0.12).toFixed(2)))
                    }
                    aria-label="Zoom in"
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-900/[0.06] hover:text-slate-950 dark:text-white/65 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>

                  <span className="mx-0.5 h-4 w-px bg-slate-900/10 dark:bg-white/10" />

                  <button
                    type="button"
                    onClick={() => void handleAutoLayout()}
                    disabled={nodes.length === 0 || arrangeLoading}
                    title="Analyze your idea architecture with Gemini, arrange blocks, and auto-connect workflow"
                    className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-medium transition-colors disabled:opacity-35 ${
                      arrangeLoading
                        ? 'bg-[#7c5cff]/14 text-[#5c3aff] dark:bg-[#7c5cff]/25 dark:text-[#c8b9ff]'
                        : 'text-slate-700 hover:bg-slate-900/[0.06] dark:text-white/80 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    {arrangeLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7c5cff]" />
                    ) : (
                      <LayoutGrid className="h-3.5 w-3.5 text-[#7c5cff]" />
                    )}
                    <span className="hidden sm:inline">
                      {arrangeLoading ? 'Arranging…' : 'Arrange'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleFitView}
                    disabled={nodes.length === 0}
                    title="Fit all blocks into view"
                    className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.06] disabled:opacity-35 dark:text-white/75 dark:hover:bg-white/[0.08]"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Fit</span>
                  </button>

                  {nodes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        cancelLayoutAnimation();
                        setNodes([]);
                        setEdges([]);
                        setSelectedNodeId(null);
                        setSelectedEdgeId(null);
                        setConnectingFromId(null);
                      }}
                      title="Clear all blocks from canvas"
                      className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11.5px] font-medium text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Active Connection Guidance Banner */}
                <AnimatePresence>
                  {connectingFromId && (
                    <motion.div
                      initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="absolute top-3.5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-[#7c5cff]/40 bg-[#7c5cff]/15 px-3 py-1.5 text-[12px] font-medium text-[#5c3aff] dark:text-[#c7b8ff]"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Click any target block to connect</span>
                      <button
                        type="button"
                        onClick={() => {
                          setConnectingFromId(null);
                          setDraftCursorWorld(null);
                        }}
                        className="ml-1 rounded-md p-0.5 hover:bg-[#7c5cff]/20"
                        aria-label="Cancel connection"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Empty Canvas Onboarding Hint (positioned in clear canvas area away from right-side overlays) */}
                {nodes.length === 0 && (
                  <div
                    className={`pointer-events-none absolute inset-0 flex items-start justify-center px-4 pt-16 sm:items-center sm:px-6 sm:pt-0 sm:pb-10 ${
                      blocksPanelOpen || briefPanelOpen ? 'md:pr-[324px]' : 'md:pr-16'
                    }`}
                  >
                    <div className="max-w-[380px] rounded-2xl border border-dashed border-slate-900/15 bg-white/90 px-4 py-4 text-center sm:px-6 sm:py-5 dark:border-white/15 dark:bg-[#17171c]/90">
                      <p className="font-display text-[19px] font-semibold leading-[1.18] text-slate-900 sm:text-[24px] dark:text-white/95">
                        Map your website architecture
                      </p>
                      <p className="mt-1.5 text-[12px] leading-[1.55] text-slate-600 sm:mt-2 sm:text-[13px] dark:text-white/55">
                        Open Feature Blocks to add modules, upload a website image or write your brief,
                        and click Arrange to wire the workflow automatically.
                      </p>
                    </div>
                  </div>
                )}

                {/* Transformed World Layer (GPU-accelerated Bézier Connectors + Placed Block Cards) */}
                <div
                  ref={worldLayerRef}
                  className="pointer-events-none absolute inset-0 origin-top-left will-change-transform"
                  style={{
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  }}
                >
                  {/* Pure-CSS Animated SVG Bezier Connector Layer with Dual-Block Gradient Glow */}
                  <svg
                    className="pointer-events-none absolute inset-0 overflow-visible"
                    width="1"
                    height="1"
                  >
                    <defs>
                      <filter
                        id="pf-edge-glow"
                        x="-45%"
                        y="-45%"
                        width="190%"
                        height="190%"
                      >
                        <feGaussianBlur stdDeviation="3.6" result="blur" />
                      </filter>
                      <filter
                        id="pf-edge-glow-active"
                        x="-55%"
                        y="-55%"
                        width="210%"
                        height="210%"
                      >
                        <feGaussianBlur stdDeviation="5.2" result="blur" />
                      </filter>

                      <marker
                        id="pf-arrow"
                        markerWidth="10"
                        markerHeight="10"
                        refX="8"
                        refY="5"
                        orient="auto"
                        markerUnits="userSpaceOnUse"
                      >
                        <path d="M 0 1 L 8 5 L 0 9 z" fill="#7c5cff" />
                      </marker>
                      {CANVAS_BLOCK_CATEGORIES.map((cat) => (
                        <marker
                          key={`arrow-${cat.id}`}
                          id={`pf-arrow-cat-${cat.id}`}
                          markerWidth="10"
                          markerHeight="10"
                          refX="8"
                          refY="5"
                          orient="auto"
                          markerUnits="userSpaceOnUse"
                        >
                          <path d="M 0 1 L 8 5 L 0 9 z" fill={cat.accentHex} />
                        </marker>
                      ))}

                      {/* Per-Edge Dual-Block Gradient Definitions (userSpaceOnUse avoids flat-line collapse) */}
                      {edges.map((edge) => {
                        const fromNode = nodeMap.get(edge.fromNodeId);
                        const toNode = nodeMap.get(edge.toNodeId);
                        if (!fromNode || !toNode) return null;
                        const start = getPortPosition(fromNode, 'out');
                        const end = getPortPosition(toNode, 'in');
                        const safeEndX =
                          start.x === end.x && start.y === end.y ? end.x + 1 : end.x;
                        const fromCatId = CANVAS_BLOCK_BY_ID[fromNode.blockId]?.category;
                        const toCatId = CANVAS_BLOCK_BY_ID[toNode.blockId]?.category;
                        const fromColor = fromCatId
                          ? CATEGORY_MAP[fromCatId].accentHex
                          : '#6366f1';
                        const toColor = toCatId
                          ? CATEGORY_MAP[toCatId].accentHex
                          : '#14b8a6';
                        const midColor = blendHex(fromColor, toColor, 0.5);

                        return (
                          <React.Fragment key={`defs-${edge.id}`}>
                            <linearGradient
                              id={`pf-edge-grad-${edge.id}`}
                              gradientUnits="userSpaceOnUse"
                              x1={start.x}
                              y1={start.y}
                              x2={safeEndX}
                              y2={end.y}
                            >
                              <stop offset="0%" stopColor={fromColor} />
                              <stop offset="50%" stopColor={midColor} />
                              <stop offset="100%" stopColor={toColor} />
                            </linearGradient>
                            <linearGradient
                              id={`pf-edge-pulse-${edge.id}`}
                              gradientUnits="userSpaceOnUse"
                              x1={start.x}
                              y1={start.y}
                              x2={safeEndX}
                              y2={end.y}
                            >
                              <stop
                                offset="0%"
                                stopColor={blendHex(fromColor, '#ffffff', 0.42)}
                              />
                              <stop
                                offset="50%"
                                stopColor={blendHex(midColor, '#ffffff', 0.72)}
                              />
                              <stop
                                offset="100%"
                                stopColor={blendHex(toColor, '#ffffff', 0.42)}
                              />
                            </linearGradient>
                          </React.Fragment>
                        );
                      })}

                      {/* Live Rubber-Band Wire Gradient */}
                      {connectingFromId &&
                        draftCursorWorld &&
                        (() => {
                          const fromNode = nodeMap.get(connectingFromId);
                          if (!fromNode) return null;
                          const start = getPortPosition(fromNode, 'out');
                          const safeEndX =
                            start.x === draftCursorWorld.x && start.y === draftCursorWorld.y
                              ? draftCursorWorld.x + 1
                              : draftCursorWorld.x;
                          const fromCatId = CANVAS_BLOCK_BY_ID[fromNode.blockId]?.category;
                          const fromColor = fromCatId
                            ? CATEGORY_MAP[fromCatId].accentHex
                            : '#7c5cff';
                          return (
                            <linearGradient
                              id="pf-draft-wire-grad"
                              gradientUnits="userSpaceOnUse"
                              x1={start.x}
                              y1={start.y}
                              x2={safeEndX}
                              y2={draftCursorWorld.y}
                            >
                              <stop offset="0%" stopColor={fromColor} />
                              <stop offset="100%" stopColor="#a78bfa" />
                            </linearGradient>
                          );
                        })()}
                    </defs>

                    <AnimatePresence initial={false}>
                      {edges.map((edge) => {
                        const fromNode = nodeMap.get(edge.fromNodeId);
                        const toNode = nodeMap.get(edge.toNodeId);
                        if (!fromNode || !toNode) return null;
                        const start = getPortPosition(fromNode, 'out');
                        const end = getPortPosition(toNode, 'in');
                        const path = buildCubicPath(start.x, start.y, end.x, end.y);
                        const isSelected = selectedEdgeId === edge.id;
                        const toCatId = CANVAS_BLOCK_BY_ID[toNode.blockId]?.category;
                        const gradUrl = `url(#pf-edge-grad-${edge.id})`;
                        const pulseUrl = `url(#pf-edge-pulse-${edge.id})`;
                        const markerUrl = toCatId
                          ? `url(#pf-arrow-cat-${toCatId})`
                          : 'url(#pf-arrow)';

                        return (
                          <motion.g
                            key={edge.id}
                            initial={prefersReducedMotion ? false : { opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.22 }}
                            className="pointer-events-auto"
                          >
                            {/* Wide invisible hit target for easy click selection */}
                            <path
                              d={path}
                              fill="none"
                              stroke="transparent"
                              strokeWidth={20}
                              className="cursor-pointer"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                setSelectedEdgeId(edge.id);
                                setSelectedNodeId(null);
                              }}
                            />

                            {/* Soft outer ambient gradient glow blending previous & next block colors */}
                            <path
                              d={path}
                              fill="none"
                              stroke={gradUrl}
                              strokeOpacity={isSelected ? 0.56 : 0.36}
                              strokeWidth={isSelected ? 12 : 9}
                              strokeLinecap="round"
                              filter={
                                isSelected ? 'url(#pf-edge-glow-active)' : 'url(#pf-edge-glow)'
                              }
                              className="pointer-events-none pf-wire-glow-pulse"
                            />

                            {/* Tight luminous inner gradient bloom */}
                            <path
                              d={path}
                              fill="none"
                              stroke={gradUrl}
                              strokeOpacity={isSelected ? 0.52 : 0.3}
                              strokeWidth={isSelected ? 5.8 : 4.4}
                              strokeLinecap="round"
                              className="pointer-events-none"
                            />

                            {/* Crisp primary dual-block gradient connector wire */}
                            <path
                              d={path}
                              fill="none"
                              stroke={gradUrl}
                              strokeOpacity={isSelected ? 1 : 0.94}
                              strokeWidth={isSelected ? 3.1 : 2.35}
                              strokeLinecap="round"
                              markerEnd={markerUrl}
                              className="pointer-events-none pf-wire-draw"
                            />

                            {/* Pure-CSS smooth directional energy flow along the dual-gradient curve */}
                            {!prefersReducedMotion && (
                              <path
                                d={path}
                                fill="none"
                                stroke={pulseUrl}
                                strokeOpacity={isSelected ? 0.98 : 0.78}
                                strokeWidth={isSelected ? 2.5 : 1.9}
                                strokeLinecap="round"
                                strokeDasharray="6 18"
                                className={`pointer-events-none pf-wire-flow ${
                                  isSelected ? 'pf-wire-flow-active' : ''
                                }`}
                              />
                            )}
                          </motion.g>
                        );
                      })}
                    </AnimatePresence>

                    {/* Live glowing rubber-band wire while connecting */}
                    {connectingFromId &&
                      draftCursorWorld &&
                      (() => {
                        const fromNode = nodeMap.get(connectingFromId);
                        if (!fromNode) return null;
                        const start = getPortPosition(fromNode, 'out');
                        const path = buildCubicPath(
                          start.x,
                          start.y,
                          draftCursorWorld.x,
                          draftCursorWorld.y
                        );
                        return (
                          <g className="pointer-events-none">
                            <path
                              d={path}
                              fill="none"
                              stroke="url(#pf-draft-wire-grad)"
                              strokeOpacity={0.42}
                              strokeWidth={9}
                              strokeLinecap="round"
                              filter="url(#pf-edge-glow)"
                            />
                            <path
                              d={path}
                              fill="none"
                              stroke="url(#pf-draft-wire-grad)"
                              strokeWidth={2.4}
                              strokeDasharray="6 5"
                              strokeLinecap="round"
                            />
                          </g>
                        );
                      })()}
                  </svg>

                  {/* Edge Midpoint Labels & Controls (smooth appear/delete transitions) */}
                  <AnimatePresence initial={false}>
                    {edges.map((edge) => {
                      const fromNode = nodeMap.get(edge.fromNodeId);
                      const toNode = nodeMap.get(edge.toNodeId);
                      if (!fromNode || !toNode) return null;
                      const start = getPortPosition(fromNode, 'out');
                      const end = getPortPosition(toNode, 'in');
                      const midX = (start.x + end.x) / 2;
                      const midY = (start.y + end.y) / 2;
                      const isSelected = selectedEdgeId === edge.id;
                      const fromCatId = CANVAS_BLOCK_BY_ID[fromNode.blockId]?.category;
                      const toCatId = CANVAS_BLOCK_BY_ID[toNode.blockId]?.category;
                      const fromColor = fromCatId
                        ? CATEGORY_MAP[fromCatId].accentHex
                        : '#6366f1';
                      const toColor = toCatId ? CATEGORY_MAP[toCatId].accentHex : '#14b8a6';

                      return (
                        <motion.div
                          key={`label-${edge.id}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.18 }}
                          onPointerDown={(e) => e.stopPropagation()}
                          style={{
                            left: 0,
                            top: 0,
                            transform: `translate3d(${midX}px, ${midY}px, 0) translate(-50%, -50%)`,
                          }}
                          className="pointer-events-auto absolute z-10 flex items-center gap-1"
                        >
                          <motion.div
                            initial={prefersReducedMotion ? false : { scale: 0.84 }}
                            animate={{ scale: 1 }}
                            exit={prefersReducedMotion ? undefined : { scale: 0.84 }}
                            transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
                            className="flex items-center gap-1"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (isSelected) {
                                  cycleEdgeLabel(edge.id);
                                } else {
                                  setSelectedEdgeId(edge.id);
                                  setSelectedNodeId(null);
                                }
                              }}
                              title="Click to select or cycle flow label"
                              style={
                                isSelected
                                  ? {
                                      backgroundImage: `linear-gradient(135deg, ${fromColor}, ${toColor})`,
                                      boxShadow: `0 0 16px ${blendHex(fromColor, toColor, 0.5)}66`,
                                    }
                                  : undefined
                              }
                              className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap shadow-xs transition-[border-color,color,box-shadow,transform] duration-200 hover:scale-105 ${
                                isSelected
                                  ? 'border-white/30 text-white'
                                  : 'border-slate-900/12 bg-white text-slate-700 hover:border-[#7c5cff]/50 dark:border-white/15 dark:bg-[#1b1b22] dark:text-white/80'
                              }`}
                            >
                              {edge.label}
                            </button>
                            {isSelected && (
                              <button
                                type="button"
                                onClick={() => removeEdge(edge.id)}
                                aria-label="Delete connection"
                                className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-white shadow-xs transition-transform hover:scale-110 hover:bg-rose-600"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </motion.div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>

                  {/* Smooth Floating Canvas Drop Target Preview when dragging a block from sidebar */}
                  {isDragOverCanvas &&
                    draggingBlockId &&
                    dragGhostWorldPos &&
                    CANVAS_BLOCK_BY_ID[draggingBlockId] &&
                    (() => {
                      const def = CANVAS_BLOCK_BY_ID[draggingBlockId];
                      const cat = CATEGORY_MAP[def.category];
                      return (
                        <div
                          style={{
                            left: 0,
                            top: 0,
                            transform: `translate3d(${Math.round(dragGhostWorldPos.x - NODE_WIDTH / 2)}px, ${Math.round(dragGhostWorldPos.y - NODE_HEIGHT / 2)}px, 0)`,
                            width: `${NODE_WIDTH}px`,
                            minHeight: `${NODE_HEIGHT}px`,
                            borderColor: cat.accentHex,
                            boxShadow: `0 0 26px ${cat.accentHex}38`,
                          }}
                          className="pointer-events-none absolute z-30 flex items-center gap-2.5 rounded-2xl border-2 border-dashed bg-white/80 p-3.5 backdrop-blur-xs transition-opacity dark:bg-[#191920]/80"
                        >
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                            style={{ backgroundColor: cat.accentSoft, color: cat.accentHex }}
                          >
                            <CanvasBlockIcon name={def.icon} className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white/95">
                              {def.name}
                            </p>
                            <p className="text-[10.5px] font-medium text-slate-500 dark:text-white/55">
                              Release to drop here
                            </p>
                          </div>
                        </div>
                      );
                    })()}

                  {/* Placed Feature Block Nodes (GPU translate3d drag + smooth AnimatePresence add/delete/lift) */}
                  <AnimatePresence initial={false}>
                    {nodes.map((node) => {
                      const def = CANVAS_BLOCK_BY_ID[node.blockId];
                      if (!def) return null;
                      const cat = CATEGORY_MAP[def.category];
                      const isSelected = selectedNodeId === node.instanceId;
                      const isDraggingThisNode = draggingNodeId === node.instanceId;
                      const isConnectSource = connectingFromId === node.instanceId;
                      const isConnectCandidate =
                        Boolean(connectingFromId) && connectingFromId !== node.instanceId;

                      return (
                        <motion.div
                          key={node.instanceId}
                          data-canvas-node-id={node.instanceId}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          onPointerDown={(e) => handleNodePointerDown(e, node)}
                          style={{
                            left: 0,
                            top: 0,
                            transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
                            width: `${NODE_WIDTH}px`,
                            minHeight: `${NODE_HEIGHT}px`,
                            contain: 'layout style',
                          }}
                          className={`pointer-events-auto group absolute ${
                            isSelected || isConnectSource || isDraggingThisNode ? 'z-20' : 'z-10'
                          }`}
                        >
                          <motion.div
                            initial={
                              prefersReducedMotion
                                ? false
                                : { opacity: 0, scale: 0.86, y: 12 }
                            }
                            animate={{
                              opacity: 1,
                              scale: isDraggingThisNode ? 1.03 : 1,
                              y: 0,
                            }}
                            exit={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, scale: 0.84, y: -8 }
                            }
                            transition={{
                              duration: 0.24,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            style={
                              isDraggingThisNode
                                ? {
                                    boxShadow: `0 18px 40px rgba(15,23,42,0.16), 0 0 24px ${cat.accentHex}38`,
                                  }
                                : undefined
                            }
                            className={`relative h-full w-full rounded-2xl border bg-white p-3.5 shadow-[0_8px_22px_rgba(15,23,42,0.08)] transition-[border-color,box-shadow] duration-200 dark:bg-[#191920] dark:shadow-[0_12px_28px_rgba(0,0,0,0.44)] ${
                              isSelected || isConnectSource
                                ? 'border-[#7c5cff] ring-2 ring-[#7c5cff]/25'
                                : isConnectCandidate
                                  ? 'cursor-crosshair border-slate-900/15 hover:border-[#7c5cff] hover:ring-2 hover:ring-[#7c5cff]/30 dark:border-white/15'
                                  : isDraggingThisNode
                                    ? 'cursor-grabbing border-[#7c5cff]/65'
                                    : 'cursor-move border-slate-900/[0.11] hover:border-slate-900/25 dark:border-white/[0.11] dark:hover:border-white/25'
                            }`}
                          >
                            {/* Left Category Color Accent */}
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-3 bottom-3 left-0 w-[3px] rounded-r-full"
                              style={{ backgroundColor: cat.accentHex }}
                            />

                            {/* Input Connector Port (Left) */}
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => handleInputPortClick(e, node)}
                              aria-label={`Connect into ${def.name}`}
                              title="Input connector port"
                              className={`absolute top-1/2 -left-2.5 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border-2 bg-white transition-[transform,border-color,box-shadow] duration-200 hover:scale-125 dark:bg-[#18181f] ${
                                isConnectCandidate
                                  ? 'scale-115 border-[#7c5cff] shadow-[0_0_12px_rgba(124,92,255,0.65)]'
                                  : 'border-slate-300 dark:border-white/30'
                              }`}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: cat.accentHex }}
                              />
                            </button>

                            {/* Output Connector Port (Right — drag or click to connect) */}
                            <button
                              type="button"
                              onPointerDown={(e) => handleOutputPortPointerDown(e, node)}
                              aria-label={`Connect from ${def.name}`}
                              title="Drag or click to connect to another block"
                              style={
                                isConnectSource
                                  ? {
                                      borderColor: cat.accentHex,
                                      backgroundColor: cat.accentHex,
                                      boxShadow: `0 0 16px ${cat.accentHex}aa`,
                                    }
                                  : undefined
                              }
                              className={`absolute top-1/2 -right-2.5 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border-2 transition-[transform,background-color,border-color,box-shadow] duration-200 hover:scale-125 ${
                                isConnectSource
                                  ? 'scale-115 text-white'
                                  : 'border-[#7c5cff]/75 bg-white text-[#7c5cff] hover:bg-[#7c5cff] hover:text-white dark:bg-[#18181f]'
                              }`}
                            >
                              <Plus className="h-2.5 w-2.5 stroke-[2.8]" />
                            </button>

                            {/* Top-Right Corner Border Remove Button */}
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() => removeNode(node.instanceId)}
                              aria-label={`Remove ${def.name}`}
                              title={`Remove ${def.name}`}
                              className="absolute -top-2 -right-2 z-10 flex h-5.5 w-5.5 items-center justify-center rounded-full border border-slate-900/15 bg-white text-slate-500 opacity-0 shadow-xs transition-[opacity,background-color,border-color,color,transform,box-shadow] duration-150 group-hover:opacity-100 hover:scale-110 hover:border-red-500 hover:bg-red-500 hover:text-white hover:shadow-[0_0_12px_rgba(239,68,68,0.55)] active:scale-90 focus:opacity-100 dark:border-white/20 dark:bg-[#1e1e26] dark:text-white/65 dark:hover:border-red-500 dark:hover:bg-red-500 dark:hover:text-white"
                            >
                              <X className="h-3 w-3 stroke-[2.4]" />
                            </button>

                            {/* Block Header */}
                            <div className="flex min-w-0 items-center gap-2 pl-1.5">
                              <span
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                                style={{ backgroundColor: cat.accentSoft, color: cat.accentHex }}
                              >
                                <CanvasBlockIcon name={def.icon} className="h-3.5 w-3.5" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[13px] font-semibold leading-tight text-slate-900 dark:text-white/95">
                                  {def.name}
                                </p>
                                <p className="mt-0.5 text-[10.5px] font-medium text-slate-400 dark:text-white/40">
                                  {cat.label}
                                </p>
                              </div>
                            </div>

                            <p className="mt-2 line-clamp-2 pl-1.5 text-[11.5px] leading-[1.45] text-slate-500 dark:text-white/55">
                              {node.note?.trim() ? node.note : def.shortDesc}
                            </p>
                          </motion.div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>

                {/* Selected Block Quick-Note Bar (Top-Left beneath toolbar) */}
                <AnimatePresence>
                  {selectedNode && CANVAS_BLOCK_BY_ID[selectedNode.blockId] && (
                    <motion.div
                      initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onWheel={(e) => e.stopPropagation()}
                      className="absolute top-13.5 left-2.5 z-20 w-[calc(100%-4.5rem)] max-w-[300px] rounded-2xl border border-slate-900/12 bg-white/95 p-3 shadow-lg backdrop-blur-md sm:top-15 sm:left-3.5 dark:border-white/12 dark:bg-[#191920]/95"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[12px] font-semibold text-slate-900 dark:text-white/90">
                          {CANVAS_BLOCK_BY_ID[selectedNode.blockId].name} note
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedNodeId(null)}
                          className="text-slate-400 hover:text-slate-700 dark:text-white/40 dark:hover:text-white"
                          aria-label="Close block note"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={selectedNode.note ?? ''}
                        onChange={(e) => updateNodeNote(selectedNode.instanceId, e.target.value)}
                        placeholder="Optional detail (e.g. sticky glass bar, 4 links)…"
                        className="mt-2 h-8.5 w-full rounded-xl border border-slate-900/10 bg-slate-50 px-3 text-[12px] text-slate-900 placeholder:text-slate-400 focus:border-[#7c5cff]/60 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-white/90 dark:placeholder:text-white/35"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* OVERLAID RIGHT-SIDE VERTICAL STACK ABOVE CANVAS: Compact Feature Blocks Drawer (Top) + Compact Idea Brief Message Box (Below) */}
                <div className="pointer-events-none absolute top-2.5 right-2.5 bottom-2.5 z-30 flex w-[min(286px,calc(100%-1.25rem))] flex-col items-end justify-between gap-2 sm:top-3.5 sm:right-3.5 sm:bottom-3.5 sm:w-[296px] xl:w-[310px]">
                  <FeatureBlocksDrawer
                    isOpen={blocksPanelOpen}
                    onToggleOpen={handleToggleBlocksPanel}
                    prefersReducedMotion={prefersReducedMotion}
                    blockSearch={blockSearch}
                    onBlockSearchChange={setBlockSearch}
                    paletteFilter={paletteFilter}
                    onPaletteFilterChange={setPaletteFilter}
                    suggestionsCount={suggestions ? suggestions.recommendedBlockIds.length : null}
                    suggestedIdSet={suggestedIdSet}
                    placedCounts={placedCounts}
                    draggingBlockId={draggingBlockId}
                    filteredGroupedBlocks={filteredGroupedBlocks}
                    onAddBlock={addBlockToCanvas}
                    onRemoveBlock={removeLastBlockOfType}
                    onDragStart={handlePaletteDragStart}
                    onDragEnd={handlePaletteDragEnd}
                  />

                  {/* BELOW BLOCK COLLECTION SIDEBAR: Compact Idea Brief & Build Message Box */}
                  <div
                    data-theme-section="textbox"
                    onPointerDown={(e) => e.stopPropagation()}
                    onWheel={(e) => e.stopPropagation()}
                    onDragEnter={(e) => {
                      if (!e.dataTransfer.types.includes('Files')) return;
                      e.preventDefault();
                      briefDragDepthRef.current += 1;
                      setIsDraggingBriefImage(true);
                    }}
                    onDragOver={(e) => {
                      if (draggingBlockId) {
                        e.preventDefault();
                        e.stopPropagation();
                        return;
                      }
                      if (!e.dataTransfer.types.includes('Files')) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                    }}
                    onDragLeave={(e) => {
                      if (!e.dataTransfer.types.includes('Files')) return;
                      e.preventDefault();
                      briefDragDepthRef.current = Math.max(0, briefDragDepthRef.current - 1);
                      if (briefDragDepthRef.current === 0) {
                        setIsDraggingBriefImage(false);
                      }
                    }}
                    onDrop={(e) => {
                      if (draggingBlockId) {
                        e.preventDefault();
                        e.stopPropagation();
                        handlePaletteDragEnd();
                        return;
                      }
                      const droppedImage = extractImageFromDataTransfer(e.dataTransfer);
                      if (!droppedImage) return;
                      e.preventDefault();
                      briefDragDepthRef.current = 0;
                      setIsDraggingBriefImage(false);
                      void handleProcessBriefImage(droppedImage);
                    }}
                    className="pointer-events-auto relative mt-auto flex w-full min-w-0 shrink-0 flex-col overflow-hidden rounded-[18px] border border-slate-900/[0.12] bg-white/95 shadow-[0_16px_38px_rgba(15,23,42,0.13)] backdrop-blur-md dark:border-white/[0.12] dark:bg-[#17171d]/94 dark:shadow-[0_20px_48px_rgba(0,0,0,0.56)]"
                  >
                  {/* Hidden File Input for Website Image Upload */}
                <input
                  ref={briefImageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleBriefImageInput}
                  className="hidden"
                />

                {/* Drag-and-drop Overlay inside Idea Brief Card */}
                <AnimatePresence>
                  {isDraggingBriefImage && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.14 }}
                      className="pointer-events-none absolute inset-1.5 z-30 flex flex-col items-center justify-center rounded-[14px] border-2 border-dashed border-[#7c5cff]/75 bg-white/94 px-3 text-center backdrop-blur-md dark:bg-[#15151c]/94"
                    >
                      <ImagePlus className="mb-1 h-4.5 w-4.5 text-[#7c5cff]" />
                      <p className="text-[12px] font-semibold text-slate-900 dark:text-white/95">
                        Drop website image to generate prompt
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-white/55">
                        Gemini extracts layout, colors &amp; blocks
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Collapsible Brief Header */}
                <div
                  className={`flex items-center justify-between gap-1.5 px-3 py-2 ${
                    briefPanelOpen ? 'border-b border-slate-900/[0.07] dark:border-white/[0.07]' : ''
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <BrandLogo width={18} glow="subtle" thinking={isBusy} />
                    <div className="flex min-w-0 items-center gap-1 text-[12px]">
                      <span className="truncate font-semibold text-slate-900 dark:text-white/95">
                        Idea Brief
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums dark:text-white/40">
                        {nodes.length}b·{edges.length}c
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => briefImageInputRef.current?.click()}
                      disabled={generator.isBusy || isVisualAnalyzing}
                      title="Upload website screenshot or wireframe to generate prompt with Gemini"
                      className={`inline-flex h-6.5 items-center gap-1 rounded-lg border px-1.5 text-[10.5px] font-medium transition-colors disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                        visualRef
                          ? 'border-[#7c5cff]/40 bg-[#7c5cff]/10 text-[#5c3aff] dark:bg-[#7c5cff]/20 dark:text-[#c7b8ff]'
                          : 'border-slate-900/10 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/75 dark:hover:bg-white/[0.1] dark:hover:text-white'
                      }`}
                    >
                      {isVisualAnalyzing ? (
                        <Loader2 className="h-3 w-3 animate-spin text-[#7c5cff]" />
                      ) : (
                        <ImagePlus className="h-3 w-3 text-[#7c5cff]" />
                      )}
                      <span>Image</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBriefPanelOpen((v) => !v)}
                      aria-expanded={briefPanelOpen}
                      aria-label={briefPanelOpen ? 'Minimize idea brief section' : 'Open idea brief section'}
                      title={briefPanelOpen ? 'Shrink Idea Brief' : 'Open Idea Brief'}
                      className={`inline-flex h-6.5 items-center gap-1 rounded-lg border px-1.5 text-[10.5px] font-medium transition-[background-color,border-color,color,transform] duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                        briefPanelOpen
                          ? 'border-slate-900/10 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/75 dark:hover:bg-white/[0.1] dark:hover:text-white'
                          : 'border-[#7c5cff]/35 bg-[#7c5cff]/12 text-[#5c3aff] hover:bg-[#7c5cff]/20 dark:bg-[#7c5cff]/20 dark:text-[#c7b8ff]'
                      }`}
                    >
                      {briefPanelOpen ? (
                        <>
                          <Minimize2 className="h-3 w-3" />
                          <span>Shrink</span>
                        </>
                      ) : (
                        <>
                          <Maximize2 className="h-3 w-3" />
                          <span>Open</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <AnimatePresence initial={false}>
                  {briefPanelOpen && (
                    <motion.div
                      initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: FLOW_EASE_IN_OUT }}
                      className="overflow-hidden"
                    >
                      <div className="max-h-[min(172px,29dvh)] space-y-2 overflow-y-auto p-2.5 sm:max-h-[min(192px,31dvh)] lg:max-h-[min(210px,33dvh)]">
                        {/* Uploaded Website Image Preview & Gemini Prompt Card */}
                        <AnimatePresence initial={false}>
                          {visualRef && (
                            <motion.div
                              key={visualRef.id}
                              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                              transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
                              className="flex items-start gap-2.5 rounded-xl border border-slate-900/[0.09] bg-slate-900/[0.03] p-2 dark:border-white/[0.09] dark:bg-white/[0.04]"
                            >
                              <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-slate-900/10 bg-slate-100 dark:border-white/10 dark:bg-black/40">
                                <img
                                  src={visualRef.prepared.previewUrl}
                                  alt={visualRef.prepared.fileName}
                                  className="h-full w-full object-cover"
                                />
                                {visualRef.status === 'analyzing' && (
                                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/45">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                                  </div>
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[11.5px] font-semibold text-slate-900 dark:text-white/92">
                                  {visualRef.analysis?.title ?? visualRef.prepared.fileName}
                                </p>
                                {visualRef.status === 'analyzing' && (
                                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-white/55">
                                    Generating website prompt with Gemini…
                                  </p>
                                )}
                                {visualRef.status === 'ready' && visualRef.analysis && (
                                  <p className="mt-0.5 line-clamp-1 text-[10.5px] text-slate-500 dark:text-white/50">
                                    {visualRef.analysis.visualSystem}
                                  </p>
                                )}
                                {visualRef.status === 'error' && (
                                  <p className="mt-0.5 text-[10.5px] text-rose-600 dark:text-rose-300">
                                    {visualRef.errorMessage ?? 'Analysis failed.'}
                                  </p>
                                )}
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
                                {visualRef.status === 'ready' && visualRef.analysis && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!visualRef.analysis) return;
                                      onCopy(
                                        visualRef.analysis.structuredIdea,
                                        'Website prompt copied'
                                      );
                                      setCopiedBriefPrompt(true);
                                    }}
                                    title="Copy Gemini website prompt"
                                    className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-900/10 bg-white px-1.5 text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.06] dark:text-white/80 dark:hover:bg-white/[0.12]"
                                  >
                                    {copiedBriefPrompt ? (
                                      <Check className="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <Copy className="h-2.5 w-2.5" />
                                    )}
                                  </button>
                                )}
                                {visualRef.status === 'error' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void runBriefVisualAnalysis(visualRef.prepared, visualRef.id)
                                    }
                                    title="Retry image prompt generation"
                                    className="inline-flex h-6 items-center rounded-md border border-slate-900/10 bg-white px-1.5 text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.06] dark:text-white/80"
                                  >
                                    <RefreshCw className="h-2.5 w-2.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={handleRemoveBriefVisualRef}
                                  aria-label="Remove uploaded image"
                                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-900/10 hover:text-slate-900 dark:text-white/45 dark:hover:bg-white/10 dark:hover:text-white"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Step 1: Idea Brief Textbox (supports typing & Ctrl+V image paste) */}
                        <div>
                          <label htmlFor="canvas-idea-brief" className="sr-only">
                            Website idea brief
                          </label>
                          <textarea
                            id="canvas-idea-brief"
                            rows={2}
                            value={idea}
                            onChange={(e) => {
                              onIdeaChange(e.target.value);
                              if (suggestError) setSuggestError(null);
                              if (canvasValidationError) setCanvasValidationError(null);
                            }}
                            onPaste={(e) => {
                              const pastedImage = extractImageFromDataTransfer(e.clipboardData);
                              if (pastedImage) {
                                e.preventDefault();
                                void handleProcessBriefImage(pastedImage);
                              }
                            }}
                            placeholder="Describe your website idea or paste an image…"
                            className="min-h-[44px] w-full resize-none rounded-lg border border-slate-900/[0.1] bg-slate-50/80 px-2.5 py-1.5 text-[12px] leading-[1.4] text-slate-900 placeholder:text-slate-400 focus:border-[#7c5cff]/65 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7c5cff]/25 lg:min-h-[50px] dark:border-white/[0.1] dark:bg-white/[0.035] dark:text-white/95 dark:placeholder:text-white/35 dark:focus:bg-white/[0.055]"
                          />
                        </div>

                        {/* Compact Target + Density Selectors */}
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label="Target platform"
                            value={target}
                            onChange={(e) => {
                              userPickedTargetRef.current = true;
                              setTarget(e.target.value as TargetKey);
                            }}
                            className="h-7 min-w-0 flex-1 rounded-lg border border-slate-900/[0.09] bg-slate-50 px-2 text-[11px] font-medium text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-white/85"
                          >
                            {TARGET_OPTIONS.map((opt) => (
                              <option
                                key={opt.value}
                                value={opt.value}
                                className="bg-white text-slate-900 dark:bg-[#18181c] dark:text-white"
                              >
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="Prompt token density"
                            value={mode}
                            onChange={(e) => setMode(e.target.value as ModeKey)}
                            className="h-7 shrink-0 rounded-lg border border-slate-900/[0.09] bg-slate-50 px-2 text-[11px] font-medium text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-white/85"
                          >
                            {MODE_OPTIONS.map((opt) => (
                              <option
                                key={opt.value}
                                value={opt.value}
                                className="bg-white text-slate-900 dark:bg-[#18181c] dark:text-white"
                              >
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Fast Live Status While Finding Essential Domain Blocks */}
                        {suggestLoading && (
                          <div
                            role="status"
                            aria-live="polite"
                            className="flex items-center gap-2.5 rounded-xl border border-[#7c5cff]/25 bg-[#7c5cff]/[0.06] px-3 py-2 text-[12px] text-slate-700 dark:bg-[#7c5cff]/[0.1] dark:text-white/80"
                          >
                            <BrandLogo width={18} glow="subtle" thinking />
                            <span>Analyzing your idea &amp; finding essential blocks…</span>
                          </div>
                        )}

                        {/* AI Suggested Blocks Strip */}
                        {suggestions && !suggestLoading && (
                          <div className="rounded-xl border border-[#7c5cff]/25 bg-[#7c5cff]/[0.06] p-2.5 dark:bg-[#7c5cff]/[0.1]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-[#5c3aff] dark:text-[#b9a6ff]">
                                Recommended architecture
                              </span>
                              <button
                                type="button"
                                onClick={handleApplyAllSuggested}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#7c5cff] px-2 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-[#6d4aff]"
                              >
                                <GitBranch className="h-3 w-3" />
                                <span>Place &amp; Wire All</span>
                              </button>
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] leading-[1.4] text-slate-600 dark:text-white/65">
                              {suggestions.summary}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-1">
                              {suggestions.recommendedBlockIds.slice(0, 8).map((blockId) => {
                                const def = CANVAS_BLOCK_BY_ID[blockId];
                                if (!def) return null;
                                const added = (placedCounts[blockId] ?? 0) > 0;
                                return (
                                  <button
                                    key={blockId}
                                    type="button"
                                    onClick={() => addBlockToCanvas(blockId)}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                                      added
                                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                        : 'border-slate-900/10 bg-white text-slate-800 hover:border-[#7c5cff]/50 dark:border-white/12 dark:bg-[#1c1c24] dark:text-white/85'
                                    }`}
                                  >
                                    {added ? (
                                      <Check className="h-2.5 w-2.5" />
                                    ) : (
                                      <Plus className="h-2.5 w-2.5" />
                                    )}
                                    <span>{def.name}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Action Errors */}
                        {(suggestError || canvasValidationError) && (
                          <div
                            role="alert"
                            className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2 text-[12px] text-rose-700 dark:text-rose-300"
                          >
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{canvasValidationError ?? suggestError}</span>
                          </div>
                        )}

                        {/* Bottom Action Buttons: Always visible, disabled until user enters text */}
                        <div data-theme-section="buttons" className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => void handleSuggestBlocks()}
                            disabled={!hasIdeaText || suggestLoading}
                            title={!hasIdeaText ? 'Enter your idea above first' : 'Analyze idea & suggest essential blocks'}
                            className="inline-flex h-8 min-w-[104px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-900/12 bg-slate-50 px-2.5 text-[11.5px] font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/12 dark:bg-white/[0.05] dark:text-white/90 dark:hover:bg-white/[0.1] dark:disabled:hover:bg-white/[0.05]"
                          >
                            <Wand2 className="h-3 w-3 text-[#7c5cff]" />
                            <span>{suggestLoading ? 'Suggesting…' : 'Suggest Blocks'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleGenerateFromCanvas}
                            disabled={!hasIdeaText || generator.isBusy || isVisualAnalyzing}
                            title={!hasIdeaText ? 'Enter your idea above first' : 'Generate optimized prompt'}
                            className="inline-flex h-8 min-w-[96px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-2.5 text-[11.5px] font-medium text-white shadow-xs transition-all hover:bg-slate-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-slate-900 disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:bg-[#7c5cff] dark:hover:bg-[#6d4aff] dark:disabled:hover:bg-[#7c5cff]"
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>Generate</span>
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                  </div>
                </div>
              </div>
            </section>
          </motion.div>
        ) : (
          /* WINDOW 2: Dedicated Prompt Output Window with Back Button & Switcher */
          <motion.section
            key="canvas-window-output"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
            className="mx-auto flex w-full max-w-[1000px] flex-col gap-4"
          >
            {/* Clean Two-Tier Responsive Architecture Output Header */}
            <div className="rounded-[24px] border border-slate-900/[0.08] bg-white/[0.96] px-5 py-5 shadow-[0_10px_30px_rgba(15,23,42,0.05)] sm:px-6 dark:border-white/[0.08] dark:bg-[#151518]/[0.96] dark:shadow-[0_14px_38px_rgba(0,0,0,0.38)]">
              {/* Tier 1: Logo + Full-Width Status, Title & Graph Stats */}
              <div className="flex items-start gap-3.5 sm:gap-4">
                <div className="shrink-0 pt-0.5">
                  <BrandLogo width={34} glow="subtle" thinking={generator.isBusy} />
                </div>

                <div className="min-w-0 flex-1">
                  {generator.isBusy ? (
                    <>
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={`canvas-synth-head-${synthesisIndex}`}
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -5 }}
                          transition={{ duration: 0.36, ease: MOTION_EASE_OUT }}
                          className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13.5px] leading-[1.45]"
                        >
                          <span className="font-semibold text-[#6d4aff] dark:text-[#a890ff]">
                            {activeSynthesisStage.phase}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-white/25">
                            ·
                          </span>
                          <span className="font-medium text-slate-700 dark:text-white/85">
                            {activeSynthesisStage.line}
                          </span>
                        </motion.div>
                      </AnimatePresence>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-slate-500 dark:text-white/45">
                        {nodes.length > 0 ? (
                          <>
                            <span>{nodes.length} feature blocks</span>
                            <span aria-hidden="true">·</span>
                            <span>{edges.length} wired connections</span>
                            <span aria-hidden="true">·</span>
                          </>
                        ) : (
                          <>
                            <span>Direct from idea brief</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>{TARGET_LABELS[target]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{MODE_LABELS[mode]}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 text-[12.5px] font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>
                          {nodes.length > 0
                            ? 'Compiled from your visual architecture canvas'
                            : 'Generated directly from your idea brief'}
                        </span>
                      </div>

                      <h3 className="font-display mt-1 text-[24px] font-semibold leading-[1.15] tracking-[-0.015em] text-slate-900 sm:text-[26px] dark:text-white/95">
                        {idea.trim().slice(0, 96)}
                        {idea.trim().length > 96 ? '…' : ''}
                      </h3>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-slate-500 dark:text-white/50">
                        <span className="text-slate-700 dark:text-white/75">
                          {nodes.length > 0
                            ? `${nodes.length} blocks & ${edges.length} connections analyzed`
                            : 'Generated from idea context'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{TARGET_LABELS[target]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{MODE_LABELS[mode]}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Tier 2: Dedicated Responsive Action Bar (no duplicate Back to Canvas button — top switcher already owns it) */}
              {(nodes.length > 0 || (generator.result && onOpenInMyPrompts)) && (
                <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-900/[0.07] pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-white/[0.07]">
                  <div className="flex flex-wrap items-center gap-2">
                    {nodes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setGraphSpecExpanded((v) => !v)}
                        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-900/10 bg-slate-50 px-3.5 text-[12.5px] font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/80 dark:hover:bg-white/[0.08]"
                      >
                        <span>{graphSpecExpanded ? 'Hide graph map' : 'Inspect graph map'}</span>
                        {graphSpecExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  {generator.result && onOpenInMyPrompts && (
                    <button
                      type="button"
                      onClick={() => {
                        if (generator.result) {
                          onOpenInMyPrompts(generator.result, idea.trim());
                        }
                      }}
                      className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 text-[12.5px] font-medium text-white shadow-xs transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 sm:justify-start dark:bg-[#7c5cff] dark:hover:bg-[#6d4aff]"
                    >
                      <span>Open in My Prompts</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Expandable Analyzed Canvas Graph Inspection */}
              <AnimatePresence initial={false}>
                {graphSpecExpanded && (
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.22, ease: MOTION_EASE_OUT }}
                    className="overflow-hidden"
                  >
                    <div className="mt-4 space-y-3 border-t border-slate-900/[0.07] pt-3.5 text-[12.5px] dark:border-white/[0.07]">
                      <div>
                        <p className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-slate-400 dark:text-white/40">
                          Placed Feature Blocks ({nodes.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {nodes.map((node) => {
                            const def = CANVAS_BLOCK_BY_ID[node.blockId];
                            if (!def) return null;
                            return (
                              <span
                                key={node.instanceId}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/10 bg-slate-50 px-2.5 py-1 text-[12px] font-medium text-slate-800 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/85"
                              >
                                <CanvasBlockIcon name={def.icon} className="h-3.5 w-3.5 text-[#7c5cff]" />
                                <span>{def.name}</span>
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {edges.length > 0 && (
                        <div>
                          <p className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-slate-400 dark:text-white/40">
                            Wired Connections ({edges.length})
                          </p>
                          <div className="space-y-1">
                            {edges.map((edge) => {
                              const fromDef = CANVAS_BLOCK_BY_ID[
                                nodeMap.get(edge.fromNodeId)?.blockId ?? ''
                              ];
                              const toDef = CANVAS_BLOCK_BY_ID[
                                nodeMap.get(edge.toNodeId)?.blockId ?? ''
                              ];
                              if (!fromDef || !toDef) return null;
                              return (
                                <div
                                  key={edge.id}
                                  className="flex flex-wrap items-center gap-2 text-[12px] text-slate-700 dark:text-white/80"
                                >
                                  <span className="font-medium">{fromDef.name}</span>
                                  <span className="font-mono text-[11px] text-[#6d4aff] dark:text-[#a890ff]">
                                    — {edge.label} →
                                  </span>
                                  <span className="font-medium">{toDef.name}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Synthesis Spotlight before first token, then instant handoff to OutputCard */}
            {showSynthesisSpotlight ? (
              <motion.div
                key="canvas-synthesis-spotlight"
                aria-busy="true"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
                className="relative overflow-hidden rounded-[26px] border border-slate-900/[0.09] bg-white/[0.97] p-6 shadow-[0_14px_40px_rgba(15,23,42,0.06)] sm:p-7 dark:border-white/[0.09] dark:bg-[#151518]/[0.97] dark:shadow-[0_18px_48px_rgba(0,0,0,0.44)]"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-4">
                    <div className="shrink-0 pt-0.5">
                      <BrandLogo width={42} glow="normal" thinking />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[11.5px] uppercase tracking-[0.14em] text-[#6d4aff] dark:text-[#a890ff]">
                        Compiling Visual Graph
                      </span>
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={`canvas-stage-${synthesisIndex}`}
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 7 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -7 }}
                          transition={{ duration: 0.38, ease: MOTION_EASE_OUT }}
                          className="mt-1"
                        >
                          <h3 className="font-display text-[28px] font-semibold leading-[1.12] tracking-[-0.02em] text-slate-900 sm:text-[34px] dark:text-white/95">
                            {activeSynthesisStage.phase}…
                          </h3>
                          <p className="mt-1.5 text-[14.5px] leading-[1.55] text-slate-600 dark:text-white/65">
                            {activeSynthesisStage.line}
                          </p>
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={generator.cancel}
                    className="inline-flex h-9 shrink-0 self-start items-center rounded-xl border border-slate-900/10 px-3.5 text-[12.5px] font-medium text-slate-600 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-950 dark:border-white/10 dark:text-white/65 dark:hover:bg-white/[0.07] dark:hover:text-white"
                  >
                    Cancel
                  </button>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-2 border-t border-slate-900/[0.07] pt-5 sm:grid-cols-2 lg:grid-cols-3 dark:border-white/[0.07]">
                  {CANVAS_SYNTHESIS_STAGES.map((stage, idx) => {
                    const isCompleted = idx < synthesisIndex;
                    const isActive = idx === synthesisIndex;
                    return (
                      <div
                        key={stage.phase}
                        className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 transition-all duration-300 ${
                          isActive
                            ? 'border-[#7c5cff]/40 bg-[#7c5cff]/[0.08] text-slate-900 dark:border-[#7c5cff]/50 dark:bg-[#7c5cff]/[0.14] dark:text-white'
                            : isCompleted
                              ? 'border-slate-900/[0.06] bg-slate-50/70 text-slate-700 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-white/75'
                              : 'border-transparent bg-transparent text-slate-400 dark:text-white/30'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                            isCompleted
                              ? 'bg-emerald-500/15 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-400'
                              : isActive
                                ? 'bg-[#7c5cff] text-white'
                                : 'border border-slate-300 dark:border-white/20'
                          }`}
                        >
                          {isCompleted ? (
                            <Check className="h-3 w-3 stroke-[2.6]" />
                          ) : isActive ? (
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                          ) : null}
                        </span>
                        <span className="text-[12.5px] font-medium">{stage.phase}</span>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            ) : (
              <OutputCard
                status={generator.status}
                streamedText={generator.streamedText}
                result={generator.result}
                error={generator.error}
                isSaved={isOutputSaved}
                versionThreadKey={generator.result ? `canvas-${generator.result.id}` : 'canvas-live'}
                lastGenerationKind={generator.activeKind}
                exportTitle={idea.trim().slice(0, 80) || 'Visual Architecture Prompt'}
                exportIdea={idea.trim()}
                onCopy={onCopy}
                onNotify={onNotify}
                onShare={onShare}
                onFeedback={onFeedback}
                onRegenerate={() => {
                  if (onCanGenerate && !onCanGenerate(1)) return;
                  setSynthesisIndex(0);
                  const contextSummary = buildCanvasContextSummary(nodes, edges, attachments);
                  const canvasArchitecture: CanvasArchitectureDTO = {
                    nodes: nodes.map((n) => ({
                      instanceId: n.instanceId,
                      blockId: n.blockId,
                      x: Math.round(n.x),
                      y: Math.round(n.y),
                      ...(n.note?.trim() ? { note: n.note.trim() } : {}),
                    })),
                    edges: edges.map((e) => ({
                      id: e.id,
                      fromNodeId: e.fromNodeId,
                      toNodeId: e.toNodeId,
                      label: e.label,
                    })),
                  };
                  void generator.regenerate({
                    idea: idea.trim(),
                    target,
                    mode,
                    contextSummary,
                    canvasArchitecture,
                  });
                }}
                onShorten={(currentPrompt) => {
                  if (!generator.result) return;
                  if (onCanGenerate && !onCanGenerate(1)) return;
                  void generator.shorten({
                    prompt: currentPrompt ?? generator.result.prompt,
                    target: generator.result.meta.target,
                    mode: 'concise',
                    targetReductionPercent: 30,
                  });
                }}
                onToggleSave={(currentPrompt) => {
                  if (!generator.result) return;
                  onToggleSavePrompt({
                    id: generator.result.id,
                    idea: idea.trim(),
                    prompt: currentPrompt ?? generator.result.prompt,
                    target: generator.result.meta.target,
                    mode: generator.result.meta.mode,
                  });
                }}
                onCancel={generator.cancel}
                onRetry={() => {
                  setSynthesisIndex(0);
                  void generator.retry();
                }}
              />
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
};
