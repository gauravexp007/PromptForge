import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LandingAmbientDecor, type LandingDecorPhase } from './LandingAmbientDecor';

interface BrandIntroOverlayProps {
  reducedMotion?: boolean;
  onComplete: () => void;
}

interface FlightTarget {
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
}

type Vec2 = [number, number];
// Cubic Bezier segment: [cp1x, cp1y, cp2x, cp2y, x, y]
type CubicSeg = [number, number, number, number, number, number];

interface MorphShape {
  start: Vec2;
  segments: CubicSeg[];
}

// Desktop 250x165 and Mobile 200x132 preserve exact 100:66 pill ratio with zero subpixel rounding
const HERO_WIDTH_DESKTOP = 250;
const HERO_WIDTH_MOBILE = 200;

// Richer lush pink matching BrandLogo (#ffb8e0)
const LOGO_PINK = '#ffb8e0';

const ROMPT_CHARS = ['r', 'o', 'm', 'p', 't'] as const;
const ORGE_CHARS = ['o', 'r', 'g', 'e'] as const;

/* -------------------------------------------------------------------------- */
/*  Precision Cubic-Bezier Easing Solver (120fps buttery motion curves)       */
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

    if (t < 0 || t > 1 || Number.isNaN(t)) {
      let lo = 0;
      let hi = 1;
      t = x;
      for (let i = 0; i < 10; i++) {
        const sx = sampleX(t);
        if (Math.abs(sx - x) < 1e-5) break;
        if (sx < x) lo = t;
        else hi = t;
        t = (lo + hi) * 0.5;
      }
    }

    return sampleY(t);
  };
}

const easeExpoShrink = createCubicBezier(0.19, 1, 0.22, 1);
const easeSilkyOut = createCubicBezier(0.22, 1, 0.36, 1);
const easeLiquidInOut = createCubicBezier(0.65, 0, 0.35, 1);
const easeGlowBloom = createCubicBezier(0.42, 0, 0.22, 1);
const easeLogoFlight = createCubicBezier(0.45, 0, 0.16, 1);
const easeSoftPop = createCubicBezier(0.22, 1.16, 0.36, 1);
const easeBlinkClose = createCubicBezier(0.55, 0, 0.85, 0.35);
const easeBlinkOpen = createCubicBezier(0.16, 1, 0.3, 1);

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rangeProgress = (timeMs: number, startMs: number, durationMs: number) =>
  clamp01((timeMs - startMs) / durationMs);

/* -------------------------------------------------------------------------- */
/*  Exact Matched-Topology SVG Morph Geometry (P -> Left Eye, F -> Right Eye) */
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

  return [
    x0 - h * sin0,
    y0 + h * cos0,
    x3 + h * sin1,
    y3 - h * cos1,
    x3,
    y3,
  ];
}

const PI = Math.PI;

// Left Letter "P" — authentic Qilka Bold (1001fonts.com) scaled cleanly (17.27..47.64 x 14.0..52.0)
const SHAPE_P: MorphShape = {
  start: [17.27, 19.2],
  segments: [
    [17.27, 16.33, 19.6, 14.0, 22.47, 14.0], // 1. Qilka plush top-left shoulder
    lineSeg([22.47, 14.0], [34.61, 14.0]), // 2. top horizontal bar
    [41.8, 14.0, 47.64, 19.85, 47.64, 27.03], // 3. Qilka bold circular upper bowl
    [47.64, 34.21, 41.8, 40.06, 34.61, 40.06], // 4. Qilka bold circular lower bowl
    lineSeg([34.61, 40.06], [27.73, 40.06]), // 5. horizontal bowl underside
    lineSeg([27.73, 40.06], [27.73, 46.8]), // 6. chunky inner stem
    [27.73, 49.67, 25.35, 52.0, 22.47, 52.0], // 7. Qilka pill-rounded right foot
    [19.6, 52.0, 17.27, 49.67, 17.27, 46.8], // 8. Qilka pill-rounded left foot
    lineSeg([17.27, 46.8], [17.27, 37.6]), // 9. lower vertical spine
    lineSeg([17.27, 37.6], [17.27, 28.4]), // 10. mid vertical spine
    lineSeg([17.27, 28.4], [17.27, 19.2]), // 11. upper vertical spine
  ],
};

// Authentic Qilka Bold "P" D-shaped inner counter at exact original proportions (pivot 32.46, 27.05)
const QILKA_P_COUNTER_PATH =
  'M37.19 27.03C37.19 28.47,36.05 29.66,34.61 29.66L27.72 29.66L27.72 24.45L34.61 24.45C36.05 24.45,37.19 25.59,37.19 27.03Z';

// Left Vertical Capsule Eye (exact match to BrandLogo: x=20.25, y=14.75, w=22.5, h=36.5, rx=11.25)
const SHAPE_LEFT_EYE: MorphShape = {
  start: [20.25, 26.0],
  segments: [
    arcSeg(31.5, 26.0, 11.25, PI, (4 / 3) * PI),
    arcSeg(31.5, 26.0, 11.25, (4 / 3) * PI, (5 / 3) * PI),
    arcSeg(31.5, 26.0, 11.25, (5 / 3) * PI, 2 * PI),
    lineSeg([42.75, 26.0], [42.75, 32.5]),
    lineSeg([42.75, 32.5], [42.75, 36.2]),
    lineSeg([42.75, 36.2], [42.75, 40.0]),
    arcSeg(31.5, 40.0, 11.25, 0, 0.5 * PI),
    arcSeg(31.5, 40.0, 11.25, 0.5 * PI, PI),
    lineSeg([20.25, 40.0], [20.25, 35.33]),
    lineSeg([20.25, 35.33], [20.25, 30.66]),
    lineSeg([20.25, 30.66], [20.25, 26.0]),
  ],
};

