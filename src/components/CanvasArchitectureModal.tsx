import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  GitBranch,
  Layers,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { CANVAS_BLOCK_BY_ID, CATEGORY_MAP } from '../data/canvasBlocks';
import { MODE_LABELS, TARGET_LABELS } from '../data/uiConfig';
import type { CanvasArchitectureDTO, ModeKey, TargetKey } from '../types/prompt';
import { CanvasBlockIcon } from './CanvasBlockIcon';
import { MOTION_EASE_OUT } from './MotionPrimitives';

const NODE_WIDTH = 228;
const NODE_HEIGHT = 96;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.5;

function buildCubicPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(64, Math.abs(x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export interface CanvasArchitectureViewerData {
  title: string;
  idea: string;
  target: TargetKey;
  mode: ModeKey;
  architecture: CanvasArchitectureDTO;
}

interface CanvasArchitectureModalProps {
  data: CanvasArchitectureViewerData | null;
  onClose: () => void;
  onEditInCanvas?: (data: CanvasArchitectureViewerData) => void;
}

export const CanvasArchitectureModal: React.FC<CanvasArchitectureModalProps> = ({
  data,
  onClose,
  onEditInCanvas,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const panDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  const [zoom, setZoom] = useState(0.88);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 32, y: 32 });
  const [isPanning, setIsPanning] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const nodes = data?.architecture.nodes ?? [];
  const edges = data?.architecture.edges ?? [];

  const nodeMap = useMemo(
    () => new Map(nodes.map((n) => [n.instanceId, n])),
    [nodes]
  );

  const fitView = useCallback(() => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || nodes.length === 0) {
      setZoom(0.92);
      setPan({ x: 32, y: 32 });
      return;
    }

    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + NODE_WIDTH));
    const maxY = Math.max(...nodes.map((n) => n.y + NODE_HEIGHT));
    const contentW = Math.max(260, maxX - minX);
    const contentH = Math.max(160, maxY - minY);

    const padX = 56;
    const padY = 56;
    const availW = Math.max(200, rect.width - padX * 2);
    const availH = Math.max(180, rect.height - padY * 2);

    const nextZoom = Math.min(
      1.05,
      Math.max(MIN_ZOOM, Math.min(availW / contentW, availH / contentH))
    );
    const nextPanX = Math.round((rect.width - contentW * nextZoom) / 2 - minX * nextZoom);
    const nextPanY = Math.round((rect.height - contentH * nextZoom) / 2 - minY * nextZoom);

    setZoom(Number(nextZoom.toFixed(2)));
    setPan({ x: nextPanX, y: nextPanY });
  }, [nodes]);

  // Fit diagram whenever modal opens for a prompt
  useEffect(() => {
    if (!data) return;
    setSelectedNodeId(null);
    const raf = window.requestAnimationFrame(() => {
      fitView();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [data, fitView]);

  // Close on Escape
  useEffect(() => {
    if (!data) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [data, onClose]);

  const handleFocusNode = useCallback(
    (instanceId: string) => {
      setSelectedNodeId(instanceId);
      const node = nodeMap.get(instanceId);
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!node || !rect) return;
      const targetZoom = Math.max(zoom, 0.88);
      setZoom(targetZoom);
      setPan({
        x: Math.round(rect.width / 2 - (node.x + NODE_WIDTH / 2) * targetZoom),
        y: Math.round(rect.height / 2 - (node.y + NODE_HEIGHT / 2) * targetZoom),
      });
    },
    [nodeMap, zoom]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    panDragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
    };
    setIsPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag) return;
    setPan({
      x: Math.round(drag.startPanX + (e.clientX - drag.startClientX)),
      y: Math.round(drag.startPanY + (e.clientY - drag.startClientY)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    panDragRef.current = null;
    setIsPanning(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setZoom((prev) => Number(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev + delta)).toFixed(2)));
    }
  };

  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) ?? null : null;
  const selectedDef = selectedNode ? CANVAS_BLOCK_BY_ID[selectedNode.blockId] : undefined;

  return (
    <AnimatePresence>
      {data && (
        <motion.div
          key="canvas-architecture-modal-backdrop"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={`Blocks architecture for ${data.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-md sm:p-5"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.985 }}
            transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-[min(88vh,780px)] w-full max-w-[1220px] flex-col overflow-hidden rounded-[28px] border border-slate-900/12 bg-white shadow-[0_28px_80px_rgba(15,23,42,0.28)] dark:border-white/[0.12] dark:bg-[#121216] dark:shadow-[0_32px_90px_rgba(0,0,0,0.68)]"
          >
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-900/[0.08] px-5 py-4 sm:px-6 dark:border-white/[0.08]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#6d4aff] dark:text-[#a890ff]">
                  <Layers className="h-3.5 w-3.5" />
                  <span>Blocks Architecture Blueprint</span>
                </div>
                <h2 className="font-display mt-1 truncate text-[26px] font-semibold leading-[1.12] tracking-[-0.015em] text-slate-900 sm:text-[30px] dark:text-white/95">
                  {data.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-slate-500 dark:text-white/50">
                  <span>
                    {nodes.length} {nodes.length === 1 ? 'block' : 'blocks'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {edges.length} {edges.length === 1 ? 'connection' : 'connections'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{TARGET_LABELS[data.target]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{MODE_LABELS[data.mode]}</span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {onEditInCanvas && (
                  <button
                    type="button"
                    onClick={() => {
                      onEditInCanvas(data);
                      onClose();
                    }}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-[13px] font-medium text-white shadow-xs transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:bg-[#7c5cff] dark:hover:bg-[#6d4aff]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit in Visual Canvas</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close architecture viewer"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-900/10 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/65 dark:hover:bg-white/[0.09] dark:hover:text-white"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>

            {/* Body: Interactive Canvas + Right Spec Inspector */}
            <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_316px]">
              {/* Left: Read-Only Interactive Movable Blueprint Canvas */}
              <div className="relative min-h-[340px] flex-1 overflow-hidden bg-slate-50/70 dark:bg-[#0e0e12]">
                <div
                  ref={viewportRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onWheel={handleWheel}
                  className={`relative h-full w-full select-none overflow-hidden ${
                    isPanning ? 'cursor-grabbing' : 'cursor-grab'
                  }`}
                  style={{
                    backgroundImage:
                      'radial-gradient(circle, rgba(124, 92, 255, 0.22) 1.15px, transparent 1.15px)',
                    backgroundSize: `${Math.round(24 * zoom)}px ${Math.round(24 * zoom)}px`,
                    backgroundPosition: `${pan.x}px ${pan.y}px`,
                  }}
                >
                  {/* Floating Zoom & Fit Controls */}
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute top-3.5 left-3.5 z-20 flex items-center gap-1 rounded-2xl border border-slate-900/[0.09] bg-white/92 p-1.5 shadow-sm backdrop-blur-md dark:border-white/[0.1] dark:bg-[#18181d]/92"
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
                      onClick={fitView}
                      className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.06] dark:text-white/75 dark:hover:bg-white/[0.08]"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>Fit</span>
                    </button>
                  </div>

                  {/* World Transform Layer */}
                  <div
                    className="pointer-events-none absolute top-0 left-0 origin-top-left"
                    style={{
                      transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                    }}
                  >
                    {/* SVG Connectors */}
                    <svg
                      width="4000"
                      height="3000"
                      className="pointer-events-none absolute top-0 left-0 overflow-visible"
                    >
                      <defs>
                        <marker
                          id="pf-viewer-arrow"
                          viewBox="0 0 10 10"
                          refX="8"
                          refY="5"
                          markerWidth="6.5"
                          markerHeight="6.5"
                          orient="auto-start-reverse"
                        >
                          <path d="M 0 1 L 10 5 L 0 9 z" fill="#7c5cff" />
                        </marker>
                      </defs>

                      {edges.map((edge) => {
                        const fromNode = nodeMap.get(edge.fromNodeId);
                        const toNode = nodeMap.get(edge.toNodeId);
                        if (!fromNode || !toNode) return null;

                        const x1 = fromNode.x + NODE_WIDTH;
                        const y1 = fromNode.y + NODE_HEIGHT / 2;
                        const x2 = toNode.x;
                        const y2 = toNode.y + NODE_HEIGHT / 2;
                        const path = buildCubicPath(x1, y1, x2, y2);
                        const midX = (x1 + x2) / 2;
                        const midY = (y1 + y2) / 2;
                        const isHighlighted =
                          selectedNodeId === edge.fromNodeId || selectedNodeId === edge.toNodeId;

                        return (
                          <g key={edge.id}>
                            <path
                              d={path}
                              fill="none"
                              stroke={isHighlighted ? '#7c5cff' : 'rgba(124, 92, 255, 0.55)'}
                              strokeWidth={isHighlighted ? 2.6 : 2}
                              markerEnd="url(#pf-viewer-arrow)"
                            />
                            <g transform={`translate(${midX}, ${midY})`}>
                              <rect
                                x={-48}
                                y={-11}
                                width={96}
                                height={22}
                                rx={11}
                                className="fill-white stroke-slate-900/15 dark:fill-[#1c1c24] dark:stroke-white/15"
                                strokeWidth={1}
                              />
                              <text
                                textAnchor="middle"
                                dominantBaseline="central"
                                className="fill-slate-700 font-mono text-[10px] font-medium dark:fill-white/80"
                              >
                                {edge.label.length > 14 ? `${edge.label.slice(0, 13)}…` : edge.label}
                              </text>
                            </g>
                          </g>
                        );
                      })}
                    </svg>

                    {/* Placed Block Cards */}
                    {nodes.map((node) => {
                      const def = CANVAS_BLOCK_BY_ID[node.blockId];
                      const cat = def ? CATEGORY_MAP[def.category] : undefined;
                      const isSelected = selectedNodeId === node.instanceId;

                      return (
                        <button
                          key={node.instanceId}
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedNodeId((curr) =>
                              curr === node.instanceId ? null : node.instanceId
                            );
                          }}
                          style={{
                            transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
                            width: NODE_WIDTH,
                            minHeight: NODE_HEIGHT,
                          }}
                          className={`pointer-events-auto absolute top-0 left-0 flex flex-col justify-between overflow-hidden rounded-2xl border bg-white/95 p-3 text-left shadow-[0_10px_28px_rgba(15,23,42,0.08)] transition-all dark:bg-[#18181f]/95 dark:shadow-[0_12px_30px_rgba(0,0,0,0.45)] ${
                            isSelected
                              ? 'border-[#7c5cff] ring-2 ring-[#7c5cff]/35'
                              : 'border-slate-900/12 hover:border-slate-900/25 dark:border-white/12 dark:hover:border-white/25'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 top-0 h-[3px]"
                            style={{ backgroundColor: cat?.accentHex ?? '#7c5cff' }}
                          />

                          <div className="flex items-start gap-2.5 pt-0.5">
                            <span
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                              style={{
                                backgroundColor: cat?.accentSoft ?? 'rgba(124,92,255,0.14)',
                                color: cat?.accentHex ?? '#7c5cff',
                              }}
                            >
                              <CanvasBlockIcon name={def?.icon ?? 'layers'} className="h-4 w-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-white/95">
                                {def?.name ?? node.blockId}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-white/50">
                                {cat?.label ?? 'Feature Block'}
                              </div>
                            </div>
                          </div>

                          {node.note?.trim() ? (
                            <p className="mt-2 line-clamp-2 rounded-lg bg-slate-100/80 px-2 py-1 text-[11px] leading-[1.35] text-slate-700 dark:bg-white/[0.06] dark:text-white/75">
                              {node.note.trim()}
                            </p>
                          ) : (
                            <p className="mt-2 line-clamp-1 text-[11px] text-slate-400 dark:text-white/40">
                              {def?.shortDesc ?? 'Custom module'}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Subtle Interaction Hint */}
                  <div className="pointer-events-none absolute bottom-3 left-3.5 rounded-xl border border-slate-900/[0.07] bg-white/80 px-2.5 py-1 text-[11px] text-slate-500 backdrop-blur-sm dark:border-white/[0.08] dark:bg-[#16161c]/80 dark:text-white/45">
                    Drag to pan · Ctrl/⌘ + scroll to zoom · Click any block to inspect
                  </div>
                </div>
              </div>

              {/* Right: Block & Flow Inspector */}
              <aside className="flex min-h-0 flex-col border-t border-slate-900/[0.08] bg-white lg:border-t-0 lg:border-l dark:border-white/[0.08] dark:bg-[#15151a]">
                <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
                  {/* Selected Block Detail Card */}
                  {selectedNode && selectedDef && (
                    <div className="rounded-2xl border border-[#7c5cff]/30 bg-[#7c5cff]/[0.05] p-3.5 dark:bg-[#7c5cff]/[0.1]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#6d4aff] dark:text-[#b5a3ff]">
                          Selected Module
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedNodeId(null)}
                          className="text-[11px] text-slate-500 hover:text-slate-900 dark:text-white/50 dark:hover:text-white"
                        >
                          Clear
                        </button>
                      </div>
                      <h3 className="mt-1 text-[14.5px] font-semibold text-slate-900 dark:text-white">
                        {selectedDef.name}
                      </h3>
                      <p className="mt-1 text-[12px] leading-[1.5] text-slate-600 dark:text-white/70">
                        {selectedDef.promptSpec}
                      </p>
                      {selectedNode.note?.trim() && (
                        <div className="mt-2 rounded-xl border border-slate-900/[0.08] bg-white/90 px-2.5 py-1.5 text-[11.5px] text-slate-700 dark:border-white/[0.08] dark:bg-[#18181f] dark:text-white/80">
                          <span className="font-medium text-slate-900 dark:text-white">Note: </span>
                          {selectedNode.note.trim()}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Placed Blocks List */}
                  <div>
                    <h3 className="mb-2.5 font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400 dark:text-white/40">
                      Placed Feature Blocks ({nodes.length})
                    </h3>
                    <div className="space-y-1.5">
                      {nodes.map((node) => {
                        const def = CANVAS_BLOCK_BY_ID[node.blockId];
                        const cat = def ? CATEGORY_MAP[def.category] : undefined;
                        const active = selectedNodeId === node.instanceId;
                        return (
                          <button
                            key={node.instanceId}
                            type="button"
                            onClick={() => handleFocusNode(node.instanceId)}
                            className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                              active
                                ? 'border-[#7c5cff]/45 bg-[#7c5cff]/[0.08] dark:bg-[#7c5cff]/[0.14]'
                                : 'border-slate-900/[0.07] bg-slate-50/70 hover:border-slate-900/18 hover:bg-slate-50 dark:border-white/[0.07] dark:bg-white/[0.025] dark:hover:border-white/18 dark:hover:bg-white/[0.05]'
                            }`}
                          >
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                              style={{
                                backgroundColor: cat?.accentSoft ?? 'rgba(124,92,255,0.14)',
                                color: cat?.accentHex ?? '#7c5cff',
                              }}
                            >
                              <CanvasBlockIcon name={def?.icon ?? 'layers'} className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12.5px] font-medium text-slate-900 dark:text-white/90">
                                {def?.name ?? node.blockId}
                              </div>
                              {node.note?.trim() ? (
                                <div className="truncate text-[11px] text-[#6d4aff] dark:text-[#b5a3ff]">
                                  {node.note.trim()}
                                </div>
                              ) : (
                                <div className="truncate text-[11px] text-slate-500 dark:text-white/45">
                                  {cat?.label ?? 'Module'}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Wired Connections */}
                  <div>
                    <h3 className="mb-2.5 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400 dark:text-white/40">
                      <GitBranch className="h-3.5 w-3.5" />
                      <span>Wired Flows ({edges.length})</span>
                    </h3>
                    {edges.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-900/10 px-3 py-2.5 text-[12px] text-slate-500 dark:border-white/10 dark:text-white/45">
                        No directional connectors were wired between blocks in this blueprint.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {edges.map((edge) => {
                          const fromNode = nodeMap.get(edge.fromNodeId);
                          const toNode = nodeMap.get(edge.toNodeId);
                          const fromDef = fromNode ? CANVAS_BLOCK_BY_ID[fromNode.blockId] : undefined;
                          const toDef = toNode ? CANVAS_BLOCK_BY_ID[toNode.blockId] : undefined;
                          return (
                            <div
                              key={edge.id}
                              className="rounded-xl border border-slate-900/[0.07] bg-slate-50/70 px-3 py-2 text-[12px] dark:border-white/[0.07] dark:bg-white/[0.025]"
                            >
                              <div className="flex flex-wrap items-center gap-1.5 text-slate-800 dark:text-white/88">
                                <span className="font-medium">
                                  {fromDef?.name ?? edge.fromNodeId}
                                </span>
                                <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#6d4aff] dark:text-[#b5a3ff]">
                                  <ArrowRight className="h-3 w-3" />
                                  <span>{edge.label}</span>
                                  <ArrowRight className="h-3 w-3" />
                                </span>
                                <span className="font-medium">{toDef?.name ?? edge.toNodeId}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </aside>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
