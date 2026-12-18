import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface BrandLogoProps {
  /** Pixel width of the pill logo; height automatically follows exact 100:66 Canva ratio */
  width?: number;
  /** Subtle hover lift & click smiling-eyes morph reaction when used in navigation chrome */
  interactive?: boolean;
  /** Glow intensity preset matching navbar vs full-screen preview */
  glow?: 'subtle' | 'normal' | 'hero';
  /** Incrementing trigger from parent button clicks to play the transforming smiling-eyes animation */
  smileTrigger?: number;
  /** Activates expressive living thinking choreography (pondering gaze, subtle squint, blink, gentle tilt & luminous aura) */
  thinking?: boolean;
  /** Keeps the smiling crescent eyes & rosy blush active with smooth morph-in and playful morph pulses on triggers */
  persistentSmile?: boolean;
  /** Enables a playful elastic jelly wobble & halo bloom when hovering or tapping the logo */
  jellyOnHover?: boolean;
  /** Optional hover animation preset: 'jelly' (squash-stretch) or 'bloom' (levitate, tilt, pearl glint & happy wink) */
  hoverEffect?: 'jelly' | 'bloom';
  /** Opens both eyes smoothly into upright eyes on hover and keeps them open while cursor remains over the logo */
  openEyesOnHover?: boolean;
  /** Optional className on outer wrapper */
  className?: string;
}

type Vec2 = [number, number];
// Cubic Bezier segment: [cp1x, cp1y, cp2x, cp2y, x, y]
type CubicSeg = [number, number, number, number, number, number];

interface EyeMorphShape {
  start: Vec2;
  segments: CubicSeg[];
}

const SMILE_EASE = [0.22, 1, 0.36, 1] as const;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

/* -------------------------------------------------------------------------- */
/*  Silky Cubic-Bezier Easing for 120fps Eye-to-Smile Transformation          */
/* -------------------------------------------------------------------------- */
function createCubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDerivX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  return (x: number): number => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-6) break;
      const d = sampleDerivX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    return sampleY(t);
  };
}

// Expressive joyful spring into smiling eyes (subtle 4% elastic lift), velvety return to upright eyes
const easeSmileTransformIn = createCubicBezier(0.22, 1.09, 0.34, 1);
const easeSmileTransformOut = createCubicBezier(0.42, 0, 0.2, 1);

/* -------------------------------------------------------------------------- */
/*  Exact 6-Segment Matched-Topology Morph: Vertical Eye <-> Smile / Think    */
/* -------------------------------------------------------------------------- */
function lineSeg(p0: Vec2, p1: Vec2): CubicSeg {
  return [
    lerp(p0[0], p1[0], 1 / 3),
    lerp(p0[1], p1[1], 1 / 3),
    lerp(p0[0], p1[0], 2 / 3),
    lerp(p0[1], p1[1], 2 / 3),
    p1[0],
    p1[1],
  ];
}

function arcSeg(cx: number, cy: number, r: number, a0: number, a1: number): CubicSeg {
  const da = a1 - a0;
  const h = (4 / 3) * Math.tan(da / 4) * r;
  const cos0 = Math.cos(a0);
  const sin0 = Math.sin(a0);
  const cos1 = Math.cos(a1);
  const sin1 = Math.sin(a1);
  const x0 = cx + r * cos0;
  const y0 = cy + r * sin0;
  const x3 = cx + r * cos1;
  const y3 = cy + r * sin1;
  return [x0 - h * sin0, y0 + h * cos0, x3 + h * sin1, y3 - h * cos1, x3, y3];
}

function ellipseArcSeg(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number
): CubicSeg {
  const da = a1 - a0;
  const k = (4 / 3) * Math.tan(da / 4);
  const cos0 = Math.cos(a0);
  const sin0 = Math.sin(a0);
  const cos1 = Math.cos(a1);
  const sin1 = Math.sin(a1);
  const x0 = cx + rx * cos0;
  const y0 = cy + ry * sin0;
  const x3 = cx + rx * cos1;
  const y3 = cy + ry * sin1;
  return [
    x0 - k * rx * sin0,
    y0 + k * ry * cos0,
    x3 + k * rx * sin1,
    y3 - k * ry * cos1,
    x3,
    y3,
  ];
}

const PI = Math.PI;

/** Normal upright vertical capsule eye centered at cx (6 clockwise cubic segments) */
function createNormalEyeShape(cx: number): EyeMorphShape {
  return {
    start: [cx - 11.25, 26.0],
    segments: [
      arcSeg(cx, 26.0, 11.25, PI, 1.5 * PI), // 0. top-left dome
      arcSeg(cx, 26.0, 11.25, 1.5 * PI, 2 * PI), // 1. top-right dome
      lineSeg([cx + 11.25, 26.0], [cx + 11.25, 40.0]), // 2. right vertical side
      arcSeg(cx, 40.0, 11.25, 0, 0.5 * PI), // 3. bottom-right dome
      arcSeg(cx, 40.0, 11.25, 0.5 * PI, PI), // 4. bottom-left dome
      lineSeg([cx - 11.25, 40.0], [cx - 11.25, 26.0]), // 5. left vertical side
    ],
  };
}

