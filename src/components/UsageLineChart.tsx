import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { formatSavedPercent } from '../utils/time';
import { MOTION_EASE_IN, MOTION_EASE_OUT, SPRING_TACTILE } from './MotionPrimitives';

export type UsageTimeframe = 'daily' | 'monthly';
export type UsageMetricUnit = 'runs' | 'tokens';

export interface UsageBucketPoint {
  key: string;
  /** Compact x-axis label (e.g., "09:00" / "9a" or "Dec 10") */
  shortLabel: string;
  /** Full readable range label for tooltip (e.g., "09:00 – 10:00" or "Dec 10, 2026") */
  fullLabel: string;
  /** Number of PromptForge prompt/refinement runs in this bucket */
  runs: number;
  /** Total compiled output tokens in this bucket */
  tokens: number;
  /** Average token compression percent in this bucket */
  avgSavedPct: number;
  /** Whether this bucket corresponds to the current hour (daily) or current day (monthly) */
  isCurrent: boolean;
}

interface UsageLineChartProps {
  timeframe: UsageTimeframe;
  unit: UsageMetricUnit;
  onUnitChange: (next: UsageMetricUnit) => void;
  points: UsageBucketPoint[];
  periodLabel: string;
}

interface CoordPoint {
  x: number;
  y: number;
  value: number;
  bucket: UsageBucketPoint;
}

const CHART_WIDTH = 920;
const CHART_HEIGHT = 276;
const PAD = { top: 24, right: 20, bottom: 42, left: 56 };
const PLOT_W = CHART_WIDTH - PAD.left - PAD.right;
const PLOT_H = CHART_HEIGHT - PAD.top - PAD.bottom;

/**
 * Computes nice human-readable Y-axis ticks & ceiling so peak lines never hug the top border.
 */
function computeYScale(maxRaw: number, unit: UsageMetricUnit): { maxY: number; ticks: number[] } {
  if (maxRaw <= 0) {
    const defaultMax = unit === 'runs' ? 4 : 400;
    return {
      maxY: defaultMax,
      ticks: [0, defaultMax * 0.25, defaultMax * 0.5, defaultMax * 0.75, defaultMax],
    };
  }

  if (unit === 'runs') {
    if (maxRaw <= 4) {
      return { maxY: 4, ticks: [0, 1, 2, 3, 4] };
    }
    const step = Math.ceil(maxRaw / 4);
    const maxY = step * 4;
    return { maxY, ticks: [0, step, step * 2, step * 3, maxY] };
  }

  // Tokens: choose clean rounded step (100, 250, 500, 1000, 2500, ...)
  const rawStep = maxRaw / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, rawStep))));
  const norm = rawStep / mag;
  const niceFactor = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  const step = Math.max(50, Math.round(niceFactor * mag));
  const maxY = step * 4;
  return { maxY, ticks: [0, step, step * 2, step * 3, maxY] };
}

function formatYTick(val: number, unit: UsageMetricUnit): string {
  if (unit === 'runs') {
    return String(Math.round(val));
  }
  if (val >= 1000) {
    const k = val / 1000;
    return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`;
  }
  return String(Math.round(val));
}

/**
 * Monotone cubic Hermite spline (Fritsch-Carlson) clamped strictly to [top, baseline]
 * so zero-usage segments stay flat along the baseline and high-usage hours form sharp,
 * smooth, natural peaks with zero negative dips or overshoot artifacts.
 */
function buildMonotonePath(coords: CoordPoint[], baselineY: number): string {
  const n = coords.length;
  if (n === 0) return '';
  if (n === 1) return `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;

  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];

  for (let i = 0; i < n - 1; i += 1) {
    const dxi = coords[i + 1].x - coords[i].x;
    const dyi = coords[i + 1].y - coords[i].y;
    dx.push(dxi);
    dy.push(dyi);
    slopes.push(dxi !== 0 ? dyi / dxi : 0);
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i += 1) {
    const prev = slopes[i - 1];
    const next = slopes[i];
    if (prev * next <= 0) {
      // Local peak or valley: keep horizontal tangent for crisp, clean peaks
      tangents[i] = 0;
    } else {
      tangents[i] = (prev + next) / 2;
    }
  }

  // Enforce monotonicity constraints
  for (let i = 0; i < n - 1; i += 1) {
    const m = slopes[i];
    if (Math.abs(m) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m;
      const b = tangents[i + 1] / m;
      const h = Math.hypot(a, b);
      if (h > 3) {
        const t = 3 / h;
        tangents[i] = t * a * m;
        tangents[i + 1] = t * b * m;
      }
    }
  }

  let d = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const step = dx[i] / 3;
    const cp1x = p0.x + step;
    const cp1y = Math.min(baselineY, Math.max(PAD.top, p0.y + tangents[i] * step));
    const cp2x = p1.x - step;
    const cp2y = Math.min(baselineY, Math.max(PAD.top, p1.y - tangents[i + 1] * step));
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }

  return d;
}