// Right Letter "F" — authentic Qilka Bold (1001fonts.com) scaled cleanly (53.84..82.73 x 14.15..52.0)
const SHAPE_F: MorphShape = {
  start: [53.84, 20.84],
  segments: [
    [53.84, 17.17, 56.87, 14.15, 60.58, 14.15], // 1. Qilka oversized rounded top-left corner
    lineSeg([60.58, 14.15], [77.53, 14.15]), // 2. top arm upper edge
    [80.4, 14.15, 82.73, 16.48, 82.73, 19.35], // 3. top arm round cap upper half
    [82.73, 22.22, 80.4, 24.55, 77.53, 24.55], // 4. top arm round cap lower half
    lineSeg([77.53, 24.55], [64.3, 24.55]), // 5. top arm underside
    lineSeg([64.3, 24.55], [64.3, 27.87]), // 6. authentic Qilka counter gap
    lineSeg([64.3, 27.87], [73.26, 27.87]), // 7. middle arm upper edge
    [76.14, 27.87, 78.52, 30.2, 78.52, 33.07], // 8. middle arm round cap upper half
    [78.52, 35.95, 76.14, 38.28, 73.26, 38.28], // 9. middle arm round cap lower half
    lineSeg([73.26, 38.28], [64.3, 38.28]), // 10. middle arm underside
    lineSeg([64.3, 38.28], [64.3, 46.8]), // 11. lower inner stem
    [64.3, 49.67, 61.92, 52.0, 59.05, 52.0], // 12. Qilka pill-rounded right foot
    [56.17, 52.0, 53.84, 49.67, 53.84, 46.8], // 13. Qilka pill-rounded left foot
    lineSeg([53.84, 46.8], [53.84, 38.15]), // 14. lower vertical spine
    lineSeg([53.84, 38.15], [53.84, 29.49]), // 15. mid vertical spine
    lineSeg([53.84, 29.49], [53.84, 20.84]), // 16. upper vertical spine
  ],
};

// Right Vertical Capsule Eye (exact match to BrandLogo: x=57.25, y=14.75, w=22.5, h=36.5, rx=11.25)
const SHAPE_RIGHT_EYE: MorphShape = {
  start: [57.25, 26.0],
  segments: [
    arcSeg(68.5, 26.0, 11.25, PI, (4 / 3) * PI),
    arcSeg(68.5, 26.0, 11.25, (4 / 3) * PI, (5 / 3) * PI),
    arcSeg(68.5, 26.0, 11.25, (5 / 3) * PI, 2 * PI),
    lineSeg([79.75, 26.0], [79.75, 27.75]),
    lineSeg([79.75, 27.75], [79.75, 29.5]),
    lineSeg([79.75, 29.5], [79.75, 31.25]),
    lineSeg([79.75, 31.25], [79.75, 33.0]),
    lineSeg([79.75, 33.0], [79.75, 34.75]),
    lineSeg([79.75, 34.75], [79.75, 36.5]),
    lineSeg([79.75, 36.5], [79.75, 38.25]),
    lineSeg([79.75, 38.25], [79.75, 40.0]),
    arcSeg(68.5, 40.0, 11.25, 0, 0.5 * PI),
    arcSeg(68.5, 40.0, 11.25, 0.5 * PI, PI),
    lineSeg([57.25, 40.0], [57.25, 35.33]),
    lineSeg([57.25, 35.33], [57.25, 30.66]),
    lineSeg([57.25, 30.66], [57.25, 26.0]),
  ],
};

function interpolateShapePath(from: MorphShape, to: MorphShape, t: number): string {
  const sx = lerp(from.start[0], to.start[0], t);
  const sy = lerp(from.start[1], to.start[1], t);
  let d = `M${sx.toFixed(2)} ${sy.toFixed(2)}`;

  const count = from.segments.length;
  for (let i = 0; i < count; i++) {
    const a = from.segments[i];
    const b = to.segments[i];
    d += `C${lerp(a[0], b[0], t).toFixed(2)} ${lerp(a[1], b[1], t).toFixed(2)},${lerp(a[2], b[2], t).toFixed(2)} ${lerp(a[3], b[3], t).toFixed(2)},${lerp(a[4], b[4], t).toFixed(2)} ${lerp(a[5], b[5], t).toFixed(2)}`;
  }

  return `${d}Z`;
}

const INITIAL_P_PATH = interpolateShapePath(SHAPE_P, SHAPE_LEFT_EYE, 0);
const INITIAL_F_PATH = interpolateShapePath(SHAPE_F, SHAPE_RIGHT_EYE, 0);
const FINAL_LEFT_EYE_PATH = interpolateShapePath(SHAPE_P, SHAPE_LEFT_EYE, 1);
const FINAL_RIGHT_EYE_PATH = interpolateShapePath(SHAPE_F, SHAPE_RIGHT_EYE, 1);

/* -------------------------------------------------------------------------- */
/*  Choreography Timeline (ms) — Single uninterrupted 120fps butter clock     */
/* -------------------------------------------------------------------------- */
const T_SHRINK_START = 140; // Brief full-screen matching pink opening beat
const T_SHRINK_DUR = 920; // Full-screen pink shrinks & continuously transforms into centered pill logo on white bg
// P & F glide smoothly inside the centered logo as the shrink completes (1060ms):
const T_P_IN_START = 960;
const T_F_IN_START = 1045;
const T_LETTER_IN_DUR = 420; // P settles at 1380ms, F settles at 1465ms
// Hold P & F clearly for 1.00 full second (1465ms -> 2465ms), then morph into eyes:
const T_MORPH_P_START = 2465;
const T_MORPH_F_START = 2520; // Subtle 55ms organic stagger
const T_MORPH_DUR = 680; // Liquid geometric Bezier transformation into vertical capsule eyes
// Right as P & F disappear inside the logo, luxury serif "PF" emerges below & unfurls smoothly into "PromptForge":
const T_WORD_PF_START = 2660;
const T_WORD_PF_DUR = 400;
const T_WORD_EXPAND_START = 2960;
const T_WORD_EXPAND_DUR = 660;
const T_WORD_LINE_START = 3440;
const T_WORD_LINE_DUR = 460;
// Charming natural blink on both eyes while "PromptForge" settles in luxury elegance below:
const T_BLINK_START = 3420;
const T_BLINK_DUR = 430;
// Hold full logo + PromptForge lockup briefly, then glide smoothly into top-left corner:
const T_FLY_START = 4420;
const T_FLY_DUR = 960;
const T_DONE = T_FLY_START + T_FLY_DUR;