/** Focused pondering eye (slightly narrowed/squinted capsule, exact 6 clockwise cubic segments) */
function createThinkingSquintShape(cx: number): EyeMorphShape {
  const rx = 10.6;
  const ry = 8.4;
  const topCy = 30.8;
  const botCy = 35.2;
  return {
    start: [cx - rx, topCy],
    segments: [
      ellipseArcSeg(cx, topCy, rx, ry, PI, 1.5 * PI),
      ellipseArcSeg(cx, topCy, rx, ry, 1.5 * PI, 2 * PI),
      lineSeg([cx + rx, topCy], [cx + rx, botCy]),
      ellipseArcSeg(cx, botCy, rx, ry, 0, 0.5 * PI),
      ellipseArcSeg(cx, botCy, rx, ry, 0.5 * PI, PI),
      lineSeg([cx - rx, botCy], [cx - rx, topCy]),
    ],
  };
}

/** Closed blink eye (crisp horizontal capsule, exact 6 clockwise cubic segments) */
function createBlinkEyeShape(cx: number): EyeMorphShape {
  const rx = 11.6;
  const ry = 2.0;
  const cy = 33.0;
  return {
    start: [cx - rx, cy],
    segments: [
      ellipseArcSeg(cx, cy, rx, ry, PI, 1.5 * PI),
      ellipseArcSeg(cx, cy, rx, ry, 1.5 * PI, 2 * PI),
      lineSeg([cx + rx, cy], [cx + rx, cy]),
      ellipseArcSeg(cx, cy, rx, ry, 0, 0.5 * PI),
      ellipseArcSeg(cx, cy, rx, ry, 0.5 * PI, PI),
      lineSeg([cx - rx, cy], [cx - rx, cy]),
    ],
  };
}

/**
 * Plump, joyful curved smiling crescent eye (◠) centered at cx (exact 6 clockwise cubic segments).
 * Every segment aligns 1-to-1 with createNormalEyeShape so the upright eye smoothly bends,
 * lifts its lower lid upward, and tucks into rounded smiling tips without any crossfade or jump.
 */
function createSmilingEyeShape(cx: number): EyeMorphShape {
  const r = 4.4; // Half-thickness of the smiling arch (8.8 total stroke weight — crisp at 38px)
  const x0 = -10.5;
  const y0 = 37.8;
  const yc = 13.8; // Centerline crown at y = 25.8
  const dx = 2 * (0 - x0);
  const dy = 2 * (yc - y0);
  const len = Math.hypot(dx, dy);
  const tx = dx / len;
  const ty = dy / len;
  // Outward (upper-left) normal along left leg
  const nx = ty;
  const ny = -tx;

  const oLx = cx + x0 + nx * r;
  const oLy = y0 + ny * r;
  const iLx = cx + x0 - nx * r;
  const iLy = y0 - ny * r;
  const oRx = cx - (x0 + nx * r);
  const oRy = oLy;
  const iRx = cx - (x0 - nx * r);
  const iRy = iLy;

  const oTopY = 25.8 - r; // 21.4
  const iTopY = 25.8 + r; // 30.2

  const kCap = (4 / 3) * r;
  const hOut1 = 7.4;
  const hOut2 = 7.2;
  const hIn1 = 4.5;
  const hIn2 = 4.3;

  return {
    start: [oLx, oLy],
    segments: [
      // 0. Outer left arch ascending to top crown
      [oLx + tx * hOut1, oLy + ty * hOut1, cx - hOut2, oTopY, cx, oTopY],
      // 1. Outer right arch descending to right tip
      [cx + hOut2, oTopY, oRx - tx * hOut1, oRy + ty * hOut1, oRx, oRy],
      // 2. Plump semicircular right smile tip
      [oRx + tx * kCap, oRy - ty * kCap, iRx + tx * kCap, iRy - ty * kCap, iRx, iRy],
      // 3. Concave inner right smile curve lifting up to inner crown
      [iRx - tx * hIn1, iRy + ty * hIn1, cx + hIn2, iTopY, cx, iTopY],
      // 4. Concave inner left smile curve sweeping down to left tip
      [cx - hIn2, iTopY, iLx + tx * hIn1, iLy + ty * hIn1, iLx, iLy],
      // 5. Plump semicircular left smile tip back to start
      [iLx - tx * kCap, iLy - ty * kCap, oLx - tx * kCap, oLy - ty * kCap, oLx, oLy],
    ],
  };
}

function interpolateEyePath(
  from: EyeMorphShape,
  to: EyeMorphShape,
  t: number,
  dx = 0,
  dy = 0
): string {
  const sx = lerp(from.start[0], to.start[0], t) + dx;
  const sy = lerp(from.start[1], to.start[1], t) + dy;
  let d = `M${sx.toFixed(2)} ${sy.toFixed(2)}`;
  for (let i = 0; i < from.segments.length; i++) {
    const a = from.segments[i];
    const b = to.segments[i];
    d += `C${(lerp(a[0], b[0], t) + dx).toFixed(2)} ${(lerp(a[1], b[1], t) + dy).toFixed(2)},${(lerp(a[2], b[2], t) + dx).toFixed(2)} ${(lerp(a[3], b[3], t) + dy).toFixed(2)},${(lerp(a[4], b[4], t) + dx).toFixed(2)} ${(lerp(a[5], b[5], t) + dy).toFixed(2)}`;
  }
  return `${d}Z`;
}