export const UsageLineChart: React.FC<UsageLineChartProps> = ({
  timeframe,
  unit,
  onUnitChange,
  points,
  periodLabel,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const baselineY = PAD.top + PLOT_H;

  const { coords, ticks, linePath, areaPath, peakCoord, currentCoord, hasUsage } = useMemo(() => {
    const values = points.map((p) => (unit === 'runs' ? p.runs : p.tokens));
    const maxRaw = values.reduce((m, v) => Math.max(m, v), 0);
    const { maxY, ticks: yTicks } = computeYScale(maxRaw, unit);
    const count = points.length;

    const mapped: CoordPoint[] = points.map((bucket, idx) => {
      const value = unit === 'runs' ? bucket.runs : bucket.tokens;
      const x = count > 1 ? PAD.left + (idx / (count - 1)) * PLOT_W : PAD.left + PLOT_W / 2;
      const y = baselineY - (value / maxY) * PLOT_H;
      return { x, y, value, bucket };
    });

    const line = buildMonotonePath(mapped, baselineY);
    const area =
      mapped.length > 0
        ? `${line} L ${mapped[mapped.length - 1].x.toFixed(2)} ${baselineY.toFixed(2)} L ${mapped[0].x.toFixed(2)} ${baselineY.toFixed(2)} Z`
        : '';

    let peak: CoordPoint | null = null;
    for (const c of mapped) {
      if (c.value > 0 && (!peak || c.value > peak.value)) {
        peak = c;
      }
    }

    const current = mapped.find((c) => c.bucket.isCurrent) ?? null;

    return {
      coords: mapped,
      ticks: yTicks,
      linePath: line,
      areaPath: area,
      peakCoord: peak,
      currentCoord: current,
      hasUsage: maxRaw > 0,
    };
  }, [points, unit, baselineY]);

  const activeCoord =
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < coords.length
      ? coords[hoveredIndex]
      : null;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg || coords.length === 0) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;

    const relX = ((e.clientX - rect.left) / rect.width) * CHART_WIDTH;
    const clamped = Math.max(PAD.left, Math.min(PAD.left + PLOT_W, relX));
    const ratio = (clamped - PAD.left) / PLOT_W;
    const idx = Math.round(ratio * (coords.length - 1));
    setHoveredIndex(Math.max(0, Math.min(coords.length - 1, idx)));
  };

  // Pick clean, non-overlapping X-axis tick indices
  const xTickIndices = useMemo(() => {
    const n = coords.length;
    if (n === 0) return [];
    if (timeframe === 'daily') {
      // 24 hours: show 00:00, 03:00, 06:00, 09:00, 12:00, 15:00, 18:00, 21:00, 23:00
      return [0, 3, 6, 9, 12, 15, 18, 21, n - 1].filter((i) => i < n);
    }
    // Monthly (28-31 days): show Day 1, 5, 10, 15, 20, 25, last day
    const wanted = [0, 4, 9, 14, 19, 24, n - 1].filter((i) => i < n);
    return Array.from(new Set(wanted));
  }, [coords.length, timeframe]);

  const tooltipLeftPct = activeCoord ? (activeCoord.x / CHART_WIDTH) * 100 : 50;
  const tooltipAlign =
    tooltipLeftPct < 18 ? 'left' : tooltipLeftPct > 82 ? 'right' : 'center';

  return (
    <section
      aria-label="PromptForge usage activity chart"
      className="mb-8 rounded-[22px] border border-slate-900/[0.08] bg-white/[0.96] p-5 shadow-[0_6px_22px_rgba(15,23,42,0.05)] sm:p-6 dark:border-white/[0.08] dark:bg-[#161618]/[0.95] dark:shadow-none"
    >
      {/* Header row: title + period summary on left, Daily/Monthly + unit segmented controls on right */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 className="font-display text-[22px] font-semibold leading-[1.12] tracking-[-0.01em] text-slate-900 dark:text-white/95">
              Usage activity
            </h2>
            <span className="text-[12.5px] text-slate-500 dark:text-white/45">
              {periodLabel}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[12.5px] text-slate-500 dark:text-white/45">
            <span>
              {timeframe === 'daily'
                ? 'Hourly activity across 24 hours'
                : 'Daily activity across this month'}
            </span>
            {peakCoord && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#6d4aff] dark:text-[#a690ff]">
                  Peak {peakCoord.bucket.shortLabel}:{' '}
                  {unit === 'runs'
                    ? `${peakCoord.value} ${peakCoord.value === 1 ? 'run' : 'runs'}`
                    : `${peakCoord.value.toLocaleString()} tokens`}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Y-axis unit selector */}
          <div
            role="tablist"
            aria-label="Usage chart unit"
            className="inline-flex items-center rounded-xl border border-slate-900/[0.08] bg-slate-900/[0.03] p-0.5 dark:border-white/[0.08] dark:bg-white/[0.03]"
          >
            {(
              [
                { value: 'runs', label: 'Prompts' },
                { value: 'tokens', label: 'Tokens' },
              ] as const
            ).map((opt) => {
              const active = unit === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onUnitChange(opt.value)}
                  className={`relative h-8 rounded-[9px] px-3 text-[12px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-white/50 dark:hover:text-white/85'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="pf-usage-unit-pill"
                      transition={prefersReducedMotion ? { duration: 0 } : SPRING_TACTILE}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[9px] bg-white shadow-xs dark:bg-white/[0.12]"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Interactive SVG Line Graph */}
      <div className="relative select-none">
        {/* Floating hover tooltip */}
        <AnimatePresence>
          {activeCoord && (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 4, scale: 0.97 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: { duration: 0.14, ease: MOTION_EASE_OUT },
              }}
              exit={{
                opacity: 0,
                y: 2,
                scale: 0.97,
                transition: { duration: 0.1, ease: MOTION_EASE_IN },
              }}
              className="pointer-events-none absolute top-1 z-20 rounded-xl border border-slate-900/12 bg-white/[0.97] px-3 py-2 text-[12px] shadow-[0_10px_28px_rgba(15,23,42,0.12)] dark:border-white/14 dark:bg-[#111114]/[0.97] dark:shadow-[0_12px_30px_rgba(0,0,0,0.45)]"
              style={{
                left: `${tooltipLeftPct}%`,
                x:
                  tooltipAlign === 'left'
                    ? '0%'
                    : tooltipAlign === 'right'
                      ? '-100%'
                      : '-50%',
              }}
            >
              <div className="font-medium text-slate-900 whitespace-nowrap dark:text-white/95">
                {activeCoord.bucket.fullLabel}
                {activeCoord.bucket.isCurrent && (
                  <span className="ml-1.5 text-[11px] font-normal text-[#6d4aff] dark:text-[#a690ff]">
                    · Current
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center gap-3 font-mono text-[11.5px] tabular-nums">
                <span className="text-slate-800 dark:text-white/85">
                  {activeCoord.bucket.runs}{' '}
                  {activeCoord.bucket.runs === 1 ? 'run' : 'runs'}
                </span>
                <span className="text-slate-400 dark:text-white/30">·</span>
                <span className="text-slate-600 dark:text-white/65">
                  {activeCoord.bucket.tokens.toLocaleString()} tokens
                </span>
                {activeCoord.bucket.runs > 0 && (
                  <>
                    <span className="text-slate-400 dark:text-white/30">·</span>
                    <span className="text-emerald-700 dark:text-emerald-400">
                      -{formatSavedPercent(activeCoord.bucket.avgSavedPct)}%
                    </span>
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <svg
          ref={svgRef}
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className="block h-[240px] w-full overflow-visible sm:h-[276px]"
          role="img"
          aria-label={
            timeframe === 'daily'
              ? `Daily PromptForge usage line graph across 24 hours measured in ${unit}`
              : `Monthly PromptForge usage line graph across days of the month measured in ${unit}`
          }
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoveredIndex(null)}
        >
          <defs>
            <linearGradient id="pf-usage-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="52%" stopColor="#7c5cff" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
            <linearGradient id="pf-usage-fill" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#7c5cff" stopOpacity="0.28" />
              <stop offset="65%" stopColor="#38bdf8" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#7c5cff" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines + Y-axis labels */}
          {ticks.map((tickVal, idx) => {
            const y = baselineY - (tickVal / (ticks[ticks.length - 1] || 1)) * PLOT_H;
            const isBase = idx === 0;
            return (
              <g key={`y-${tickVal}-${idx}`}>
                <line
                  x1={PAD.left}
                  y1={y}
                  x2={PAD.left + PLOT_W}
                  y2={y}
                  className={
                    isBase
                      ? 'stroke-slate-900/15 dark:stroke-white/14'
                      : 'stroke-slate-900/[0.07] dark:stroke-white/[0.06]'
                  }
                  strokeWidth={1}
                  strokeDasharray={isBase ? undefined : '3 4'}
                />
                <text
                  x={PAD.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 font-mono text-[11px] tabular-nums dark:fill-white/40"
                >
                  {formatYTick(tickVal, unit)}
                </text>
              </g>
            );
          })}

          {/* Y-axis unit label (rotated cleanly on far left) */}
          <text
            x={14}
            y={PAD.top + PLOT_H / 2}
            textAnchor="middle"
            transform={`rotate(-90 14 ${PAD.top + PLOT_H / 2})`}
            className="fill-slate-400 text-[10.5px] font-medium tracking-wide dark:fill-white/35"
          >
            {unit === 'runs' ? 'Usage (runs)' : 'Usage (tokens)'}
          </text>

          {/* Subtle current hour / current day marker */}
          {currentCoord && (
            <line
              x1={currentCoord.x}
              y1={PAD.top}
              x2={currentCoord.x}
              y2={baselineY}
              className="stroke-[#7c5cff]/30 dark:stroke-[#a690ff]/25"
              strokeWidth={1}
              strokeDasharray="2 4"
            />
          )}

          {/* Area under line */}
          {areaPath && (
            <motion.path
              key={`area-${timeframe}-${unit}`}
              d={areaPath}
              fill="url(#pf-usage-fill)"
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            />
          )}

          {/* Main continuous usage peak line */}
          {linePath && (
            <motion.path
              key={`line-${timeframe}-${unit}`}
              d={linePath}
              fill="none"
              stroke="url(#pf-usage-stroke)"
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0.6 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            />
          )}

          {/* Non-zero activity vertex markers so peaks read sharply at a glance */}
          {coords.map((c) => {
            if (c.value <= 0) return null;
            const isPeak = peakCoord && c.bucket.key === peakCoord.bucket.key;
            const isHovered = activeCoord && c.bucket.key === activeCoord.bucket.key;
            return (
              <g key={`dot-${c.bucket.key}`}>
                {isPeak && (
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={7.5}
                    className="fill-[#7c5cff]/18 dark:fill-[#a690ff]/22"
                  />
                )}
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isHovered ? 5 : isPeak ? 4 : 3}
                  className="fill-[#7c5cff] stroke-white dark:fill-[#a690ff] dark:stroke-[#161618]"
                  strokeWidth={1.75}
                />
              </g>
            );
          })}

          {/* Hover vertical scrubber line + active indicator */}
          {activeCoord && (
            <g>
              <line
                x1={activeCoord.x}
                y1={PAD.top}
                x2={activeCoord.x}
                y2={baselineY}
                className="stroke-slate-900/20 dark:stroke-white/22"
                strokeWidth={1}
              />
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r={5.5}
                className="fill-[#6d4aff] stroke-white dark:fill-[#a690ff] dark:stroke-[#161618]"
                strokeWidth={2}
              />
            </g>
          )}

          {/* X-axis tick labels */}
          {xTickIndices.map((idx) => {
            const c = coords[idx];
            if (!c) return null;
            return (
              <text
                key={`x-${c.bucket.key}`}
                x={c.x}
                y={baselineY + 19}
                textAnchor={idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle'}
                className={`font-mono text-[11px] tabular-nums ${
                  c.bucket.isCurrent
                    ? 'fill-[#6d4aff] font-medium dark:fill-[#a690ff]'
                    : 'fill-slate-400 dark:fill-white/40'
                }`}
              >
                {c.bucket.shortLabel}
              </text>
            );
          })}

          {/* X-axis title */}
          <text
            x={PAD.left + PLOT_W / 2}
            y={CHART_HEIGHT - 4}
            textAnchor="middle"
            className="fill-slate-400 text-[10.5px] font-medium tracking-wide dark:fill-white/35"
          >
            {timeframe === 'daily' ? 'Hours of day (local time)' : 'Days of month'}
          </text>
        </svg>

        {!hasUsage && (
          <div className="pointer-events-none absolute inset-x-0 top-[42%] flex justify-center">
            <span className="rounded-lg bg-white/85 px-3 py-1 text-[12px] text-slate-500 dark:bg-[#161618]/85 dark:text-white/45">
              {timeframe === 'daily'
                ? 'No runs logged today yet — generate a prompt to see hourly peaks.'
                : 'No runs logged this month yet — generate a prompt to chart daily peaks.'}
            </span>
          </div>
        )}
      </div>
    </section>
  );
};
