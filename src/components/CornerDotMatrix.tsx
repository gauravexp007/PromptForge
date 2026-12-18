import React, { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface CornerDotMatrixProps {
  boosted?: boolean;
  sidebarCollapsed?: boolean;
  chatboxRef?: React.RefObject<HTMLDivElement | null>;
}

type CornerId = 0 | 1 | 2 | 3; // 0: TL, 1: TR, 2: BL, 3: BR

interface RectBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

interface CornerPatternState {
  currentShape: number;
  nextShape: number;
  morph: number;
  timer: number;
  duration: number;
  seed: number;
  nextSeed: number;
}

interface TreeDotNode {
  col: number;
  row: number;
  /** 0 = corner root, 1 = farthest tip / join point */
  order: number;
  /** 0 = broad dense corner base, 1 = narrow sparse tip near chatbox or midpoint */
  taper: number;
  /** Branch hierarchy level: 0 = main trunk, 1 = primary branch, 2+ = fine twigs */
  depth: number;
  /** Subtle deterministic variation for organic slow dissolve */
  jitter: number;
}

interface CornerConnectionTree {
  from: CornerId;
  to: CornerId;
  nodes: TreeDotNode[];
  age: number;
  buildDuration: number;
  holdDuration: number;
  fadeDuration: number;
  accentMix: number;
  dissolveMode: 'forward' | 'reverse' | 'center-out';
}

interface ChatboxGrowthTree {
  corner: CornerId;
  nodes: TreeDotNode[];
  age: number;
  buildDuration: number;
  holdDuration: number;
  fadeDuration: number;
  accentMix: number;
  dissolveFromTip: boolean;
}

interface CellDrawAccum {
  alpha: number;
  radiusBoost: number;
  colorMix: number; // 0 = base ink, 1 = primary/accent tint
  accentMix: number; // 0 = primary sky/cobalt, 1 = violet/indigo accent
  halo: number;
}

const SPACING = 14;

const LIGHT_BASE: [number, number, number] = [30, 41, 59];
const DARK_BASE: [number, number, number] = [148, 163, 184];

const LIGHT_PRIMARY: [number, number, number] = [37, 99, 235];
const DARK_PRIMARY: [number, number, number] = [56, 189, 248];

const LIGHT_ACCENT: [number, number, number] = [109, 74, 255];
const DARK_ACCENT: [number, number, number] = [167, 139, 250];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mixRgb(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

/** Fast deterministic hash in [0, 1] */
function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Slow, calm procedural corner patterns that gently appear and dissolve
 * with directional movement flowing outward toward the chatbox.
 */
function evalSlowCornerPattern(
  shapeId: number,
  u: number,
  v: number,
  dirProj: number,
  t: number,
  seed: number
): number {
  // Slow wave advancing cleanly in the direction of the chatbox
  const flow = dirProj * 0.42 - t * 0.48;

  switch (shapeId % 5) {
    case 0: {
      // Dendritic branching veins drifting gently toward the chatbox
      const veinA = Math.sin(u * 0.48 - v * 0.42 + seed * 0.7);
      const veinB = Math.cos((u + v) * 0.34 - t * 0.38 + seed);
      const wave = Math.sin(flow + veinA * 1.15);
      return smoothstep(-0.18, 0.72, wave * 0.65 + veinB * 0.35);
    }
    case 1: {
      // Soft stepped terraces advancing from the back corner toward the chatbox
      const terrace = Math.sin(dirProj * 0.54 - t * 0.42 + seed);
      const crossCut = Math.sin((u - v) * 0.42 + t * 0.22 + seed * 1.3);
      return smoothstep(-0.15, 0.75, terrace * 0.72 + crossCut * 0.28);
    }
    case 2: {
      // Slow-breathing 2x2 organic clusters appearing & fading gradually
      const bx = Math.floor(u / 2);
      const by = Math.floor(v / 2);
      const h = hash2(bx, by, seed);
      const phase = Math.sin(t * (0.28 + h * 0.26) - dirProj * 0.24 + h * 12.56);
      const block = smoothstep(-0.08, 0.68, phase);
      const sub = (u + v) % 2 === 0 || h > 0.45 ? 1 : 0.45;
      return block * sub;
    }
    case 3: {
      // Slow cellular canopy drifting softly between generations
      const tickFloat = t * 0.24;
      const tickIdx = Math.floor(tickFloat);
      const frac = smoothstep(0.1, 0.9, tickFloat - tickIdx);
      const a = hash2(u, v, seed + tickIdx) > 0.48 ? 1 : 0.12;
      const b = hash2(u, v, seed + tickIdx + 1) > 0.48 ? 1 : 0.12;
      const directionalCarry = smoothstep(-0.4, 0.8, Math.sin(flow + seed));
      return lerp(a, b, frac) * (0.55 + 0.45 * directionalCarry);
    }
    default: {
      // Sweeping diagonal lattice ripples moving calmly toward the center
      const ripple = Math.sin(Math.hypot(u, v) * 0.46 - t * 0.44 + seed);
      const lattice = Math.cos(u * 0.52 + v * 0.26 - t * 0.25);
      return smoothstep(-0.2, 0.74, ripple * 0.62 + lattice * 0.38);
    }
  }
}

/** Check if a pixel coordinate falls inside the padded chatbox exclusion zone */
function isInsidePaddedBox(px: number, py: number, box: RectBox, pad: number): boolean {
  return (
    px > box.left - pad &&
    px < box.right + pad &&
    py > box.top - pad &&
    py < box.bottom + pad
  );
}

/**
 * Ensures no isolated rigid straight 1-dot vertical or horizontal ruler line
 * of length >= 3 ever forms — organically staggers or breaks straight runs.
 */
function breakStraightRuns(
  nodes: TreeDotNode[],
  box: RectBox,
  maxCols: number,
  maxRows: number,
  seed: number
): TreeDotNode[] {
  const cellSet = new Set<string>();
  for (const n of nodes) {
    cellSet.add(`${n.col},${n.row}`);
  }

  const has = (c: number, r: number) => cellSet.has(`${c},${r}`);
  const result: TreeDotNode[] = [];
  const used = new Set<string>();

  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    let col = n.col;
    let row = n.row;

    // Detect isolated vertical ruler segment (above & below present, neither left nor right)
    const isoVertical =
      has(col, row - 1) &&
      has(col, row + 1) &&
      !has(col - 1, row) &&
      !has(col + 1, row) &&
      (has(col, row - 2) || has(col, row + 2));

    // Detect isolated horizontal ruler segment (left & right present, neither above nor below)
    const isoHorizontal =
      has(col - 1, row) &&
      has(col + 1, row) &&
      !has(col, row - 1) &&
      !has(col, row + 1) &&
      (has(col - 2, row) || has(col + 2, row));

    if (isoVertical) {
      const h = hash2(col, row, seed + 1777);
      if (row % 3 === 0) {
        // Gently offset by 1 cell laterally to turn a straight wire into an organic staggered step
        const shift = h > 0.5 ? 1 : -1;
        const candCol = clamp(col + shift, 0, maxCols);
        if (!isInsidePaddedBox(candCol * SPACING, row * SPACING, box, 14)) {
          col = candCol;
        }
      } else if (row % 3 === 1 && h < 0.34) {
        // Occasional natural breathing gap along sparse threads
        continue;
      }
    } else if (isoHorizontal) {
      const h = hash2(col, row, seed + 1999);
      if (col % 3 === 0) {
        const shift = h > 0.5 ? 1 : -1;
        const candRow = clamp(row + shift, 0, maxRows);
        if (!isInsidePaddedBox(col * SPACING, candRow * SPACING, box, 14)) {
          row = candRow;
        }
      } else if (col % 3 === 1 && h < 0.34) {
        continue;
      }
    }

    const key = `${col},${row}`;
    if (!used.has(key)) {
      used.add(key);
      result.push({
        ...n,
        col,
        row,
      });
    }
  }

  return result;
}

/**
 * Generates an organic tree-like structure of grid dots growing from a corner
 * (broad, major area at the back) steadily in the direction of the chatbox,
 * tapering to a narrower, sparser canopy as branches approach the textbox.
 */
function buildCornerToChatboxTree(
  corner: CornerId,
  anchor: { x: number; y: number },
  box: RectBox,
  maxCols: number,
  maxRows: number,
  seed: number
): TreeDotNode[] {
  // Aim toward a narrow corridor along the facing side of the chatbox
  const pad = 20;
  let targetX = box.left;
  let targetY = box.top;

  if (corner === 0) {
    if (Math.random() > 0.42) {
      targetX = box.left + box.width * (0.08 + Math.random() * 0.28);
      targetY = box.top - pad;
    } else {
      targetX = box.left - pad;
      targetY = box.top + box.height * (0.14 + Math.random() * 0.38);
    }
  } else if (corner === 1) {
    if (Math.random() > 0.42) {
      targetX = box.left + box.width * (0.64 + Math.random() * 0.28);
      targetY = box.top - pad;
    } else {
      targetX = box.right + pad;
      targetY = box.top + box.height * (0.14 + Math.random() * 0.38);
    }
  } else if (corner === 2) {
    if (Math.random() > 0.42) {
      targetX = box.left + box.width * (0.08 + Math.random() * 0.28);
      targetY = box.bottom + pad;
    } else {
      targetX = box.left - pad;
      targetY = box.top + box.height * (0.48 + Math.random() * 0.38);
    }
  } else {
    if (Math.random() > 0.42) {
      targetX = box.left + box.width * (0.64 + Math.random() * 0.28);
      targetY = box.bottom + pad;
    } else {
      targetX = box.right + pad;
      targetY = box.top + box.height * (0.48 + Math.random() * 0.38);
    }
  }

  const dxTotal = targetX - anchor.x;
  const dyTotal = targetY - anchor.y;
  const totalDist = Math.max(80, Math.hypot(dxTotal, dyTotal));
  const mainAngle = Math.atan2(dyTotal, dxTotal);
  const dirX = dxTotal / totalDist;
  const dirY = dyTotal / totalDist;
  const perpX = -dirY;
  const perpY = dirX;

  const nodes: TreeDotNode[] = [];
  const occupied = new Map<string, number>();

  const addNode = (
    col: number,
    row: number,
    order: number,
    taper: number,
    depth: number
  ) => {
    if (col < 0 || row < 0 || col > maxCols || row > maxRows) return;
    const px = col * SPACING;
    const py = row * SPACING;
    if (isInsidePaddedBox(px, py, box, 14)) return;

    const key = `${col},${row}`;
    const existingIdx = occupied.get(key);
    const clampedOrder = clamp(order, 0, 1);
    const clampedTaper = clamp(taper, 0, 1);

    if (existingIdx !== undefined) {
      if (clampedOrder < nodes[existingIdx].order) {
        nodes[existingIdx].order = clampedOrder;
      }
      if (depth < nodes[existingIdx].depth) {
        nodes[existingIdx].depth = depth;
      }
      return;
    }

    occupied.set(key, nodes.length);
    nodes.push({
      col,
      row,
      order: clampedOrder,
      taper: clampedTaper,
      depth,
      jitter: hash2(col, row, seed + 503),
    });
  };

  interface BranchTask {
    x: number;
    y: number;
    angle: number;
    maxSteps: number;
    startOrder: number;
    depth: number;
    localSeed: number;
  }

  const queue: BranchTask[] = [];
  const stepPx = SPACING * 0.96;
  const trunkSteps = Math.max(12, Math.min(34, Math.round(totalDist / stepPx)));

  // Broad root base at the back corner: central trunk + 2 wide lateral root trunks
  queue.push({
    x: anchor.x,
    y: anchor.y,
    angle: mainAngle + (Math.random() - 0.5) * 0.24,
    maxSteps: trunkSteps,
    startOrder: 0,
    depth: 0,
    localSeed: seed + 11,
  });

  // Two flanking root limbs in the major corner area behind/beside the main trunk
  for (const side of [-1, 1]) {
    const rootSpread = (26 + Math.random() * 28) * side;
    const rootBackShift = Math.random() * 14;
    const startX = anchor.x + perpX * rootSpread - dirX * rootBackShift;
    const startY = anchor.y + perpY * rootSpread - dirY * rootBackShift;
    const sideSteps = Math.round(trunkSteps * (0.44 + Math.random() * 0.24));
    queue.push({
      x: startX,
      y: startY,
      angle: mainAngle + side * (0.28 + Math.random() * 0.2),
      maxSteps: sideSteps,
      startOrder: 0.04 + Math.random() * 0.05,
      depth: 1,
      localSeed: seed + (side > 0 ? 37 : 71),
    });
  }

  let processedBranches = 0;
  const MAX_BRANCHES = 28;
  const MAX_NODES = 185;

  while (queue.length > 0 && processedBranches < MAX_BRANCHES && nodes.length < MAX_NODES) {
    const task = queue.shift()!;
    processedBranches += 1;

    let x = task.x;
    let y = task.y;
    let angle = task.angle;
    let stepsSinceFork = 0;

    for (let s = 0; s <= task.maxSteps; s += 1) {
      if (nodes.length >= MAX_NODES) break;

      const proj = ((x - anchor.x) * dirX + (y - anchor.y) * dirY) / totalDist;
      const progress = clamp(proj, 0, 1);

      const lateralOffset = (x - anchor.x) * perpX + (y - anchor.y) * perpY;
      // Wide allowance at the corner (~128px), narrowing down to ~32px right near the chatbox
      const maxCorridorWidth = lerp(128, 32, Math.pow(progress, 0.85));
      if (Math.abs(lateralOffset) > maxCorridorWidth && s > 2) {
        break;
      }

      const col = Math.round(x / SPACING);
      const row = Math.round(y / SPACING);

      if (isInsidePaddedBox(col * SPACING, row * SPACING, box, 15)) {
        break;
      }

      const localProgress = s / Math.max(1, task.maxSteps);
      const order = clamp(
        task.startOrder + localProgress * (1 - task.startOrder) * (task.depth === 0 ? 0.96 : 0.72),
        0,
        1
      );

      const thinGate = hash2(col, row, task.localSeed + s);
      const shouldDraw =
        progress < 0.62 ||
        task.depth === 0 ||
        thinGate > lerp(0, 0.42, (progress - 0.62) / 0.38);

      if (shouldDraw) {
        addNode(col, row, order, progress, task.depth);

        // Major area density at the back corner: thicken trunk & primary roots near the corner
        if (progress < 0.36 && task.depth <= 1 && s % 2 === 0) {
          const thickSide = hash2(col, row, task.localSeed + 99) > 0.5 ? 1 : -1;
          const ox = Math.round(perpX * thickSide);
          const oy = Math.round(perpY * thickSide);
          if (ox !== 0 || oy !== 0) {
            addNode(col + ox, row + oy, order + 0.02, progress * 0.9, task.depth + 1);
          }
        }
      }

      stepsSinceFork += 1;
      const canFork =
        task.depth < 3 &&
        queue.length < 22 &&
        s >= 2 &&
        s < task.maxSteps - 2 &&
        stepsSinceFork >= (task.depth === 0 ? 3 : 4) &&
        progress < 0.8;

      if (canFork) {
        const forkProb = lerp(0.46, 0.14, progress) * (task.depth === 0 ? 1 : 0.72);
        const rFork = hash2(col + s * 3, row, task.localSeed + 211);
        if (rFork < forkProb) {
          stepsSinceFork = 0;
          const forkSide = hash2(col, row + s, task.localSeed + 313) > 0.5 ? 1 : -1;
          const spreadAngle = lerp(0.58, 0.3, progress) * (0.78 + rFork * 0.4);
          const remainingSteps = Math.max(
            3,
            Math.round((task.maxSteps - s) * lerp(0.68, 0.42, progress))
          );

          queue.push({
            x,
            y,
            angle: angle + forkSide * spreadAngle,
            maxSteps: remainingSteps,
            startOrder: order + 0.03,
            depth: task.depth + 1,
            localSeed: task.localSeed + processedBranches * 29 + s * 7,
          });

          if (progress < 0.42 && task.depth === 0 && rFork < forkProb * 0.45) {
            queue.push({
              x,
              y,
              angle: angle - forkSide * (spreadAngle * 0.92),
              maxSteps: Math.max(3, Math.round(remainingSteps * 0.8)),
              startOrder: order + 0.05,
              depth: task.depth + 1,
              localSeed: task.localSeed + processedBranches * 43 + s * 11,
            });
          }
        }
      }

      // Organic curvature so trunks never become rigid ruler-straight segments
      const wobble = (hash2(s, processedBranches, task.localSeed) - 0.5) * 0.3;
      const angleToTarget = Math.atan2(targetY - y, targetX - x);
      const steerWeight = task.depth === 0 ? 0.25 : progress > 0.55 ? 0.16 : 0.05;
      let diff = angleToTarget - angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      angle += diff * steerWeight + wobble * (1 - progress * 0.4);

      x += Math.cos(angle) * stepPx;
      y += Math.sin(angle) * stepPx;
    }
  }

  return breakStraightRuns(nodes, box, maxCols, maxRows, seed + 991);
}

/**
 * Generates a slow-building organic dot-matrix pattern band connecting two corners:
 * NEVER forms a straight 1-dot line — instead weaves along a gently curving ribbon
 * with randomized narrow pinches and broader patterned swells (braided tree veins,
 * broken mosaic clusters, cellular archipelagos, or diagonal terraced waves).
 */
function buildCornerConnectionTree(
  from: CornerId,
  to: CornerId,
  a: { x: number; y: number },
  b: { x: number; y: number },
  box: RectBox,
  width: number,
  height: number,
  maxCols: number,
  maxRows: number,
  seed: number
): TreeDotNode[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const spanDist = Math.max(120, Math.hypot(dx, dy));
  const ux = dx / spanDist;
  const uy = dy / spanDist;
  const nx = -uy;
  const ny = ux;

  // Build organic S-curved / arched cubic Bezier control points well outside the chatbox
  let cp1X = lerp(a.x, b.x, 0.32);
  let cp1Y = lerp(a.y, b.y, 0.32);
  let cp2X = lerp(a.x, b.x, 0.68);
  let cp2Y = lerp(a.y, b.y, 0.68);

  const flipBend = Math.random() > 0.5 ? 1 : -1;

  if ((from === 0 && to === 1) || (from === 1 && to === 0)) {
    // Top edge: gentle meandering wave above chatbox
    const safeMaxY = Math.max(58, box.top - 44);
    cp1Y = clamp(42 + Math.random() * Math.min(72, safeMaxY - 34), 28, safeMaxY);
    cp2Y = clamp(42 + Math.random() * Math.min(72, safeMaxY - 34), 28, safeMaxY);
    if (Math.abs(cp1Y - cp2Y) < 28) {
      cp2Y = clamp(cp1Y + flipBend * 42, 28, safeMaxY);
    }
  } else if ((from === 2 && to === 3) || (from === 3 && to === 2)) {
    // Bottom edge: gentle meandering wave below chatbox
    const safeMinY = Math.min(height - 58, box.bottom + 44);
    cp1Y = clamp(height - 42 - Math.random() * Math.min(72, height - safeMinY - 24), safeMinY, height - 28);
    cp2Y = clamp(height - 42 - Math.random() * Math.min(72, height - safeMinY - 24), safeMinY, height - 28);
    if (Math.abs(cp1Y - cp2Y) < 28) {
      cp2Y = clamp(cp1Y + flipBend * 42, safeMinY, height - 28);
    }
  } else if ((from === 0 && to === 2) || (from === 2 && to === 0)) {
    // Left vertical margin: S-bend weaving between behind-sidebar edge and open margin (never a straight line!)
    const leftMinX = Math.max(18, a.x - 18);
    const leftMaxX = Math.max(leftMinX + 56, box.left - 34);
    const spanMargin = leftMaxX - leftMinX;
    cp1X = leftMinX + spanMargin * (0.22 + Math.random() * 0.25);
    cp2X = leftMinX + spanMargin * (0.58 + Math.random() * 0.34);
    if (flipBend < 0) {
      const tmp = cp1X;
      cp1X = cp2X;
      cp2X = tmp;
    }
  } else if ((from === 1 && to === 3) || (from === 3 && to === 1)) {
    // Right vertical margin: S-bend weaving between chatbox right margin and right edge
    const rightMaxX = width - 18;
    const rightMinX = Math.min(rightMaxX - 56, box.right + 34);
    const spanMargin = rightMaxX - rightMinX;
    cp1X = rightMinX + spanMargin * (0.18 + Math.random() * 0.3);
    cp2X = rightMinX + spanMargin * (0.55 + Math.random() * 0.34);
    if (flipBend < 0) {
      const tmp = cp1X;
      cp1X = cp2X;
      cp2X = tmp;
    }
  } else {
    // Diagonal corner-to-corner: graceful wide arc routing above or below chatbox
    const goAbove = Math.random() > 0.5;
    const safeY = goAbove ? Math.max(42, box.top - 52) : Math.min(height - 42, box.bottom + 52);
    cp1X = lerp(a.x, b.x, 0.28) + flipBend * 48;
    cp1Y = lerp(a.y, safeY, 0.78);
    cp2X = lerp(a.x, b.x, 0.72) - flipBend * 48;
    cp2Y = lerp(b.y, safeY, 0.78);
  }

  // Secondary organic sway so centerline continuously meanders
  const swayAmp = 18 + Math.random() * 24;
  const swayCycles = 1.5 + Math.random() * 1.5;
  const swayPhase = Math.random() * Math.PI * 2;

  // Variable width modulation: alternates organically between narrow pinches and broader pattern swells!
  const widthLobes = 2 + Math.floor(Math.random() * 3); // 2, 3, or 4 swells/pinches
  const widthPhase = Math.random() * Math.PI * 2;
  const baseBroadness = 3.2 + Math.random() * 2.1; // broader pocket half-width in grid cells
  const baseNarrowness = 1.15 + Math.random() * 0.65; // narrow waist half-width in grid cells
  const patternKind = Math.floor(Math.random() * 4);
  const meetInMiddle = Math.random() > 0.45;

  const evalCurve = (s: number): { x: number; y: number } => {
    const inv = 1 - s;
    const bx =
      inv * inv * inv * a.x +
      3 * inv * inv * s * cp1X +
      3 * inv * s * s * cp2X +
      s * s * s * b.x;
    const by =
      inv * inv * inv * a.y +
      3 * inv * inv * s * cp1Y +
      3 * inv * s * s * cp2Y +
      s * s * s * b.y;
    const sway = Math.sin(s * Math.PI) * Math.sin(s * Math.PI * swayCycles + swayPhase) * swayAmp;
    return {
      x: clamp(bx + nx * sway, 10, width - 10),
      y: clamp(by + ny * sway, 10, height - 10),
    };
  };

  // Sample curve stations densely enough to paint seamless 2D grid-cell pattern bands
  const sampleCount = Math.max(36, Math.min(120, Math.round(spanDist / (SPACING * 0.72))));
  const nodes: TreeDotNode[] = [];
  const occupied = new Map<string, number>();
  const MAX_CONN_NODES = 240;

  const addNode = (
    col: number,
    row: number,
    order: number,
    taper: number,
    depth: number
  ) => {
    if (col < 0 || row < 0 || col > maxCols || row > maxRows) return;
    const px = col * SPACING;
    const py = row * SPACING;
    if (isInsidePaddedBox(px, py, box, 16)) return;

    const key = `${col},${row}`;
    const existing = occupied.get(key);
    const cOrder = clamp(order, 0, 1);
    const cTaper = clamp(taper, 0, 1);
    if (existing !== undefined) {
      if (cOrder < nodes[existing].order) nodes[existing].order = cOrder;
      if (depth < nodes[existing].depth) nodes[existing].depth = depth;
      return;
    }
    if (nodes.length >= MAX_CONN_NODES) return;

    occupied.set(key, nodes.length);
    nodes.push({
      col,
      row,
      order: cOrder,
      taper: cTaper,
      depth,
      jitter: hash2(col, row, seed + 881),
    });
  };

  for (let i = 0; i <= sampleCount; i += 1) {
    const s = i / sampleCount;
    const pt = evalCurve(s);
    const ptPrev = evalCurve(Math.max(0, s - 0.02));
    const ptNext = evalCurve(Math.min(1, s + 0.02));
    const tx = ptNext.x - ptPrev.x;
    const ty = ptNext.y - ptPrev.y;
    const tLen = Math.max(1, Math.hypot(tx, ty));
    const tangX = tx / tLen;
    const tangY = ty / tLen;
    const localPerpX = -tangY;
    const localPerpY = tangX;

    // 0 near either corner root, 1 in the mid-span
    const centerFrac = 1 - Math.abs(s * 2 - 1);
    // Variable half-width combining broad corner roots + alternating narrow/broad random swells!
    const swellWave = 0.5 + 0.5 * Math.sin(s * Math.PI * widthLobes + widthPhase);
    const cornerFlare = Math.pow(1 - centerFrac, 1.8) * 2.2;
    const halfWidthCells = lerp(baseNarrowness, baseBroadness, swellWave) + cornerFlare;

    // Normalized order for smooth slow buildup (either corner-to-corner or meeting smoothly in middle)
    const baseOrder = meetInMiddle ? centerFrac : s;

    const baseCol = Math.round(pt.x / SPACING);
    const baseRow = Math.round(pt.y / SPACING);
    const scanRad = Math.ceil(halfWidthCells) + 1;

    for (let dr = -scanRad; dr <= scanRad; dr += 1) {
      for (let dc = -scanRad; dc <= scanRad; dc += 1) {
        const col = baseCol + dc;
        const row = baseRow + dr;
        if (col < 0 || row < 0 || col > maxCols || row > maxRows) continue;

        const cellX = col * SPACING;
        const cellY = row * SPACING;
        if (isInsidePaddedBox(cellX, cellY, box, 16)) continue;

        // Signed lateral & longitudinal distances relative to this curve station (in cells)
        const relX = (cellX - pt.x) / SPACING;
        const relY = (cellY - pt.y) / SPACING;
        const along = relX * tangX + relY * tangY;
        if (Math.abs(along) > 1.15) continue;

        const lat = relX * localPerpX + relY * localPerpY;
        const absLat = Math.abs(lat);
        if (absLat > halfWidthCells) continue;

        const latNorm = absLat / Math.max(0.8, halfWidthCells);
        const hCell = hash2(col, row, seed + 317);

        let keep = false;
        let depth = 1;

        if (patternKind === 0) {
          // Braided organic tree strands weaving apart in broad pockets & converging in narrow pinches
          const strandSpread = Math.max(0.65, halfWidthCells * 0.52);
          const waveA = Math.sin(s * 14 + seed * 0.7) * strandSpread;
          const waveB = -Math.sin(s * 11 + seed * 1.3 + 1.2) * strandSpread * 0.88;
          const distA = Math.abs(lat - waveA);
          const distB = Math.abs(lat - waveB);
          const onStrand = distA < 0.72 || (halfWidthCells > 2.2 && distB < 0.7);
          const twigLeaf =
            halfWidthCells > 2.5 &&
            latNorm < 0.92 &&
            hCell > 0.72 &&
            ((col + row) % 2 === 0);
          keep = (onStrand && hCell > 0.16) || twigLeaf;
          depth = distA < 0.72 ? 0 : twigLeaf ? 2 : 1;
        } else if (patternKind === 1) {
          // Broken mosaic & stepping diamond clusters (broad textured patches + narrow diagonal pairs)
          const gx = Math.floor(col / 2);
          const gy = Math.floor(row / 2);
          const clusterOn = hash2(gx, gy, seed + 61) > lerp(0.32, 0.56, latNorm);
          const diamondMask = (col + row) % 2 === 0 || hCell > 0.64;
          const narrowBridge = halfWidthCells < 2.2 && absLat < 1.1 && (col + row) % 2 === 0 && hCell > 0.22;
          keep = (clusterOn && diamondMask && hCell > 0.18) || narrowBridge;
          depth = latNorm < 0.42 ? 0 : latNorm < 0.75 ? 1 : 2;
        } else if (patternKind === 2) {
          // Organic cellular archipelago drift (soft harmonic islands pinching narrow & swelling broad)
          const field =
            Math.sin(col * 0.58 + row * 0.34 + seed) * 0.5 +
            Math.cos(col * 0.29 - row * 0.61 + seed * 1.7) * 0.5;
          const threshold = lerp(-0.18, 0.42, latNorm);
          keep = field > threshold && hCell > lerp(0.24, 0.52, latNorm);
          depth = field > 0.38 && latNorm < 0.45 ? 0 : latNorm < 0.72 ? 1 : 2;
        } else {
          // Broken oblique terraced waves slicing diagonally across the narrow/broad corridor
          const diagWave = Math.sin(col * 0.62 + row * 0.52 + seed * 0.9);
          const ribHit = diagWave > lerp(-0.08, 0.46, latNorm);
          const staggerBreak = hCell > lerp(0.2, 0.54, latNorm);
          keep = ribHit && staggerBreak;
          depth = diagWave > 0.55 && latNorm < 0.45 ? 0 : latNorm < 0.75 ? 1 : 2;
        }

        if (keep) {
          // Center builds smoothly first, broader outer pattern petals bloom gently right behind it
          const nodeOrder = clamp(baseOrder * 0.9 + latNorm * 0.1, 0, 1);
          // Narrowness / outer edge gets slightly gentler taper weight
          const nodeTaper = clamp(
            latNorm * 0.55 + (1 - swellWave) * 0.3 + centerFrac * 0.15,
            0,
            1
          );
          addNode(col, row, nodeOrder, nodeTaper, depth);
        }
      }
    }
  }

  return breakStraightRuns(nodes, box, maxCols, maxRows, seed + 1237);
}

export const CornerDotMatrix: React.FC<CornerDotMatrixProps> = ({
  boosted = false,
  sidebarCollapsed = false,
  chatboxRef,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boostedRef = useRef(boosted);
  boostedRef.current = boosted;
  const sidebarCollapsedRef = useRef(sidebarCollapsed);
  sidebarCollapsedRef.current = sidebarCollapsed;
  const chatboxRefLatest = useRef(chatboxRef);
  chatboxRefLatest.current = chatboxRef;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const prefersReducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const isReduced = () =>
      prefersReducedQuery.matches ||
      document.documentElement.getAttribute('data-reduced-motion') === 'true';

    const readDark = () => document.documentElement.classList.contains('dark');

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    let targetDark = readDark() ? 1 : 0;
    let curDark = targetDark;
    let curBoost = boostedRef.current ? 1 : 0;
    let simTime = 0;
    let lastTs = performance.now();
    let rafId = 0;
    let stopped = false;

    const getTargetSidebarRight = () => {
      if (width < 768) return 0;
      const panelW = sidebarCollapsedRef.current ? 76 : 272;
      return panelW + 16; // matches Sidebar pl-4 (16px) + floating panel width
    };
    let curSidebarRight = getTargetSidebarRight();

    // Very calm, slow-evolving corner shape states
    const cornerStates: CornerPatternState[] = [0, 1, 2, 3].map((i) => ({
      currentShape: i % 5,
      nextShape: (i + 2) % 5,
      morph: 0,
      timer: i * 1.9,
      duration: 8.5 + i * 1.1,
      seed: 101 + i * 37,
      nextSeed: 211 + i * 53,
    }));

    const connections: CornerConnectionTree[] = [];
    const chatTrees: ChatboxGrowthTree[] = [];
    let nextConnectionCooldown = 2.8;
    let nextChatTreeCooldown = 0.6;
    let lastTreeCorner: CornerId = 3;
    let rngCounter = 1;

    const getChatboxRect = (): RectBox => {
      const el = chatboxRefLatest.current?.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 40 && rect.height > 40) {
          return {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          };
        }
      }
      const cx = (width + curSidebarRight) * 0.5;
      const cy = height * 0.52;
      const w = Math.min(720, (width - curSidebarRight) * 0.72);
      return {
        left: cx - w / 2,
        right: cx + w / 2,
        top: cy - 76,
        bottom: cy + 76,
        width: w,
        height: 152,
      };
    };

    const getCornerAnchor = (corner: CornerId): { x: number; y: number } => {
      const isDesktop = width >= 768;
      const topY = isDesktop ? 22 : 16;
      const bottomY = isDesktop ? height - 22 : height - 14;
      // Left corners emerge calmly from right behind the floating sidebar's rounded corners
      const leftX = isDesktop ? Math.max(24, curSidebarRight - 10) : 16;
      const rightX = width - 16;

      switch (corner) {
        case 0:
          return { x: leftX, y: topY };
        case 1:
          return { x: rightX, y: topY };
        case 2:
          return { x: leftX, y: bottomY };
        case 3:
          return { x: rightX, y: bottomY };
      }
    };

    const spawnConnectionTree = () => {
      const pairs: Array<[CornerId, CornerId]> = [
        [0, 1], // Top-left <-> Top-right
        [2, 3], // Bottom-left <-> Bottom-right
        [1, 3], // Top-right <-> Bottom-right
        [0, 2], // Top-left <-> Bottom-left
        [0, 3], // Diagonal TL <-> BR
        [1, 2], // Diagonal TR <-> BL
      ];
      const pair = pairs[Math.floor(Math.random() * pairs.length)];
      const flip = Math.random() > 0.5;
      const from = flip ? pair[1] : pair[0];
      const to = flip ? pair[0] : pair[1];

      const box = getChatboxRect();
      const maxCols = Math.ceil(width / SPACING) + 1;
      const maxRows = Math.ceil(height / SPACING) + 1;
      rngCounter += 1;

      const nodes = buildCornerConnectionTree(
        from,
        to,
        getCornerAnchor(from),
        getCornerAnchor(to),
        box,
        width,
        height,
        maxCols,
        maxRows,
        rngCounter * 53
      );
      if (nodes.length < 4) return;

      const modes: Array<'forward' | 'reverse' | 'center-out'> = [
        'forward',
        'reverse',
        'center-out',
      ];
      connections.push({
        from,
        to,
        nodes,
        age: 0,
        // Slow, smooth buildup, gentle hold, slow dissolve
        buildDuration: 8.5 + Math.random() * 4.0,
        holdDuration: 3.2 + Math.random() * 2.2,
        fadeDuration: 4.5 + Math.random() * 2.2,
        accentMix: Math.random(),
        dissolveMode: modes[Math.floor(Math.random() * modes.length)],
      });
    };

    const spawnChatboxTree = (initialAge = 0) => {
      // Rotate smoothly among corners so growth doesn't clump on one corner
      const activeCorners = new Set(chatTrees.map((tr) => tr.corner));
      const candidates = ([0, 1, 2, 3] as CornerId[]).filter(
        (c) => !activeCorners.has(c) && c !== lastTreeCorner
      );
      const fallback = ([0, 1, 2, 3] as CornerId[]).filter((c) => !activeCorners.has(c));
      const pool = candidates.length > 0 ? candidates : fallback.length > 0 ? fallback : ([0, 1, 2, 3] as CornerId[]);
      const corner = pool[Math.floor(Math.random() * pool.length)];
      lastTreeCorner = corner;

      const box = getChatboxRect();
      const maxCols = Math.ceil(width / SPACING) + 1;
      const maxRows = Math.ceil(height / SPACING) + 1;
      rngCounter += 1;

      const nodes = buildCornerToChatboxTree(
        corner,
        getCornerAnchor(corner),
        box,
        maxCols,
        maxRows,
        rngCounter * 71
      );
      if (nodes.length < 6) return;

      chatTrees.push({
        corner,
        nodes,
        age: initialAge,
        // Calm, gradual tree-like buildup from corner toward chatbox, then gentle fade
        buildDuration: 7.8 + Math.random() * 3.8,
        holdDuration: 2.8 + Math.random() * 2.2,
        fadeDuration: 4.2 + Math.random() * 2.2,
        accentMix: Math.random(),
        dissolveFromTip: Math.random() > 0.45,
      });
    };

    // Start with one calm tree gently beginning its buildup on load
    spawnChatboxTree(1.6);

    const drawFrame = (t: number, reduced: boolean) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const baseRgb = mixRgb(LIGHT_BASE, DARK_BASE, curDark);
      const primaryRgb = mixRgb(LIGHT_PRIMARY, DARK_PRIMARY, curDark);
      const accentRgb = mixRgb(LIGHT_ACCENT, DARK_ACCENT, curDark);
      const boostFactor = 1 + curBoost * 0.1;

      const box = getChatboxRect();
      const chatCenterX = (box.left + box.right) * 0.5;
      const chatCenterY = (box.top + box.bottom) * 0.5;
      const maxCols = Math.ceil(width / SPACING) + 1;
      const maxRows = Math.ceil(height / SPACING) + 1;

      const activeCells = new Map<number, CellDrawAccum>();

      const addDot = (
        col: number,
        row: number,
        alpha: number,
        radiusBoost: number,
        colorMix: number,
        accentMix: number,
        halo = 0
      ) => {
        if (col < 0 || row < 0 || col > maxCols || row > maxRows || alpha <= 0.015) return;
        const px = col * SPACING;
        const py = row * SPACING;

        // Keep the chatbox interior completely clean
        if (isInsidePaddedBox(px, py, box, 6)) return;

        const key = row * 10000 + col;
        const prev = activeCells.get(key);
        if (!prev) {
          activeCells.set(key, { alpha, radiusBoost, colorMix, accentMix, halo });
        } else {
          if (alpha > prev.alpha) {
            prev.colorMix = Math.max(prev.colorMix, colorMix);
            prev.accentMix = lerp(prev.accentMix, accentMix, 0.55);
          }
          prev.alpha = Math.min(0.88, Math.max(prev.alpha, alpha) + Math.min(prev.alpha, alpha) * 0.22);
          prev.radiusBoost = Math.max(prev.radiusBoost, radiusBoost);
          prev.halo = Math.max(prev.halo, halo);
        }
      };

      // =========================================================================
      // 1. MAJOR BACK CORNER AREAS (BEHIND SIDEBAR CORNERS ON LEFT)
      //    Dense at the back corner, slowly appearing in the direction of the
      //    chatbox and naturally narrowing/thinning in density toward the center.
      // =========================================================================
      const isDesktop = width >= 768;
      const rightSpanX = isDesktop ? Math.min(390, width * 0.3) : Math.min(220, width * 0.48);
      // Left corners wrap richly from x=0 (behind sidebar's left corner) out past sidebar's right corner
      const leftSpanX = isDesktop ? curSidebarRight + 255 : rightSpanX;
      const cornerSpanY = isDesktop ? Math.min(315, height * 0.36) : Math.min(205, height * 0.27);
      const topOriginY = 0;

      for (let cornerIdx = 0; cornerIdx < 4; cornerIdx += 1) {
        const isLeft = cornerIdx === 0 || cornerIdx === 2;
        const isTop = cornerIdx === 0 || cornerIdx === 1;
        const st = cornerStates[cornerIdx];

        const minX = isLeft ? 0 : Math.max(0, width - rightSpanX);
        const maxX = isLeft ? Math.min(width, leftSpanX) : width;
        const minY = isTop ? topOriginY : Math.max(topOriginY, height - cornerSpanY);
        const maxY = isTop ? Math.min(height, topOriginY + cornerSpanY) : height;

        const cStart = Math.max(0, Math.floor(minX / SPACING));
        const cEnd = Math.min(maxCols, Math.ceil(maxX / SPACING));
        const rStart = Math.max(0, Math.floor(minY / SPACING));
        const rEnd = Math.min(maxRows, Math.ceil(maxY / SPACING));

        const focusX = isLeft ? (isDesktop ? curSidebarRight * 0.62 : 0) : width;
        const focusY = isTop ? topOriginY : height;
        const normSpanX = isLeft ? (isDesktop ? curSidebarRight * 0.38 + 255 : rightSpanX) : rightSpanX;

        // Unit direction vector pointing from this corner toward the chatbox center
        const toChatX = chatCenterX - focusX;
        const toChatY = chatCenterY - focusY;
        const toChatLen = Math.max(1, Math.hypot(toChatX, toChatY));
        const dirX = toChatX / toChatLen;
        const dirY = toChatY / toChatLen;

        for (let row = rStart; row <= rEnd; row += 1) {
          const py = row * SPACING;
          const dy = Math.abs(py - focusY) / cornerSpanY;
          if (dy >= 1.06) continue;
          const v = Math.round(Math.abs(py - focusY) / SPACING);

          for (let col = cStart; col <= cEnd; col += 1) {
            const px = col * SPACING;
            const dxRaw =
              isLeft && isDesktop && px < focusX
                ? ((focusX - px) / (focusX + 95)) * 0.38
                : Math.abs(px - focusX) / normSpanX;

            const dist = Math.hypot(dxRaw, dy);
            if (dist >= 1.06) continue;

            // Major dense area at the back corner, tapering steadily outward
            const envelope = Math.pow(Math.max(0, 1 - dist / 1.06), 1.32);
            if (envelope < 0.03) continue;

            // Spatial density thinning: denser in the back corner, progressively sparser toward chatbox
            const densityHash = hash2(col, row, 409 + cornerIdx * 29);
            const sparseThreshold = smoothstep(0.42, 0.98, dist) * 0.68;
            if (densityHash < sparseThreshold) continue;

            const u = Math.round(Math.abs(px - (isLeft ? 0 : width)) / SPACING);
            const dirProj = ((px - focusX) * dirX + (py - focusY) * dirY) / SPACING;

            if (reduced) {
              const staticShape = evalSlowCornerPattern(cornerIdx, u, v, dirProj, 0.5, st.seed);
              const alpha = (0.09 + staticShape * 0.28) * envelope;
              addDot(
                col,
                row,
                alpha,
                staticShape * 0.5,
                staticShape * 0.65,
                cornerIdx % 2 === 0 ? 0.25 : 0.72
              );
              continue;
            }

            // Very smooth, slow morph between evolving corner formations
            const sA = evalSlowCornerPattern(st.currentShape, u, v, dirProj, t, st.seed);
            const sB = evalSlowCornerPattern(st.nextShape, u, v, dirProj, t, st.nextSeed);
            const shapeIntensity = lerp(sA, sB, st.morph);

            // Slow directional appear/disappear tide moving outward toward the chatbox
            const dotRand = hash2(col, row, 911 + cornerIdx * 13);
            const slowBreath = Math.sin(t * (0.28 + dotRand * 0.28) - dirProj * 0.22 + dotRand * 12.56);
            const visibilityGate = smoothstep(-0.28, 0.45, slowBreath + shapeIntensity * 0.52);

            const activeStrength = shapeIntensity * visibilityGate;
            const ambientBack = 0.06 * envelope * (0.55 + 0.45 * smoothstep(-0.6, 0.8, slowBreath));
            const maxCornerAlpha = lerp(0.52, 0.64, curDark);
            const alpha = Math.min(
              maxCornerAlpha,
              (ambientBack + activeStrength * 0.42 * envelope) * boostFactor
            );

            if (alpha > 0.02) {
              // Dots slightly fuller deep in the corner, more delicate further out
              const backScale = lerp(1.0, 0.62, clamp(dist, 0, 1));
              addDot(
                col,
                row,
                alpha,
                activeStrength * 0.72 * backScale * envelope,
                Math.min(1, activeStrength * 0.85),
                cornerIdx % 2 === 0 ? 0.22 : 0.72,
                activeStrength > 0.78 ? (activeStrength - 0.78) * 0.85 * backScale : 0
              );
            }
          }
        }
      }

      if (!reduced) {
        // =========================================================================
        // 2. SLOW TREE-LIKE CORNER-TO-CORNER CONNECTIONS
        //    Smooth gradual buildup of dots to join corners, gentle hold, then
        //    slowly disappearing to let new patterns form.
        // =========================================================================
        for (const conn of connections) {
          const buildProgress = clamp(conn.age / conn.buildDuration, 0, 1);
          const fadeStart = conn.buildDuration + conn.holdDuration;
          const fadeProgress =
            conn.age > fadeStart
              ? clamp((conn.age - fadeStart) / conn.fadeDuration, 0, 1)
              : 0;

          if (fadeProgress >= 1) continue;

          for (const node of conn.nodes) {
            // Smooth, gradual appear window (no speedy moving dot head!)
            const appearStart = node.order * 0.86;
            const appearEnd = Math.min(1, appearStart + 0.16);
            const reveal = smoothstep(appearStart, appearEnd, buildProgress);
            if (reveal <= 0.01) continue;

            // Smooth, slow staggered disappear wave after hold
            let dissolve = 1;
            if (fadeProgress > 0) {
              let dissolveKey = node.order;
              if (conn.dissolveMode === 'reverse') {
                dissolveKey = 1 - node.order;
              } else if (conn.dissolveMode === 'center-out') {
                dissolveKey = 1 - Math.abs(node.order * 2 - 1);
              }
              const dStart = dissolveKey * 0.65 + node.jitter * 0.12;
              const dEnd = Math.min(1.02, dStart + 0.32);
              dissolve = 1 - smoothstep(dStart, dEnd, fadeProgress);
            }
            if (dissolve <= 0.01) continue;

            // Gentle slow living breath along the established connection
            const calmPulse = 0.82 + 0.18 * Math.sin(t * 0.55 - node.order * 3.5 + node.jitter * 6.28);
            // Very soft subtle warmth right as a dot finishes materializing (not a bright flash)
            const freshWarmth = reveal * (1 - reveal) * 1.4;

            const depthWeight = node.depth === 0 ? 1 : node.depth === 1 ? 0.78 : 0.6;
            const taperScale = lerp(1.0, 0.72, node.taper);
            const maxAlpha = lerp(0.56, 0.7, curDark);
            const alpha = Math.min(
              maxAlpha,
              (0.42 * depthWeight * taperScale * calmPulse + freshWarmth * 0.16) *
                reveal *
                dissolve *
                boostFactor
            );

            if (alpha > 0.02) {
              addDot(
                node.col,
                node.row,
                alpha,
                (0.48 * depthWeight * taperScale + freshWarmth * 0.24) * reveal,
                0.82,
                conn.accentMix,
                freshWarmth * 0.25 * dissolve
              );
            }
          }
        }

        // =========================================================================
        // 3. SLOW TREE-LIKE BUILDUP FROM CORNERS IN THE DIRECTION OF THE CHATBOX
        //    Major dense roots at the corner -> branching tree -> narrower,
        //    delicate tips approaching the chatbox. Zero bomb/explosion blooms.
        // =========================================================================
        for (const tree of chatTrees) {
          const buildProgress = clamp(tree.age / tree.buildDuration, 0, 1);
          const fadeStart = tree.buildDuration + tree.holdDuration;
          const fadeProgress =
            tree.age > fadeStart
              ? clamp((tree.age - fadeStart) / tree.fadeDuration, 0, 1)
              : 0;

          if (fadeProgress >= 1) continue;

          for (const node of tree.nodes) {
            // Each dot fades in slowly in tree order from corner toward chatbox
            const appearStart = node.order * 0.84;
            const appearEnd = Math.min(1, appearStart + 0.18);
            const reveal = smoothstep(appearStart, appearEnd, buildProgress);
            if (reveal <= 0.01) continue;

            // Slow, organic dissolve back out to make space for new tree patterns
            let dissolve = 1;
            if (fadeProgress > 0) {
              const dissolveKey = tree.dissolveFromTip ? 1 - node.order : node.order;
              const dStart = dissolveKey * 0.62 + node.jitter * 0.14;
              const dEnd = Math.min(1.02, dStart + 0.34);
              dissolve = 1 - smoothstep(dStart, dEnd, fadeProgress);
            }
            if (dissolve <= 0.01) continue;

            // Gentle slow breathing wave traveling subtly from corner root toward chatbox
            const breath = 0.82 + 0.18 * Math.sin(t * 0.5 - node.order * 4.2 + node.jitter * 6.28);
            const freshWarmth = reveal * (1 - reveal) * 1.25;

            // Stronger & fuller near the corner base, narrower & softer near the chatbox
            const depthWeight =
              node.depth === 0 ? 1.0 : node.depth === 1 ? 0.84 : node.depth === 2 ? 0.7 : 0.56;
            const taperOpacity = lerp(1.0, 0.58, node.taper);
            const taperRadius = lerp(0.82, 0.36, node.taper);
            const maxAlpha = lerp(0.58, 0.72, curDark);

            const alpha = Math.min(
              maxAlpha,
              (0.46 * depthWeight * taperOpacity * breath + freshWarmth * 0.14) *
                reveal *
                dissolve *
                boostFactor
            );

            if (alpha > 0.02) {
              addDot(
                node.col,
                node.row,
                alpha,
                (taperRadius * depthWeight + freshWarmth * 0.2) * reveal,
                lerp(0.76, 0.9, node.taper),
                tree.accentMix,
                freshWarmth * 0.22 * dissolve * taperOpacity
              );
            }
          }
        }
      }

      // =========================================================================
      // 4. SINGLE CLEAN RENDER PASS
      // =========================================================================
      for (const [key, dot] of activeCells.entries()) {
        const row = Math.floor(key / 10000);
        const col = key - row * 10000;
        const px = col * SPACING;
        const py = row * SPACING;

        const vividRgb = mixRgb(primaryRgb, accentRgb, dot.accentMix);
        const rgb = mixRgb(baseRgb, vividRgb, dot.colorMix);
        const rStr = `${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}`;

        const radius = 1.2 + dot.radiusBoost * 1.25;

        // Soft, understated ambient halo only on gently materializing/warm dots
        if (dot.halo > 0.12) {
          const haloAlpha = dot.alpha * dot.halo * lerp(0.18, 0.28, curDark);
          ctx.fillStyle = `rgba(${rStr}, ${haloAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, radius * 2.1, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = `rgba(${rStr}, ${dot.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      if (stopped) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const reduced = isReduced();
      const targetBoost = boostedRef.current ? 1 : 0;
      curBoost += (targetBoost - curBoost) * 0.06;
      curDark += (targetDark - curDark) * 0.1;
      curSidebarRight += (getTargetSidebarRight() - curSidebarRight) * 0.14;

      if (reduced) {
        curDark = targetDark;
        curSidebarRight = getTargetSidebarRight();
        drawFrame(0, true);
        rafId = 0;
        return;
      }

      // Smooth, measured overall tempo
      const speed = 1.18 + curBoost * 0.14;
      const stepDt = dt * speed;
      simTime += stepDt;

      // Advance slow corner pattern morphing
      for (const st of cornerStates) {
        st.timer += stepDt;
        const transitionWindow = 3.2;
        if (st.timer >= st.duration - transitionWindow) {
          st.morph = smoothstep(st.duration - transitionWindow, st.duration, st.timer);
        } else {
          st.morph = 0;
        }
        if (st.timer >= st.duration) {
          st.currentShape = st.nextShape;
          st.seed = st.nextSeed;
          let candidate = Math.floor(Math.random() * 5);
          if (candidate === st.currentShape) candidate = (candidate + 1) % 5;
          st.nextShape = candidate;
          rngCounter += 1;
          st.nextSeed = 131 + rngCounter * 73;
          st.timer = 0;
          st.morph = 0;
          st.duration = 8.2 + Math.random() * 4.2;
        }
      }

      // Advance & spawn slow corner-to-corner buildup connections
      nextConnectionCooldown -= stepDt;
      if (nextConnectionCooldown <= 0 && connections.length < 1) {
        spawnConnectionTree();
        nextConnectionCooldown = 3.8 + Math.random() * 3.5;
      }
      for (let i = connections.length - 1; i >= 0; i -= 1) {
        const c = connections[i];
        c.age += stepDt;
        if (c.age >= c.buildDuration + c.holdDuration + c.fadeDuration) {
          connections.splice(i, 1);
          nextConnectionCooldown = Math.max(nextConnectionCooldown, 2.2 + Math.random() * 2.4);
        }
      }

      // Advance & spawn slow tree-like corner -> chatbox growths
      nextChatTreeCooldown -= stepDt;
      if (nextChatTreeCooldown <= 0 && chatTrees.length < 2) {
        spawnChatboxTree(0);
        nextChatTreeCooldown = 3.6 + Math.random() * 3.4;
      }
      for (let i = chatTrees.length - 1; i >= 0; i -= 1) {
        const tr = chatTrees[i];
        tr.age += stepDt;
        if (tr.age >= tr.buildDuration + tr.holdDuration + tr.fadeDuration) {
          chatTrees.splice(i, 1);
        }
      }

      drawFrame(simTime, false);

      if (!document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (stopped || rafId) return;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        startLoop();
      }
    };

    const handleResize = () => {
      resize();
      curSidebarRight = getTargetSidebarRight();
      if (isReduced()) {
        drawFrame(0, true);
      }
    };

    let themeDelayTimer = 0;

    const observer = new MutationObserver(() => {
      const nextDark = readDark() ? 1 : 0;
      if (themeDelayTimer) {
        window.clearTimeout(themeDelayTimer);
        themeDelayTimer = 0;
      }
      if (isReduced()) {
        targetDark = nextDark;
        curDark = targetDark;
        drawFrame(0, true);
        return;
      }
      if (document.documentElement.classList.contains('pf-theme-transitioning')) {
        themeDelayTimer = window.setTimeout(() => {
          themeDelayTimer = 0;
          targetDark = nextDark;
          startLoop();
        }, 110);
        return;
      }
      targetDark = nextDark;
      startLoop();
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-reduced-motion'],
    });

    const handleReducedChange = () => {
      if (isReduced()) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        drawFrame(0, true);
      } else {
        startLoop();
      }
    };

    window.addEventListener('resize', handleResize, { passive: true });
    prefersReducedQuery.addEventListener('change', handleReducedChange);
    document.addEventListener('visibilitychange', handleVisibility);

    if (isReduced()) {
      drawFrame(0, true);
    } else {
      startLoop();
    }

    return () => {
      stopped = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (themeDelayTimer) window.clearTimeout(themeDelayTimer);
      observer.disconnect();
      window.removeEventListener('resize', handleResize);
      prefersReducedQuery.removeEventListener('change', handleReducedChange);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <motion.div
      aria-hidden="true"
      data-theme-section="background"
      initial={prefersReducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.55, ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-none fixed inset-0 z-[1] overflow-hidden"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </motion.div>
  );
};