/** Blend Normal -> Squint -> Blink smoothly with optional (dx, dy) gaze shift */
function buildThinkingEyePath(
  normal: EyeMorphShape,
  squint: EyeMorphShape,
  blink: EyeMorphShape,
  squintT: number,
  blinkT: number,
  dx: number,
  dy: number
): string {
  const s = clamp01(squintT);
  const b = clamp01(blinkT);
  const sx = lerp(lerp(normal.start[0], squint.start[0], s), blink.start[0], b) + dx;
  const sy = lerp(lerp(normal.start[1], squint.start[1], s), blink.start[1], b) + dy;
  let d = `M${sx.toFixed(2)} ${sy.toFixed(2)}`;
  for (let i = 0; i < normal.segments.length; i++) {
    const nSeg = normal.segments[i];
    const qSeg = squint.segments[i];
    const bSeg = blink.segments[i];
    const c1x = lerp(lerp(nSeg[0], qSeg[0], s), bSeg[0], b) + dx;
    const c1y = lerp(lerp(nSeg[1], qSeg[1], s), bSeg[1], b) + dy;
    const c2x = lerp(lerp(nSeg[2], qSeg[2], s), bSeg[2], b) + dx;
    const c2y = lerp(lerp(nSeg[3], qSeg[3], s), bSeg[3], b) + dy;
    const ex = lerp(lerp(nSeg[4], qSeg[4], s), bSeg[4], b) + dx;
    const ey = lerp(lerp(nSeg[5], qSeg[5], s), bSeg[5], b) + dy;
    d += `C${c1x.toFixed(2)} ${c1y.toFixed(2)},${c2x.toFixed(2)} ${c2y.toFixed(2)},${ex.toFixed(2)} ${ey.toFixed(2)}`;
  }
  return `${d}Z`;
}

const LEFT_EYE_NORMAL = createNormalEyeShape(31.5);
const LEFT_EYE_SQUINT = createThinkingSquintShape(31.5);
const LEFT_EYE_BLINK = createBlinkEyeShape(31.5);
const LEFT_EYE_SMILE = createSmilingEyeShape(31.5);

const RIGHT_EYE_NORMAL = createNormalEyeShape(68.5);
const RIGHT_EYE_SQUINT = createThinkingSquintShape(68.5);
const RIGHT_EYE_BLINK = createBlinkEyeShape(68.5);
const RIGHT_EYE_SMILE = createSmilingEyeShape(68.5);

const LEFT_EYE_REST_PATH = interpolateEyePath(LEFT_EYE_NORMAL, LEFT_EYE_SMILE, 0);
const RIGHT_EYE_REST_PATH = interpolateEyePath(RIGHT_EYE_NORMAL, RIGHT_EYE_SMILE, 0);

// Smile animation phase timings (ms)
const T_MORPH_IN_DUR = 320;
const T_EYE_STAGGER = 28;
const T_HOLD_END = 1040;
const T_MORPH_OUT_DUR = 360;
const T_TOTAL_DUR = T_HOLD_END + T_MORPH_OUT_DUR + T_EYE_STAGGER;

// Thinking loop choreography cycle (ms)
const THINK_CYCLE_MS = 3600;

interface ThinkingPose {
  dx: number;
  dy: number;
  leftSquint: number;
  rightSquint: number;
  blink: number;
}

/**
 * Samples an expressive, natural pondering eye sequence across a 3.6s loop:
 *  - Phase 1 (0.00 -> 0.34): Glances up-right with subtle right-eye squint ("hmm...")
 *  - Phase 2 (0.34 -> 0.68): Sweeps gaze up-left with subtle left-eye squint ("or maybe...")
 *  - Phase 3 (0.68 -> 1.00): Lifts up-center with a crisp natural blink before next beat
 */