/**
 * Full-screen buttery brand intro sequence:
 *   1. Starts with full-screen logo-matching pink (#ffb8e0) background.
 *   2. Smoothly shrinks & continuously transforms directly into the centered pill logo shape
 *      on a crisp white background, blooming a rich dark-pink outer glow (single uninterrupted flow).
 *   3. Chunky rounded "P" and "F" glide into the centered logo and hold cleanly for 1 second.
 *   4. True Bezier-interpolated liquid morph transforms "P" & "F" directly into the twin vertical eyes.
 *   5. As P & F disappear inside the logo, luxury serif "P" & "F" emerge below and seamlessly
 *      transform/unfurl outward into "PromptForge" with silky blur-to-sharp letter choreography.
 *   6. Natural squash-and-stretch blink brings the new eyes logo to life.
 *   7. Smooth eased arc flight glides the centered logo into the top-left corner as the backdrop
 *      and wordmark gently dissolve away.
 */
export const BrandIntroOverlay: React.FC<BrandIntroOverlayProps> = ({
  reducedMotion = false,
  onComplete,
}) => {
  const [heroWidth, setHeroWidth] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640
      ? HERO_WIDTH_MOBILE
      : HERO_WIDTH_DESKTOP
  );
  const [showSkip, setShowSkip] = useState(false);
  const [isPointerPassthrough, setIsPointerPassthrough] = useState(false);
  const [decorPhase, setDecorPhase] = useState<LandingDecorPhase>(() =>
    reducedMotion ? 'enter' : 'hidden'
  );

  // Direct DOM refs for zero-React-rerender 120fps animation
  const overlayRef = useRef<HTMLDivElement>(null);
  const whiteBackdropRef = useRef<HTMLDivElement>(null);
  const ambientGlowRef = useRef<HTMLDivElement>(null);
  const pinkFloodRef = useRef<HTMLDivElement>(null);
  const heroContainerRef = useRef<HTMLDivElement>(null);
  const pillGlowRef = useRef<HTMLDivElement>(null);
  const pillBodyRectRef = useRef<SVGRectElement>(null);
  const pillSheenRectRef = useRef<SVGRectElement>(null);
  const leftGroupRef = useRef<SVGGElement>(null);
  const rightGroupRef = useRef<SVGGElement>(null);
  const leftPathRef = useRef<SVGPathElement>(null);
  const rightPathRef = useRef<SVGPathElement>(null);
  const pHoleRef = useRef<SVGPathElement>(null);

  // Luxury transforming wordmark ("PF" -> "PromptForge") refs
  const wordmarkStageRef = useRef<HTMLDivElement>(null);
  const wordPRef = useRef<HTMLSpanElement>(null);
  const wordFRef = useRef<HTMLSpanElement>(null);
  const romptWrapRef = useRef<HTMLSpanElement>(null);
  const romptInnerRef = useRef<HTMLSpanElement>(null);
  const orgeWrapRef = useRef<HTMLSpanElement>(null);
  const orgeInnerRef = useRef<HTMLSpanElement>(null);
  const romptCharRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const orgeCharRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const wordAccentLineRef = useRef<HTMLDivElement>(null);

  // Keep onComplete in a ref so parent re-renders NEVER restart the animation effect!
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const finishedRef = useRef(false);
  const heroWidthRef = useRef(heroWidth);
  heroWidthRef.current = heroWidth;

  const finishIntro = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onCompleteRef.current();
  }, []);

  // Keep hero size responsive if resized before flight
  useEffect(() => {
    const updateSize = () => {
      const next = window.innerWidth < 640 ? HERO_WIDTH_MOBILE : HERO_WIDTH_DESKTOP;
      heroWidthRef.current = next;
      setHeroWidth(next);
    };
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Measure the exact live visible top-left logo SVG slot relative to the overlay's own rendered center
  const computeFlightTarget = useCallback((): FlightTarget => {
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>('[data-pf-logo-target="true"]')
    );
    const visibleTarget = candidates.find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    });

    const overlayRect = overlayRef.current?.getBoundingClientRect();
    const originCx = overlayRect
      ? overlayRect.left + overlayRect.width * 0.5
      : window.innerWidth * 0.5;
    const originCy = overlayRect
      ? overlayRect.top + overlayRect.height * 0.5
      : window.innerHeight * 0.5;

    const w = heroWidthRef.current;
    const h = Math.round(w * 0.66);

    if (!visibleTarget) {
      const fallbackScale = 38 / w;
      return {
        dx: -originCx + 48,
        dy: -originCy + 46,
        scaleX: fallbackScale,
        scaleY: fallbackScale,
      };
    }

    // Measure the exact BrandLogo SVG bounding rect inside the target slot for subpixel accuracy
    const exactLogoEl =
      visibleTarget.querySelector<SVGSVGElement>('svg') ?? visibleTarget;
    const rect = exactLogoEl.getBoundingClientRect();
    const targetCx = rect.left + rect.width * 0.5;
    const targetCy = rect.top + rect.height * 0.5;

    return {
      dx: targetCx - originCx,
      dy: targetCy - originCy,
      scaleX: rect.width / w,
      scaleY: rect.height / h,
    };
  }, []);

  // Single uninterrupted rAF choreography loop (runs strictly once per mount!)
  useEffect(() => {
    let rafId = 0;
    let startTs: number | null = null;
    let flightTarget: FlightTarget | null = null;
    let flightStartY = 0;
    let lastIdleFloatY = 0;
    let skipShown = false;
    let passthroughEnabled = false;
    let decorPhaseSent: LandingDecorPhase = reducedMotion ? 'enter' : 'hidden';
    let measuredRomptW = 0;
    let measuredOrgeW = 0;

    const getCoverScales = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = heroWidthRef.current;
      const h = Math.round(w * 0.66);
      const diag = Math.hypot(vw, vh) * 1.18;
      return {
        sx: diag / Math.max(w, 1),
        sy: diag / Math.max(h, 1),
      };
    };

    const measureWordmarkSegments = () => {
      if (romptInnerRef.current) {
        const w = romptInnerRef.current.getBoundingClientRect().width;
        if (w > 1) measuredRomptW = w;
      }
      if (orgeInnerRef.current) {
        const w = orgeInnerRef.current.getBoundingClientRect().width;
        if (w > 1) measuredOrgeW = w;
      }
    };

    // Reduced-motion graceful fast path
    if (reducedMotion) {
      if (pinkFloodRef.current) pinkFloodRef.current.style.opacity = '0';
      if (pillBodyRectRef.current) pillBodyRectRef.current.setAttribute('opacity', '1');
      if (pillSheenRectRef.current) pillSheenRectRef.current.setAttribute('opacity', '0.4');
      if (pillGlowRef.current) pillGlowRef.current.style.opacity = '1';
      if (leftPathRef.current) leftPathRef.current.setAttribute('d', FINAL_LEFT_EYE_PATH);
      if (rightPathRef.current) rightPathRef.current.setAttribute('d', FINAL_RIGHT_EYE_PATH);
      if (pHoleRef.current) pHoleRef.current.setAttribute('opacity', '0');
      if (leftGroupRef.current) leftGroupRef.current.setAttribute('opacity', '1');
      if (rightGroupRef.current) rightGroupRef.current.setAttribute('opacity', '1');
      if (wordmarkStageRef.current) wordmarkStageRef.current.style.opacity = '1';
      if (romptWrapRef.current) romptWrapRef.current.style.width = 'auto';
      if (orgeWrapRef.current) orgeWrapRef.current.style.width = 'auto';

      const tickReduced = (now: number) => {
        if (finishedRef.current) return;
        if (startTs === null) startTs = now;
        const elapsed = now - startTs;

        if (elapsed >= 420) {
          if (!flightTarget) {
            flightTarget = computeFlightTarget();
            setIsPointerPassthrough(true);
            setDecorPhase('exit');
          }
          const ft = easeLogoFlight(rangeProgress(elapsed, 420, 420));
          if (heroContainerRef.current) {
            const x = lerp(0, flightTarget.dx, ft);
            const y = lerp(0, flightTarget.dy, ft);
            const sx = lerp(1, flightTarget.scaleX, ft);
            const sy = lerp(1, flightTarget.scaleY, ft);
            heroContainerRef.current.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
          }
          if (wordmarkStageRef.current) {
            wordmarkStageRef.current.style.opacity = `${(1 - ft).toFixed(3)}`;
          }
          if (whiteBackdropRef.current) {
            whiteBackdropRef.current.style.opacity = `${(1 - ft).toFixed(3)}`;
          }
        }

        if (elapsed >= 860) {
          finishIntro();
          return;
        }
        rafId = window.requestAnimationFrame(tickReduced);
      };

      rafId = window.requestAnimationFrame(tickReduced);
      return () => window.cancelAnimationFrame(rafId);
    }

    // Initialize frame-0 state cleanly before first tick
    const initialScales = getCoverScales();
    if (pinkFloodRef.current) {
      pinkFloodRef.current.style.transform = `translate3d(0, 0, 0) scale(${initialScales.sx.toFixed(4)}, ${initialScales.sy.toFixed(4)})`;
      pinkFloodRef.current.style.opacity = '1';
    }
    if (pillBodyRectRef.current) pillBodyRectRef.current.setAttribute('opacity', '0');
    if (leftGroupRef.current) leftGroupRef.current.setAttribute('opacity', '0');
    if (rightGroupRef.current) rightGroupRef.current.setAttribute('opacity', '0');
    measureWordmarkSegments();

    const tick = (now: number) => {
      if (finishedRef.current) return;
      if (startTs === null) startTs = now;
      const elapsed = now - startTs;

      if (!skipShown && elapsed > 860) {
        skipShown = true;
        setShowSkip(true);
      }

      /* -------------------------------------------------------------------- */
      /*  PHASE 1: Full-screen Pink -> Continuously Shrinks into Logo Shape   */
      /* -------------------------------------------------------------------- */
      const coverScales = getCoverScales();
      const shrinkRaw = rangeProgress(elapsed, T_SHRINK_START, T_SHRINK_DUR);
      const shrinkEased = easeExpoShrink(shrinkRaw);
      const curScaleX = lerp(coverScales.sx, 1, shrinkEased);
      const curScaleY = lerp(coverScales.sy, 1, shrinkEased);
      const settledIntoLogo = shrinkRaw >= 0.996;

      if (pinkFloodRef.current) {
        if (!settledIntoLogo) {
          pinkFloodRef.current.style.transform = `translate3d(0, 0, 0) scale(${curScaleX.toFixed(4)}, ${curScaleY.toFixed(4)})`;
          pinkFloodRef.current.style.opacity = '1';
        } else {
          pinkFloodRef.current.style.opacity = '0';
        }
      }

      if (pillBodyRectRef.current) {
        pillBodyRectRef.current.setAttribute('opacity', settledIntoLogo ? '1' : '0');
      }

      // Soft top sheen fades in smoothly as the pink settles into the logo shape
      const sheenAppear = easeSilkyOut(rangeProgress(elapsed, T_SHRINK_START + 660, 420));
      if (pillSheenRectRef.current) {
        pillSheenRectRef.current.setAttribute('opacity', (sheenAppear * 0.4).toFixed(3));
      }

      // Velvety zero-slope dark-pink glow fade-in right as the logo settles on white,
      // softening smoothly during flight to match the toned-down Sidebar logo glow
      const haloRaw = rangeProgress(elapsed, T_SHRINK_START + 660, 860);
      const haloAppear = easeGlowBloom(haloRaw);
      const haloSpread = lerp(0.92, 1, haloAppear);
      const morphPulseRaw = rangeProgress(elapsed, T_MORPH_P_START, T_MORPH_DUR + 55);
      const morphBreath = Math.sin(morphPulseRaw * PI);
      const flyRaw = rangeProgress(elapsed, T_FLY_START, T_FLY_DUR);
      const flyEased = easeLogoFlight(flyRaw);

      if (pillGlowRef.current) {
        const glowScaleX = settledIntoLogo
          ? haloSpread * (1 + morphBreath * 0.04)
          : curScaleX * haloSpread;
        const glowScaleY = settledIntoLogo
          ? haloSpread * (1 + morphBreath * 0.03)
          : curScaleY * haloSpread;
        // Fade hero glow smoothly down to match the subtle navbar BrandLogo glow upon docking
        const glowOpacity = haloAppear * lerp(1, 0.24, flyEased);
        pillGlowRef.current.style.opacity = glowOpacity.toFixed(3);
        pillGlowRef.current.style.transform = `translate3d(0, 0, 0) scale(${glowScaleX.toFixed(4)}, ${glowScaleY.toFixed(4)})`;
      }

      if (ambientGlowRef.current) {
        const flyBgFade = easeSilkyOut(clamp01(flyRaw / 0.72));
        const ambientOp = haloAppear * (0.64 + morphBreath * 0.16) * (1 - flyBgFade);
        const ambientScale =
          lerp(0.76, 1.05 + morphBreath * 0.08, haloAppear) * (1 - flyBgFade * 0.35);
        ambientGlowRef.current.style.opacity = ambientOp.toFixed(3);
        ambientGlowRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${ambientScale.toFixed(4)})`;
      }

      // Trigger smooth off-screen ease-in-out arrival & exit of claymorphism items & angled prompt streams
      if (decorPhaseSent === 'hidden' && elapsed >= T_SHRINK_START + 540) {
        decorPhaseSent = 'enter';
        setDecorPhase('enter');
      } else if (decorPhaseSent === 'enter' && elapsed >= T_FLY_START - 120) {
        decorPhaseSent = 'exit';
        setDecorPhase('exit');
      }

      /* -------------------------------------------------------------------- */
      /*  PHASE 2 & 3: "P" & "F" Entrance -> 1s Hold -> Liquid Morph to Eyes  */
      /* -------------------------------------------------------------------- */
      const pInRaw = rangeProgress(elapsed, T_P_IN_START, T_LETTER_IN_DUR);
      const fInRaw = rangeProgress(elapsed, T_F_IN_START, T_LETTER_IN_DUR);
      const pInPos = easeSoftPop(pInRaw);
      const fInPos = easeSoftPop(fInRaw);
      const pInOp = easeSilkyOut(clamp01(pInRaw * 1.45));
      const fInOp = easeSilkyOut(clamp01(fInRaw * 1.45));

      const morphPRaw = rangeProgress(elapsed, T_MORPH_P_START, T_MORPH_DUR);
      const morphFRaw = rangeProgress(elapsed, T_MORPH_F_START, T_MORPH_DUR);
      const morphP = easeLiquidInOut(morphPRaw);
      const morphF = easeLiquidInOut(morphFRaw);

      if (leftPathRef.current) {
        if (morphPRaw <= 0) {
          leftPathRef.current.setAttribute('d', INITIAL_P_PATH);
        } else if (morphPRaw >= 1) {
          leftPathRef.current.setAttribute('d', FINAL_LEFT_EYE_PATH);
        } else {
          leftPathRef.current.setAttribute(
            'd',
            interpolateShapePath(SHAPE_P, SHAPE_LEFT_EYE, morphP)
          );
        }
      }

      if (rightPathRef.current) {
        if (morphFRaw <= 0) {
          rightPathRef.current.setAttribute('d', INITIAL_F_PATH);
        } else if (morphFRaw >= 1) {
          rightPathRef.current.setAttribute('d', FINAL_RIGHT_EYE_PATH);
        } else {
          rightPathRef.current.setAttribute(
            'd',
            interpolateShapePath(SHAPE_F, SHAPE_RIGHT_EYE, morphF)
          );
        }
      }

      // Smoothly close & shrink the pink D-shaped Qilka counter hole of "P" during first 46% of morph
      if (pHoleRef.current) {
        const holeClose = easeLiquidInOut(clamp01(morphPRaw / 0.46));
        const holeScale = Math.max(0, 1 - holeClose);
        const holeOpacity = holeScale > 0.01 ? 1 - holeClose * 0.25 : 0;
        pHoleRef.current.setAttribute('opacity', holeOpacity.toFixed(3));
        pHoleRef.current.setAttribute(
          'transform',
          `translate(32.46 27.05) scale(${holeScale.toFixed(4)}) translate(-32.46 -27.05)`
        );
      }

      /* -------------------------------------------------------------------- */
      /*  PHASE 4: Transforming Luxury Wordmark ("PF" -> "PromptForge")       */
      /* -------------------------------------------------------------------- */
      if (elapsed >= T_WORD_PF_START - 40 && (measuredRomptW < 2 || measuredOrgeW < 2)) {
        measureWordmarkSegments();
      }

      const pfAppearRaw = rangeProgress(elapsed, T_WORD_PF_START, T_WORD_PF_DUR);
      const pfAppear = easeSilkyOut(pfAppearRaw);
      const expandRaw = rangeProgress(elapsed, T_WORD_EXPAND_START, T_WORD_EXPAND_DUR);
      const expandEased = easeLiquidInOut(expandRaw);
      const wordExitRaw = rangeProgress(elapsed, T_FLY_START, 380);
      const wordExit = easeSilkyOut(wordExitRaw);

      if (wordmarkStageRef.current) {
        const stageOpacity = pfAppear * (1 - wordExit);
        const stageY = lerp(14, 0, pfAppear) - lerp(0, 10, wordExit);
        const stageBlur = lerp(7, 0, pfAppear) + lerp(0, 5, wordExit);
        wordmarkStageRef.current.style.opacity = stageOpacity.toFixed(3);
        wordmarkStageRef.current.style.transform = `translate3d(-50%, ${stageY.toFixed(2)}px, 0)`;
        wordmarkStageRef.current.style.filter =
          stageBlur > 0.1 ? `blur(${stageBlur.toFixed(2)}px)` : 'none';
      }

      // Subtle editorial tracking squeeze on "P" & "F" as they unfurl into "PromptForge"
      if (wordPRef.current) {
        const pScale = lerp(0.92, 1, pfAppear);
        wordPRef.current.style.transform = `translate3d(0, 0, 0) scale(${pScale.toFixed(4)})`;
      }
      if (wordFRef.current) {
        const fScale = lerp(0.92, 1, pfAppear);
        wordFRef.current.style.transform = `translate3d(0, 0, 0) scale(${fScale.toFixed(4)})`;
      }

      // Smoothly expand "rompt" between P and F, and "orge" after F
      if (romptWrapRef.current) {
        const w = measuredRomptW * expandEased;
        romptWrapRef.current.style.width = `${w.toFixed(2)}px`;
      }
      if (orgeWrapRef.current) {
        const w = measuredOrgeW * expandEased;
        orgeWrapRef.current.style.width = `${w.toFixed(2)}px`;
      }

      // Staggered silky letter-by-letter materialization inside "rompt" & "orge"
      for (let i = 0; i < ROMPT_CHARS.length; i++) {
        const el = romptCharRefs.current[i];
        if (!el) continue;
        const charStart = T_WORD_EXPAND_START + 60 + i * 52;
        const cp = easeSilkyOut(rangeProgress(elapsed, charStart, 360));
        const cy = lerp(9, 0, cp);
        const cBlur = lerp(6, 0, cp);
        const cScale = lerp(0.86, 1, cp);
        el.style.opacity = cp.toFixed(3);
        el.style.transform = `translate3d(0, ${cy.toFixed(2)}px, 0) scale(${cScale.toFixed(4)})`;
        el.style.filter = cBlur > 0.1 ? `blur(${cBlur.toFixed(2)}px)` : 'none';
      }

      for (let i = 0; i < ORGE_CHARS.length; i++) {
        const el = orgeCharRefs.current[i];
        if (!el) continue;
        const charStart = T_WORD_EXPAND_START + 95 + i * 58;
        const cp = easeSilkyOut(rangeProgress(elapsed, charStart, 360));
        const cy = lerp(9, 0, cp);
        const cBlur = lerp(6, 0, cp);
        const cScale = lerp(0.86, 1, cp);
        el.style.opacity = cp.toFixed(3);
        el.style.transform = `translate3d(0, ${cy.toFixed(2)}px, 0) scale(${cScale.toFixed(4)})`;
        el.style.filter = cBlur > 0.1 ? `blur(${cBlur.toFixed(2)}px)` : 'none';
      }

      // Delicate dark-pink luminous hairline accent gliding open underneath PromptForge
      if (wordAccentLineRef.current) {
        const lineP = easeSilkyOut(rangeProgress(elapsed, T_WORD_LINE_START, T_WORD_LINE_DUR));
        wordAccentLineRef.current.style.transform = `scaleX(${lineP.toFixed(4)})`;
        wordAccentLineRef.current.style.opacity = (lineP * 0.72 * (1 - wordExit)).toFixed(3);
      }

      /* -------------------------------------------------------------------- */
      /*  PHASE 5: Expressive Natural Blink Animation on Both Eyes            */
      /* -------------------------------------------------------------------- */
      let blinkScaleY = 1;
      let blinkScaleX = 1;
      let blinkNodY = 0;

      if (elapsed >= T_BLINK_START && elapsed <= T_BLINK_START + T_BLINK_DUR) {
        const u = (elapsed - T_BLINK_START) / T_BLINK_DUR;
        if (u < 0.34) {
          const c = easeBlinkClose(u / 0.34);
          blinkScaleY = lerp(1, 0.075, c);
          blinkScaleX = lerp(1, 1.11, c);
          blinkNodY = lerp(0, 2.2, c);
        } else if (u < 0.44) {
          blinkScaleY = 0.075;
          blinkScaleX = 1.11;
          blinkNodY = 2.2;
        } else if (u < 0.82) {
          const o = easeBlinkOpen((u - 0.44) / 0.38);
          blinkScaleY = lerp(0.075, 1.055, o);
          blinkScaleX = lerp(1.11, 0.975, o);
          blinkNodY = lerp(2.2, -0.8, o);
        } else {
          const s = easeSilkyOut((u - 0.82) / 0.18);
          blinkScaleY = lerp(1.055, 1, s);
          blinkScaleX = lerp(0.975, 1, s);
          blinkNodY = lerp(-0.8, 0, s);
        }
      }

      // Apply entrance + subtle morph energy + blink transforms via native SVG transform
      if (leftGroupRef.current) {
        const ty = lerp(13, 0, pInPos);
        const sIn = lerp(0.64, 1, pInPos);
        const mPulse = Math.sin(morphPRaw * PI);
        const sx = sIn * (1 - mPulse * 0.04) * blinkScaleX;
        const sy = sIn * (1 + mPulse * 0.04) * blinkScaleY;
        leftGroupRef.current.setAttribute('opacity', pInOp.toFixed(3));
        leftGroupRef.current.setAttribute(
          'transform',
          `translate(31.5 ${(33 + ty).toFixed(2)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(-31.5 -33)`
        );
      }

      if (rightGroupRef.current) {
        const ty = lerp(13, 0, fInPos);
        const sIn = lerp(0.64, 1, fInPos);
        const mPulse = Math.sin(morphFRaw * PI);
        const sx = sIn * (1 - mPulse * 0.04) * blinkScaleX;
        const sy = sIn * (1 + mPulse * 0.04) * blinkScaleY;
        rightGroupRef.current.setAttribute('opacity', fInOp.toFixed(3));
        rightGroupRef.current.setAttribute(
          'transform',
          `translate(68.5 ${(33 + ty).toFixed(2)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(-68.5 -33)`
        );
      }

      /* -------------------------------------------------------------------- */
      /*  PHASE 6: Smooth Living Float & Curved Glide into Top-Left Corner    */
      /* -------------------------------------------------------------------- */
      if (heroContainerRef.current) {
        if (elapsed < T_FLY_START) {
          const floatBlend = easeSilkyOut(
            rangeProgress(elapsed, T_SHRINK_START + T_SHRINK_DUR, 420)
          );
          // Gently taper float amplitude right before takeoff for buttery continuity
          const preTakeoffDamp = 1 - easeSilkyOut(rangeProgress(elapsed, T_FLY_START - 260, 260));
          const idleFloatY =
            Math.sin((elapsed - (T_SHRINK_START + T_SHRINK_DUR)) * 0.0026) *
              2.0 *
              floatBlend *
              preTakeoffDamp +
            blinkNodY;
          lastIdleFloatY = idleFloatY;
          const breathScaleX = 1 + morphBreath * 0.032;
          const breathScaleY = 1 - morphBreath * 0.016;
          heroContainerRef.current.style.transform = `translate3d(0, ${idleFloatY.toFixed(2)}px, 0) scale(${breathScaleX.toFixed(4)}, ${breathScaleY.toFixed(4)})`;
        } else {
          if (!flightTarget) {
            flightTarget = computeFlightTarget();
            flightStartY = lastIdleFloatY;
          }
          if (!passthroughEnabled) {
            passthroughEnabled = true;
            setIsPointerPassthrough(true);
            setShowSkip(false);
          }

          // Graceful curved quadratic Bezier glide starting seamlessly from (0, flightStartY) to exact navbar SVG slot
          const ctrlX = flightTarget.dx * 0.4;
          const ctrlY = lerp(flightStartY, flightTarget.dy, 0.58) - 24;
          const inv = 1 - flyEased;
          const x = 2 * inv * flyEased * ctrlX + flyEased * flyEased * flightTarget.dx;
          const y =
            inv * inv * flightStartY +
            2 * inv * flyEased * ctrlY +
            flyEased * flyEased * flightTarget.dy;
          const sx = lerp(1, flightTarget.scaleX, flyEased);
          const sy = lerp(1, flightTarget.scaleY, flyEased);

          heroContainerRef.current.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;

          // Smoothly dissolve the crisp white landing backdrop as the logo glides into place
          if (whiteBackdropRef.current) {
            const bgFade = easeSilkyOut(clamp01(flyRaw / 0.72));
            whiteBackdropRef.current.style.opacity = `${(1 - bgFade).toFixed(3)}`;
          }
        }
      }

      if (elapsed >= T_DONE) {
        finishIntro();
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [reducedMotion, computeFlightTarget, finishIntro]);

  // Allow Escape key to skip straight to workspace
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finishIntro();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finishIntro]);

  const heroHeight = Math.round(heroWidth * 0.66);
  const initialDiag =
    typeof window !== 'undefined' && !reducedMotion
      ? Math.hypot(window.innerWidth, window.innerHeight) * 1.18
      : heroWidth;
  const initialScaleX = reducedMotion ? 1 : initialDiag / Math.max(heroWidth, 1);
  const initialScaleY = reducedMotion ? 1 : initialDiag / Math.max(heroHeight, 1);

  return (
    <div
      ref={overlayRef}
      role="presentation"
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden"
      style={{ pointerEvents: isPointerPassthrough ? 'none' : 'auto' }}
    >
      {/* Pure crisp white landing background revealed as full-screen pink shrinks into the logo */}
      <div
        ref={whiteBackdropRef}
        aria-hidden="true"
        className="absolute inset-0 bg-white will-change-[opacity]"
      >
        {/* Soft dark-pink studio aura behind the centered logo */}
        <div
          ref={ambientGlowRef}
          className="absolute left-1/2 top-1/2 h-[440px] w-[560px] rounded-full opacity-0 blur-[110px] will-change-transform"
          style={{
            transform: 'translate3d(-50%, -50%, 0) scale(0.78)',
            background:
              'radial-gradient(circle, rgba(190, 24, 93, 0.24) 0%, rgba(219, 39, 119, 0.14) 46%, rgba(157, 23, 77, 0) 76%)',
          }}
        />

        {/* Enlarged angled prompt-generation streams & off-screen arriving pastel claymorphism items */}
        <LandingAmbientDecor phase={decorPhase} reducedMotion={reducedMotion} />
      </div>

      {/* Phase 1: Full-screen logo-matching pink (#ffb8e0) shrinking & continuously morphing into the exact pill logo shape */}
      <div
        ref={pinkFloodRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-1/2 z-[8] rounded-full will-change-transform"
        style={{
          width: `${heroWidth}px`,
          height: `${heroHeight}px`,
          marginLeft: `${-heroWidth / 2}px`,
          marginTop: `${-heroHeight / 2}px`,
          backgroundColor: LOGO_PINK,
          transformOrigin: 'center center',
          transform: `translate3d(0, 0, 0) scale(${initialScaleX.toFixed(4)}, ${initialScaleY.toFixed(4)})`,
          opacity: reducedMotion ? 0 : 1,
        }}
      />

      {/* Centered Hero Logo Container (Settled Pink Pill + Dark-Pink Outer Glow -> P F -> Eyes Morph -> Blink -> Top-Left Flight) */}
      <div
        ref={heroContainerRef}
        className="relative z-10 flex items-center justify-center will-change-transform"
        style={{
          width: `${heroWidth}px`,
          height: `${heroHeight}px`,
          transformOrigin: 'center center',
        }}
      >
        {/* Rich dark-pink outer glow halo hugging the exact logo capsule perimeter */}
        <div
          ref={pillGlowRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full opacity-0 will-change-transform"
          style={{
            boxShadow:
              '0 0 28px 4px rgba(190, 24, 93, 0.56), 0 0 68px 10px rgba(219, 39, 119, 0.38), 0 0 114px 16px rgba(157, 23, 77, 0.22)',
            transformOrigin: 'center center',
          }}
        />

        {/* Crisp Vector Capsule + True Bezier-Morphing P/F -> Vertical Eyes */}
        <svg
          viewBox="0 0 100 66"
          fill="none"
          className="relative z-10 h-full w-full overflow-visible"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient
              id="pf-intro-sheen"
              x1="50"
              y1="0"
              x2="50"
              y2="30"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#ffffff" stopOpacity="0.68" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>

            <clipPath id="pf-intro-pill-clip">
              <rect x="0" y="0" width="100" height="66" rx="33" ry="33" />
            </clipPath>
          </defs>

          {/* Outer richer pastel-pink 100:66 capsule (takes over seamlessly at scale 1,1) */}
          <rect
            ref={pillBodyRectRef}
            x="0"
            y="0"
            width="100"
            height="66"
            rx="33"
            ry="33"
            fill={LOGO_PINK}
            opacity="0"
          />

          {/* Subtle luminous top gloss clipped cleanly inside the pill silhouette */}
          <rect
            ref={pillSheenRectRef}
            x="0"
            y="0"
            width="100"
            height="30"
            fill="url(#pf-intro-sheen)"
            clipPath="url(#pf-intro-pill-clip)"
            opacity="0"
          />

          {/* Clipped inner stage for P & F -> Twin Eyes transformation + Blink */}
          <g clipPath="url(#pf-intro-pill-clip)">
            {/* Left Glyph: "P" smoothly morphs into Left Vertical Eye */}
            <g ref={leftGroupRef} opacity="0">
              <path ref={leftPathRef} d={INITIAL_P_PATH} fill="#000000" />
              {/* Authentic Qilka Bold D-shaped inner counter of "P" smoothly closes as P morphs into Left Eye */}
              <path
                ref={pHoleRef}
                d={QILKA_P_COUNTER_PATH}
                fill={LOGO_PINK}
              />
            </g>

            {/* Right Glyph: "F" smoothly morphs into Right Vertical Eye */}
            <g ref={rightGroupRef} opacity="0">
              <path ref={rightPathRef} d={INITIAL_F_PATH} fill="#000000" />
            </g>
          </g>
        </svg>
      </div>

      {/* Luxury Serif Transforming Wordmark ("PF" -> "PromptForge") emerging below logo as P & F disappear */}
      <div
        ref={wordmarkStageRef}
        aria-label="PromptForge"
        className="pointer-events-none fixed left-1/2 z-10 flex flex-col items-center opacity-0 will-change-transform"
        style={{
          top: `calc(50% + ${Math.round(heroHeight * 0.5) + 26}px)`,
          transform: 'translate3d(-50%, 14px, 0)',
        }}
      >
        <div
          className="inline-flex items-baseline whitespace-nowrap px-4 py-2 font-display text-[40px] font-semibold leading-[1.32] tracking-[0.02em] text-[#14121a] sm:text-[50px]"
          style={{
            fontFeatureSettings: '"liga" 1, "kern" 1, "dlig" 1',
            textShadow: '0 8px 28px rgba(190, 24, 93, 0.14)',
          }}
        >
          {/* Leading "P" */}
          <span
            ref={wordPRef}
            className="inline-block will-change-transform"
          >
            P
          </span>

          {/* Smoothly expanding "rompt" between P and F (vertical bleed preserves p descender) */}
          <span
            ref={romptWrapRef}
            className="inline-flex -my-4 overflow-hidden py-4 align-baseline will-change-[width]"
            style={{ width: '0px' }}
          >
            <span ref={romptInnerRef} className="inline-flex shrink-0 whitespace-nowrap">
              {ROMPT_CHARS.map((ch, idx) => (
                <span
                  key={`rompt-${idx}`}
                  ref={(el) => {
                    romptCharRefs.current[idx] = el;
                  }}
                  className="inline-block opacity-0 will-change-transform"
                >
                  {ch}
                </span>
              ))}
            </span>
          </span>

          {/* Leading "F" */}
          <span
            ref={wordFRef}
            className="inline-block will-change-transform"
          >
            F
          </span>

          {/* Smoothly expanding "orge" after F (vertical bleed preserves g descender!) */}
          <span
            ref={orgeWrapRef}
            className="inline-flex -my-4 overflow-hidden py-4 align-baseline will-change-[width]"
            style={{ width: '0px' }}
          >
            <span ref={orgeInnerRef} className="inline-flex shrink-0 whitespace-nowrap">
              {ORGE_CHARS.map((ch, idx) => (
                <span
                  key={`orge-${idx}`}
                  ref={(el) => {
                    orgeCharRefs.current[idx] = el;
                  }}
                  className="inline-block opacity-0 will-change-transform"
                >
                  {ch}
                </span>
              ))}
            </span>
          </span>
        </div>

        {/* Hairline dark-pink editorial accent rule gliding open beneath PromptForge */}
        <div
          ref={wordAccentLineRef}
          aria-hidden="true"
          className="mt-0.5 h-[1.5px] w-44 rounded-full opacity-0 will-change-transform sm:w-52"
          style={{
            transform: 'scaleX(0)',
            transformOrigin: 'center center',
            background:
              'linear-gradient(90deg, rgba(190,24,93,0) 0%, rgba(190,24,93,0.58) 50%, rgba(190,24,93,0) 100%)',
          }}
        />
      </div>

      {/* Subtle Skip button on the crisp white canvas */}
      {showSkip && !isPointerPassthrough && (
        <button
          type="button"
          onClick={finishIntro}
          className="fixed bottom-6 right-6 z-20 rounded-full border border-slate-900/10 bg-white/85 px-3.5 py-1.5 text-[12px] font-medium text-slate-500 shadow-sm backdrop-blur-sm transition-all duration-200 hover:border-slate-900/20 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#be185d]/45"
        >
          Skip
        </button>
      )}
    </div>
  );
};