function sampleThinkingPose(elapsedMs: number): ThinkingPose {
  const phase = (elapsedMs % THINK_CYCLE_MS) / THINK_CYCLE_MS;

  let dx = 0;
  let dy = -3.8;
  let leftSquint = 0;
  let rightSquint = 0;

  if (phase < 0.14) {
    // Ease from center/neutral -> up-right pondering pose
    const u = smoothstep(phase / 0.14);
    dx = lerp(0, 4.8, u);
    dy = lerp(-3.6, -4.4, u);
    rightSquint = lerp(0.08, 0.56, u);
    leftSquint = lerp(0.08, 0.1, u);
  } else if (phase < 0.32) {
    // Hold up-right with gentle micro-breathing drift
    const u = (phase - 0.14) / 0.18;
    dx = 4.8 + Math.sin(u * PI) * 0.45;
    dy = -4.4 - Math.sin(u * PI) * 0.35;
    rightSquint = 0.56 + Math.sin(u * PI) * 0.08;
    leftSquint = 0.1;
  } else if (phase < 0.48) {
    // Smooth arc across the top toward up-left
    const u = smoothstep((phase - 0.32) / 0.16);
    dx = lerp(4.8, -4.8, u);
    dy = -4.4 - Math.sin(u * PI) * 0.9;
    rightSquint = lerp(0.56, 0.1, u);
    leftSquint = lerp(0.1, 0.56, u);
  } else if (phase < 0.66) {
    // Hold up-left pondering pose
    const u = (phase - 0.48) / 0.18;
    dx = -4.8 - Math.sin(u * PI) * 0.45;
    dy = -4.1 - Math.sin(u * PI) * 0.35;
    leftSquint = 0.56 + Math.sin(u * PI) * 0.08;
    rightSquint = 0.1;
  } else if (phase < 0.8) {
    // Glide up-center with curious lifted eyes
    const u = smoothstep((phase - 0.66) / 0.14);
    dx = lerp(-4.8, 0, u);
    dy = lerp(-4.1, -4.6, u);
    leftSquint = lerp(0.56, 0.12, u);
    rightSquint = lerp(0.1, 0.12, u);
  } else {
    // Hold up-center, gently settling ready for next cycle
    const u = smoothstep((phase - 0.8) / 0.2);
    dx = 0;
    dy = lerp(-4.6, -3.6, u);
    leftSquint = lerp(0.12, 0.08, u);
    rightSquint = lerp(0.12, 0.08, u);
  }

  // Crisp natural blink around phase 0.82 -> 0.89 (252ms total close + open)
  let blink = 0;
  if (phase >= 0.82 && phase <= 0.89) {
    const bp = (phase - 0.82) / 0.07;
    blink = bp < 0.45 ? smoothstep(bp / 0.45) : 1 - smoothstep((bp - 0.45) / 0.55);
  }

  return { dx, dy, leftSquint, rightSquint, blink };
}

/**
 * Official PromptForge brand mark:
 * luminous pink capsule (#ffb8e0) with refined dark-pink rim glow
 * and twin vertical jet-black capsule eyes (#000000) that smoothly morph
 * via liquid cubic-Bezier transformation into happy curved smiling eyes (◠ ◠)
 * on click, and perform a charming deep-thinking gaze & aura animation when thinking.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  width = 38,
  interactive = false,
  glow = 'normal',
  smileTrigger = 0,
  thinking = false,
  persistentSmile = false,
  jellyOnHover = false,
  hoverEffect = 'jelly',
  openEyesOnHover = false,
  className = '',
}) => {
  const height = Math.round(width * 0.66);
  const prefersReducedMotion = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const sheenId = `pf-pill-sheen-${uid}`;
  const thinkSheenId = `pf-pill-think-sheen-${uid}`;
  const clipId = `pf-brand-pill-clip-${uid}`;

  const [smiling, setSmiling] = useState(persistentSmile);
  const [hovered, setHovered] = useState(false);
  const hoveredRef = useRef(false);
  const leftEyeRef = useRef<SVGPathElement>(null);
  const rightEyeRef = useRef<SVGPathElement>(null);
  const leftBlushRef = useRef<SVGEllipseElement>(null);
  const rightBlushRef = useRef<SVGEllipseElement>(null);
  const rafRef = useRef<number | null>(null);
  const thinkRafRef = useRef<number | null>(null);
  const currentLeftTRef = useRef(0);
  const currentRightTRef = useRef(0);
  const currentBlushTRef = useRef(0);
  const currentThinkPoseRef = useRef<ThinkingPose>({
    dx: 0,
    dy: 0,
    leftSquint: 0,
    rightSquint: 0,
    blink: 0,
  });
  const lastTriggerRef = useRef(smileTrigger);

  const applyFrame = useCallback((leftT: number, rightT: number, blushT: number) => {
    currentLeftTRef.current = leftT;
    currentRightTRef.current = rightT;
    currentBlushTRef.current = blushT;

    if (leftEyeRef.current) {
      leftEyeRef.current.setAttribute(
        'd',
        interpolateEyePath(LEFT_EYE_NORMAL, LEFT_EYE_SMILE, leftT)
      );
    }
    if (rightEyeRef.current) {
      rightEyeRef.current.setAttribute(
        'd',
        interpolateEyePath(RIGHT_EYE_NORMAL, RIGHT_EYE_SMILE, rightT)
      );
    }

    const blushOp = (clamp01(blushT) * 0.36).toFixed(3);
    const blushScale = lerp(0.55, 1, clamp01(blushT)).toFixed(3);
    if (leftBlushRef.current) {
      leftBlushRef.current.setAttribute('opacity', blushOp);
      leftBlushRef.current.setAttribute(
        'transform',
        `translate(16.5 46.5) scale(${blushScale}) translate(-16.5 -46.5)`
      );
    }
    if (rightBlushRef.current) {
      rightBlushRef.current.setAttribute('opacity', blushOp);
      rightBlushRef.current.setAttribute(
        'transform',
        `translate(83.5 46.5) scale(${blushScale}) translate(-83.5 -46.5)`
      );
    }
  }, []);

  const applyThinkingPose = useCallback((pose: ThinkingPose) => {
    currentThinkPoseRef.current = pose;

    if (leftEyeRef.current) {
      leftEyeRef.current.setAttribute(
        'd',
        buildThinkingEyePath(
          LEFT_EYE_NORMAL,
          LEFT_EYE_SQUINT,
          LEFT_EYE_BLINK,
          pose.leftSquint,
          pose.blink,
          pose.dx,
          pose.dy
        )
      );
    }
    if (rightEyeRef.current) {
      rightEyeRef.current.setAttribute(
        'd',
        buildThinkingEyePath(
          RIGHT_EYE_NORMAL,
          RIGHT_EYE_SQUINT,
          RIGHT_EYE_BLINK,
          pose.rightSquint,
          pose.blink,
          pose.dx,
          pose.dy
        )
      );
    }
  }, []);

  const playSmileMorph = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (thinkRafRef.current !== null) {
      window.cancelAnimationFrame(thinkRafRef.current);
      thinkRafRef.current = null;
    }

    const startLeft = currentLeftTRef.current;
    const startRight = currentRightTRef.current;
    const startTime = performance.now();
    setSmiling(true);

    if (persistentSmile) {
      if (hoveredRef.current && openEyesOnHover) {
        // Quick playful blink while cursor stays over logo, keeping both eyes open at rest
        const blinkDur = 260;
        const tickOpenBlink = (now: number) => {
          const elapsed = now - startTime;
          if (elapsed >= blinkDur) {
            applyFrame(0, 0, 0);
            rafRef.current = null;
            return;
          }
          const phase = elapsed / blinkDur;
          const t = Math.sin(phase * Math.PI) * 0.82;
          applyFrame(t, t, 0);
          rafRef.current = window.requestAnimationFrame(tickOpenBlink);
        };
        rafRef.current = window.requestAnimationFrame(tickOpenBlink);
        return;
      }

      // Gentle joyful smile-squint pulse while keeping the smiling eyes intact
      const dipDur = 150;
      const bounceDur = 300;
      const totalPersistent = dipDur + bounceDur + T_EYE_STAGGER;

      const samplePersistentT = (elapsed: number, startVal: number, delayMs: number): number => {
        const local = Math.max(0, elapsed - delayMs);
        if (local < dipDur) {
          const p = smoothstep(local / dipDur);
          return lerp(startVal, 0.74, p);
        }
        if (local < dipDur + bounceDur) {
          const p = easeSmileTransformIn((local - dipDur) / bounceDur);
          return lerp(0.74, 1, p);
        }
        return 1;
      };

      const tickPersistent = (now: number) => {
        const elapsed = now - startTime;
        const leftT = samplePersistentT(elapsed, startLeft, 0);
        const rightT = samplePersistentT(elapsed, startRight, T_EYE_STAGGER);
        const blushT = Math.max(0.65, Math.min(1, (leftT + rightT) * 0.52));
        applyFrame(leftT, rightT, blushT);

        if (elapsed >= totalPersistent) {
          applyFrame(1, 1, 1);
          rafRef.current = null;
          return;
        }
        rafRef.current = window.requestAnimationFrame(tickPersistent);
      };

      rafRef.current = window.requestAnimationFrame(tickPersistent);
      return;
    }

    const sampleEyeT = (elapsed: number, startVal: number, delayMs: number): number => {
      const local = Math.max(0, elapsed - delayMs);
      if (local < T_MORPH_IN_DUR) {
        const p = easeSmileTransformIn(local / T_MORPH_IN_DUR);
        return lerp(startVal, 1, p);
      }
      if (local < T_HOLD_END) {
        // Subtle living happy breath while holding the smiling crescent
        const holdP = (local - T_MORPH_IN_DUR) / (T_HOLD_END - T_MORPH_IN_DUR);
        return 1 + Math.sin(holdP * Math.PI) * 0.035;
      }
      if (local < T_HOLD_END + T_MORPH_OUT_DUR) {
        const outP = easeSmileTransformOut((local - T_HOLD_END) / T_MORPH_OUT_DUR);
        return lerp(1, 0, outP);
      }
      return 0;
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const leftT = sampleEyeT(elapsed, startLeft, 0);
      const rightT = sampleEyeT(elapsed, startRight, T_EYE_STAGGER);
      const blushT = Math.max(0, Math.min(1, (leftT + rightT) * 0.52));

      applyFrame(leftT, rightT, blushT);

      if (elapsed >= T_TOTAL_DUR) {
        applyFrame(0, 0, 0);
        setSmiling(false);
        rafRef.current = null;
        return;
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, [applyFrame, openEyesOnHover, persistentSmile]);

  const morphEyesTo = useCallback(
    (targetT: number, targetBlush: number, durationMs: number) => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (thinkRafRef.current !== null) {
        window.cancelAnimationFrame(thinkRafRef.current);
        thinkRafRef.current = null;
      }

      if (prefersReducedMotion || durationMs <= 0) {
        applyFrame(targetT, targetT, targetBlush);
        return;
      }

      const startLeft = currentLeftTRef.current;
      const startRight = currentRightTRef.current;
      const startBlush = currentBlushTRef.current;
      const startTime = performance.now();
      const easeFn = targetT === 0 ? easeSmileTransformOut : easeSmileTransformIn;

      const tickMorph = (now: number) => {
        const elapsed = now - startTime;
        const p = easeFn(clamp01(elapsed / durationMs));
        const nextLeft = lerp(startLeft, targetT, p);
        const nextRight = lerp(startRight, targetT, p);
        const nextBlush = lerp(startBlush, targetBlush, p);
        applyFrame(nextLeft, nextRight, nextBlush);

        if (elapsed >= durationMs) {
          applyFrame(targetT, targetT, targetBlush);
          rafRef.current = null;
          return;
        }
        rafRef.current = window.requestAnimationFrame(tickMorph);
      };

      rafRef.current = window.requestAnimationFrame(tickMorph);
    },
    [applyFrame, prefersReducedMotion]
  );

  const playHoverWink = useCallback(() => {
    if (!persistentSmile || prefersReducedMotion) {
      playSmileMorph();
      return;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (thinkRafRef.current !== null) {
      window.cancelAnimationFrame(thinkRafRef.current);
      thinkRafRef.current = null;
    }

    const startTime = performance.now();
    const winkDip = 175;
    const winkHold = 95;
    const winkReturn = 290;
    const totalWink = winkDip + winkHold + winkReturn;
    setSmiling(true);

    const tickWink = (now: number) => {
      const elapsed = now - startTime;
      let leftT = 1;
      const rightT = elapsed < totalWink ? 1 + Math.sin(clamp01(elapsed / totalWink) * Math.PI) * 0.06 : 1;

      if (elapsed < winkDip) {
        leftT = lerp(1, 0.16, smoothstep(elapsed / winkDip));
      } else if (elapsed < winkDip + winkHold) {
        leftT = 0.16;
      } else if (elapsed < totalWink) {
        const p = easeSmileTransformIn((elapsed - winkDip - winkHold) / winkReturn);
        leftT = lerp(0.16, 1, p);
      } else {
        applyFrame(1, 1, 1);
        rafRef.current = null;
        return;
      }

      const blushT = clamp01(0.78 + Math.sin(clamp01(elapsed / totalWink) * Math.PI) * 0.22);
      applyFrame(leftT, rightT, blushT);
      rafRef.current = window.requestAnimationFrame(tickWink);
    };

    rafRef.current = window.requestAnimationFrame(tickWink);
  }, [applyFrame, persistentSmile, playSmileMorph, prefersReducedMotion]);

  // Smooth morph-in when persistentSmile mounts or toggles
  useEffect(() => {
    if (!persistentSmile) return;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    setSmiling(true);
    if (prefersReducedMotion) {
      applyFrame(1, 1, 1);
      return;
    }

    const startLeft = currentLeftTRef.current;
    const startRight = currentRightTRef.current;
    const startTime = performance.now();
    const introDur = 420;

    const tickIntro = (now: number) => {
      const elapsed = now - startTime;
      const lP = easeSmileTransformIn(clamp01(elapsed / introDur));
      const rP = easeSmileTransformIn(clamp01(Math.max(0, elapsed - T_EYE_STAGGER) / introDur));
      const leftT = lerp(startLeft, 1, lP);
      const rightT = lerp(startRight, 1, rP);
      const blushT = clamp01((leftT + rightT) * 0.5);
      applyFrame(leftT, rightT, blushT);

      if (elapsed >= introDur + T_EYE_STAGGER) {
        applyFrame(1, 1, 1);
        rafRef.current = null;
        return;
      }
      rafRef.current = window.requestAnimationFrame(tickIntro);
    };

    rafRef.current = window.requestAnimationFrame(tickIntro);
  }, [persistentSmile, prefersReducedMotion, applyFrame]);

  useEffect(() => {
    if (smileTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = smileTrigger;
      if (smileTrigger > 0) {
        playSmileMorph();
      }
    }
  }, [smileTrigger, playSmileMorph]);

  // Living thinking eye choreography: smoothly blends into pondering gaze & smoothly settles back to rest
  useEffect(() => {
    if (smiling) return;

    if (thinkRafRef.current !== null) {
      window.cancelAnimationFrame(thinkRafRef.current);
      thinkRafRef.current = null;
    }

    if (prefersReducedMotion) {
      applyThinkingPose({ dx: 0, dy: 0, leftSquint: 0, rightSquint: 0, blink: 0 });
      return;
    }

    if (thinking) {
      const startTime = performance.now();
      const startPose = { ...currentThinkPoseRef.current };
      const blendInMs = 260;

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const target = sampleThinkingPose(elapsed);
        const w = smoothstep(elapsed / blendInMs);

        applyThinkingPose({
          dx: lerp(startPose.dx, target.dx, w),
          dy: lerp(startPose.dy, target.dy, w),
          leftSquint: lerp(startPose.leftSquint, target.leftSquint, w),
          rightSquint: lerp(startPose.rightSquint, target.rightSquint, w),
          blink: lerp(startPose.blink, target.blink, w),
        });

        thinkRafRef.current = window.requestAnimationFrame(tick);
      };

      thinkRafRef.current = window.requestAnimationFrame(tick);
      return () => {
        if (thinkRafRef.current !== null) {
          window.cancelAnimationFrame(thinkRafRef.current);
          thinkRafRef.current = null;
        }
      };
    }

    // Smoothly return eyes from last thinking pose back to resting upright position
    const fromPose = { ...currentThinkPoseRef.current };
    const isAlreadyRest =
      Math.abs(fromPose.dx) < 0.02 &&
      Math.abs(fromPose.dy) < 0.02 &&
      fromPose.leftSquint < 0.01 &&
      fromPose.rightSquint < 0.01 &&
      fromPose.blink < 0.01;

    if (isAlreadyRest) return;

    const startTime = performance.now();
    const settleMs = 300;

    const settle = (now: number) => {
      const u = smoothstep((now - startTime) / settleMs);
      applyThinkingPose({
        dx: lerp(fromPose.dx, 0, u),
        dy: lerp(fromPose.dy, 0, u),
        leftSquint: lerp(fromPose.leftSquint, 0, u),
        rightSquint: lerp(fromPose.rightSquint, 0, u),
        blink: lerp(fromPose.blink, 0, u),
      });

      if (u >= 1) {
        thinkRafRef.current = null;
        return;
      }
      thinkRafRef.current = window.requestAnimationFrame(settle);
    };

    thinkRafRef.current = window.requestAnimationFrame(settle);
    return () => {
      if (thinkRafRef.current !== null) {
        window.cancelAnimationFrame(thinkRafRef.current);
        thinkRafRef.current = null;
      }
    };
  }, [thinking, smiling, prefersReducedMotion, applyThinkingPose]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      if (thinkRafRef.current !== null) {
        window.cancelAnimationFrame(thinkRafRef.current);
      }
    };
  }, []);

  const shadowStyle =
    glow === 'hero'
      ? '0 0 28px 4px rgba(190, 24, 93, 0.56), 0 0 68px 10px rgba(219, 39, 119, 0.38), 0 0 112px 16px rgba(157, 23, 77, 0.22)'
      : glow === 'subtle'
        ? thinking
          ? '0 0 9px 1px rgba(219, 39, 119, 0.34), 0 0 14px 1px rgba(96, 165, 250, 0.22)'
          : '0 0 5px 0px rgba(190, 24, 93, 0.20), 0 1px 4px rgba(157, 23, 77, 0.14)'
        : thinking
          ? '0 0 12px 1px rgba(219, 39, 119, 0.42), 0 0 20px 2px rgba(96, 165, 250, 0.26)'
          : '0 0 7px 0px rgba(190, 24, 93, 0.28), 0 0 13px 0px rgba(219, 39, 119, 0.13)';

  const isActivelyThinking = thinking && !smiling;

  const hasInteractiveHover = jellyOnHover || hoverEffect === 'bloom' || openEyesOnHover;

  return (
    <motion.span
      aria-hidden="true"
      data-thinking={thinking ? 'true' : 'false'}
      onClick={interactive ? playSmileMorph : undefined}
      onMouseEnter={
        hasInteractiveHover
          ? () => {
              hoveredRef.current = true;
              setHovered(true);
              if (openEyesOnHover) {
                morphEyesTo(0, 0, 230);
                return;
              }
              if (interactive && !prefersReducedMotion) {
                if (hoverEffect === 'bloom') {
                  playHoverWink();
                } else {
                  playSmileMorph();
                }
              }
            }
          : undefined
      }
      onMouseLeave={
        hasInteractiveHover
          ? () => {
              hoveredRef.current = false;
              setHovered(false);
              if (openEyesOnHover && persistentSmile) {
                morphEyesTo(1, 1, 320);
              }
            }
          : undefined
      }
      whileHover={
        hasInteractiveHover && !prefersReducedMotion
          ? hoverEffect === 'bloom'
            ? {
                y: -6,
                scale: [1, 1.08, 1.045],
                rotate: [0, -4.5, 3, -1, 0],
                transition: { duration: 0.62, ease: SMILE_EASE },
              }
            : {
                scaleX: [1, 1.14, 0.93, 1.06, 0.985, 1.03],
                scaleY: [1, 0.87, 1.1, 0.96, 1.025, 1.01],
                rotate: [0, -3.5, 2.5, -1, 0],
                y: -3,
                transition: { duration: 0.56, ease: SMILE_EASE },
              }
          : undefined
      }
      whileTap={
        hasInteractiveHover && !prefersReducedMotion
          ? {
              scaleX: 1.1,
              scaleY: 0.88,
              y: 1,
              transition: { type: 'spring', stiffness: 520, damping: 18 },
            }
          : undefined
      }
      animate={
        smiling && !hovered
          ? {
              scale: [1, 1.11, 0.96, 1.03, 1],
              y: [0, -2.5, 0.5, -1, 0],
              rotate: 0,
            }
          : isActivelyThinking && !prefersReducedMotion
            ? {
                scale: [1, 1.045, 0.99, 1.035, 1],
                y: [0, -1.6, 0.2, -1.3, 0],
                rotate: [0, 3.6, -3.4, 0.6, 0],
              }
            : { scale: 1, y: 0, rotate: 0 }
      }
      transition={
        smiling
          ? { duration: 0.58, ease: SMILE_EASE }
          : isActivelyThinking && !prefersReducedMotion
            ? {
                duration: THINK_CYCLE_MS / 1000,
                ease: 'easeInOut',
                repeat: Infinity,
              }
            : { duration: 0.34, ease: SMILE_EASE }
      }
      style={{
        width: `${width}px`,
        height: `${height}px`,
        boxShadow:
          hovered && hasInteractiveHover
            ? hoverEffect === 'bloom'
              ? '0 8px 34px 6px rgba(255, 184, 224, 0.65), 0 0 72px 14px rgba(124, 92, 255, 0.52), 0 0 116px 22px rgba(236, 72, 153, 0.34)'
              : '0 0 36px 8px rgba(236, 72, 153, 0.68), 0 0 84px 16px rgba(124, 92, 255, 0.45), 0 0 128px 24px rgba(157, 23, 77, 0.28)'
            : shadowStyle,
      }}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full bg-[#ffb8e0] transition-[box-shadow] duration-300 ease-out ${
        interactive ? 'cursor-pointer' : ''
      } ${interactive && !isActivelyThinking && !hasInteractiveHover ? 'group-hover:scale-[1.06]' : ''} ${className}`}
    >
      {/* Breathing luminous pink-sky thinking aura ring hugging the pill */}
      {thinking && (
        <motion.span
          aria-hidden="true"
          initial={{ opacity: 0, scale: 0.92 }}
          animate={
            prefersReducedMotion
              ? { opacity: 0.65, scale: 1.06 }
              : {
                  opacity: [0.35, 0.85, 0.35],
                  scale: [1.02, 1.2, 1.02],
                }
          }
          transition={
            prefersReducedMotion
              ? { duration: 0.2 }
              : { duration: 2.1, ease: 'easeInOut', repeat: Infinity }
          }
          style={{
            background:
              'radial-gradient(circle at 30% 30%, rgba(244, 114, 182, 0.52), rgba(124, 92, 255, 0.32) 55%, rgba(56, 189, 248, 0.28) 100%)',
          }}
          className="pointer-events-none absolute -inset-[3px] -z-10 rounded-full blur-[3px]"
        />
      )}

      <svg
        viewBox="0 0 100 66"
        fill="none"
        className="h-full w-full overflow-visible"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={sheenId} x1="50" y1="0" x2="50" y2="30" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ffffff" stopOpacity="0.65" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={thinkSheenId} x1="0" y1="0" x2="1" y2="0.35">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="45%" stopColor="#ffffff" stopOpacity="0.58" />
            <stop offset="55%" stopColor="#e0f2fe" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={clipId}>
            <rect x="0" y="0" width="100" height="66" rx="33" ry="33" />
          </clipPath>
        </defs>

        {/* Outer richer pastel-pink pill body */}
        <rect x="0" y="0" width="100" height="66" rx="33" ry="33" fill="#ffb8e0" />

        {/* Soft inner top sheen clipped cleanly inside the rounded capsule */}
        <rect
          x="0"
          y="0"
          width="100"
          height="30"
          fill={`url(#${sheenId})`}
          clipPath={`url(#${clipId})`}
          opacity="0.4"
        />

        {/* Subtle diagonal light-sweep gliding across the pill surface while thinking or bloom-hovering */}
        {((thinking && !prefersReducedMotion) || (hovered && hoverEffect === 'bloom' && !prefersReducedMotion)) && (
          <g clipPath={`url(#${clipId})`}>
            <motion.rect
              key={hovered && hoverEffect === 'bloom' ? 'hover-gleam' : 'think-gleam'}
              x="0"
              y="-10"
              width="58"
              height="86"
              fill={`url(#${thinkSheenId})`}
              initial={{ x: -65, opacity: 0.8 }}
              animate={
                hovered && hoverEffect === 'bloom'
                  ? { x: 125, opacity: [0.35, 0.95, 0.2] }
                  : { x: 120, opacity: [0.25, 0.85, 0.25] }
              }
              transition={
                hovered && hoverEffect === 'bloom'
                  ? { duration: 0.65, ease: SMILE_EASE }
                  : {
                      duration: 2.2,
                      ease: 'easeInOut',
                      repeat: Infinity,
                      repeatDelay: 0.45,
                    }
              }
            />
          </g>
        )}

        {/* Soft rosy blush cheeks blooming smoothly in sync with the smiling eyes morph */}
        <ellipse
          ref={leftBlushRef}
          cx="16.5"
          cy="46.5"
          rx="6.2"
          ry="3.1"
          fill="#db2777"
          opacity="0"
        />
        <ellipse
          ref={rightBlushRef}
          cx="83.5"
          cy="46.5"
          rx="6.2"
          ry="3.1"
          fill="#db2777"
          opacity="0"
        />

        {/* Twin jet-black eyes: smoothly morphing into smiling crescents on click or pondering gaze while thinking */}
        <path
          ref={leftEyeRef}
          d={LEFT_EYE_REST_PATH}
          fill="#000000"
          style={{ transformOrigin: '31.5px 33px' }}
          className={
            interactive && !smiling && !thinking
              ? 'transition-transform duration-200 ease-out group-hover:scale-y-[0.84]'
              : ''
          }
        />
        <path
          ref={rightEyeRef}
          d={RIGHT_EYE_REST_PATH}
          fill="#000000"
          style={{ transformOrigin: '68.5px 33px' }}
          className={
            interactive && !smiling && !thinking
              ? 'transition-transform duration-200 ease-out group-hover:scale-y-[0.84]'
              : ''
          }
        />
      </svg>
    </motion.span>
  );
};
