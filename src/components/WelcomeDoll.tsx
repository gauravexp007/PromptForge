import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildPlushDoll, type PlushDollRig } from './doll/buildPlushDoll';
import { createDollTextures } from './doll/dollTextures';

interface WelcomeDollProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  promptBoxRef: React.RefObject<HTMLDivElement | null>;
  promptFocused: boolean;
  inputLength: number;
  isBusy: boolean;
  reducedMotion?: boolean;
  onFocusPrompt?: () => void;
}

type ReactionMode = 'idle' | 'wave' | 'double-wave' | 'nod' | 'thinking';

interface RectBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface DollMetrics {
  w: number;
  h: number;
  edgePad: number;
  topClearance: number;
  bubbleW: number;
  compact: boolean;
}

/**
 * Adaptive doll sizing across viewports:
 * - Very small phones (< 400px): compact 66×65px
 * - Mobile screens (400–639px): compact 74×73px
 * - Small tablets / phablets (640–767px): 92×90px
 * - Medium and large screens (>= 768px): full 114×112px
 */
function getResponsiveDollMetrics(viewportWidth: number): DollMetrics {
  if (viewportWidth < 400) {
    return { w: 66, h: 65, edgePad: 10, topClearance: 56, bubbleW: 162, compact: true };
  }
  if (viewportWidth < 640) {
    return { w: 74, h: 73, edgePad: 10, topClearance: 56, bubbleW: 176, compact: true };
  }
  if (viewportWidth < 768) {
    return { w: 92, h: 90, edgePad: 12, topClearance: 58, bubbleW: 204, compact: false };
  }
  return { w: 114, h: 112, edgePad: 14, topClearance: 14, bubbleW: 242, compact: false };
}

function getArrivalGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) {
    return "Good morning! What's on your mind today?";
  }
  if (hour >= 12 && hour < 17) {
    return "Hey there! What's on your mind today?";
  }
  if (hour >= 17 && hour < 22) {
    return "Good evening! What's on your mind today?";
  }
  return "Late-night spark? What's on your mind today?";
}

const IDLE_MESSAGES: readonly string[] = [
  "What's on your mind today?",
  'Got a fresh app idea? Let’s shape it together!',
  'Drop even a rough thought—I’ll help polish it.',
  'Dreaming up a website, game, or sleek dashboard?',
  'Every standout product starts with one tiny spark.',
  'Curious what we’ll build today—tell me anything!',
  'Need crisp specs in fewer tokens? I’m right here.',
  'Drag me anywhere around the screen—or tap to say hi!',
];

const CLICK_MESSAGES: readonly string[] = [
  'Hehe, hi! Ready to build something amazing?',
  'Waving hello! What shall we create next?',
  'I love fresh ideas—type one in whenever you’re ready!',
  'Ooh, high five! Let’s turn a spark into a blueprint.',
  'Hey friend! Got a vision we can bring to life?',
];

const DRAG_DROP_MESSAGES: readonly string[] = [
  'Ooh, cozy spot! I like it over here.',
  'Nice view from right here!',
  'Settled in—what are we building today?',
  'Wheee! Ready whenever you are.',
];

const FOCUSED_MESSAGES: readonly string[] = [
  'I’m all ears—describe whatever you’re picturing!',
  'Start rough or detailed, I’ll help tighten every word.',
  'Ooh, what are we crafting today?',
];

const TYPING_MESSAGES: readonly string[] = [
  'Ooh, I like where this is going—keep going!',
  'Looking sharp! Add any favorite styles or details.',
  'Great spark! Hit Enter whenever you’re ready.',
];

const BUSY_MESSAGES: readonly string[] = [
  'Weaving your blueprint together…',
  'Polishing every detail so it builds cleanly…',
  'Sharpening your prompt right now!',
];

function inspectIsSoftwareGl(
  gl: WebGLRenderingContext | WebGL2RenderingContext
): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Shaded 2D Canvas fallback used only when a browser has WebGL disabled or blocked,
 * preserving the plush doll's waving arms, head tilt, blinking, roaming, and soft shading
 * with zero Three.js errors.
 */
function render2DPlushFallback(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: {
    hopY: number;
    headYaw: number;
    headPitch: number;
    headRoll: number;
    leftArmZ: number;
    rightArmZ: number;
    footSwing: number;
    eyeScaleY: number;
    smileScaleX: number;
    smileScaleY: number;
  }
) {
  ctx.clearRect(0, 0, w, h);
  const s = Math.min(w, h) / 112;
  ctx.save();
  ctx.translate(w * 0.5, h * 0.88);
  ctx.scale(s, s);

  // Ground contact shadow
  const shadowScale = Math.max(0.65, 1 - state.hopY * 1.15);
  ctx.save();
  ctx.scale(shadowScale, shadowScale);
  const shGrad = ctx.createRadialGradient(0, 4, 2, 0, 4, 28);
  shGrad.addColorStop(0, 'rgba(20, 14, 10, 0.34)');
  shGrad.addColorStop(1, 'rgba(20, 14, 10, 0)');
  ctx.fillStyle = shGrad;
  ctx.beginPath();
  ctx.ellipse(0, 4, 28, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Apply hop bounce
  ctx.translate(0, -state.hopY * 36);

  // Stubby plush legs with deeper 3D shading & denser outline
  const drawLeg = (lx: number, swing: number) => {
    ctx.save();
    ctx.translate(lx, -10 + swing * 4);
    const lg = ctx.createLinearGradient(-8, -8, 8, 10);
    lg.addColorStop(0, '#ebd8be');
    lg.addColorStop(0.55, '#cbb08a');
    lg.addColorStop(1, '#997752');
    ctx.fillStyle = lg;
    ctx.strokeStyle = 'rgba(72, 48, 30, 0.84)';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.roundRect(-8.5, -6, 17, 17, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  drawLeg(-10, state.footSwing);
  drawLeg(10, -state.footSwing);

  // Articulated plush arms with deeper 3D shading & denser outline
  const drawArm = (ax: number, rotZ: number) => {
    ctx.save();
    ctx.translate(ax, -44);
    // Match 3D rotation sign in 2D screen coords (+Y down)
    ctx.rotate(-rotZ);
    const ag = ctx.createLinearGradient(-7, -2, 8, 28);
    ag.addColorStop(0, '#f4e6d0');
    ag.addColorStop(0.52, '#d2b68f');
    ag.addColorStop(1, '#9b7954');
    ctx.fillStyle = ag;
    ctx.strokeStyle = 'rgba(72, 48, 30, 0.84)';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.roundRect(-7, -3, 14, 31, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  drawArm(-22, state.leftArmZ);
  drawArm(22, state.rightArmZ);

  // Plump pear-shaped plush body + hood silhouette with rich sculptural 3D radial shading & denser outline
  ctx.save();
  ctx.rotate(state.headRoll * 0.4);
  const bodyGrad = ctx.createRadialGradient(
    9 + state.headYaw * 6,
    -58,
    5,
    -4,
    -38,
    48
  );
  bodyGrad.addColorStop(0, '#fbf1e2');
  bodyGrad.addColorStop(0.38, '#e6d0b2');
  bodyGrad.addColorStop(0.74, '#bc9c74');
  bodyGrad.addColorStop(1, '#8a6845');
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = 'rgba(72, 48, 30, 0.88)';
  ctx.lineWidth = 2.35;
  ctx.beginPath();
  ctx.moveTo(0, -82);
  ctx.bezierCurveTo(22, -82, 24, -64, 26, -46);
  ctx.bezierCurveTo(30, -24, 27, -6, 0, -6);
  ctx.bezierCurveTo(-27, -6, -30, -24, -26, -46);
  ctx.bezierCurveTo(-24, -64, -22, -82, 0, -82);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dynamic lower-belly & side 3D crescent core shadow
  ctx.save();
  ctx.clip();
  const bellyShade = ctx.createLinearGradient(-22, -62, 18, -4);
  bellyShade.addColorStop(0, 'rgba(92, 62, 38, 0.24)');
  bellyShade.addColorStop(0.42, 'rgba(92, 62, 38, 0)');
  bellyShade.addColorStop(0.76, 'rgba(92, 62, 38, 0.14)');
  bellyShade.addColorStop(1, 'rgba(66, 42, 24, 0.34)');
  ctx.fillStyle = bellyShade;
  ctx.fillRect(-34, -84, 68, 84);
  ctx.restore();

  // Articulated face plate nestled inside hood
  ctx.save();
  ctx.translate(state.headYaw * 11, -58 + state.headPitch * 8);
  ctx.rotate(state.headRoll * 0.65);

  // Deeper hood recess rim shadow
  ctx.fillStyle = 'rgba(92, 62, 38, 0.46)';
  ctx.beginPath();
  ctx.roundRect(-17.8, -13.8, 35.6, 27.6, 13.2);
  ctx.fill();

  // Smooth warm peach face with sculpted 3D gradient & crisp rim
  const faceGrad = ctx.createRadialGradient(3, -4, 2, 0, 1, 20);
  faceGrad.addColorStop(0, '#ffe8d3');
  faceGrad.addColorStop(0.65, '#f6cca9');
  faceGrad.addColorStop(1, '#c9885f');
  ctx.fillStyle = faceGrad;
  ctx.strokeStyle = 'rgba(98, 66, 44, 0.46)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(-16.2, -12.2, 32.4, 24.4, 11.8);
  ctx.fill();
  ctx.stroke();

  // Rosy airbrushed cheeks
  const drawCheek = (cx: number) => {
    const cg = ctx.createRadialGradient(cx, 3, 0.5, cx, 3, 5.8);
    cg.addColorStop(0, 'rgba(235, 114, 108, 0.52)');
    cg.addColorStop(1, 'rgba(235, 114, 108, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(cx, 3, 5.8, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCheek(-9.5);
  drawCheek(9.5);

  // Glossy black bead eyes with white catchlights
  const drawEye = (ex: number) => {
    ctx.save();
    ctx.translate(ex, -1.2);
    ctx.scale(1, Math.max(0.14, state.eyeScaleY));
    ctx.fillStyle = '#0e0c10';
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    if (state.eyeScaleY > 0.45) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-0.8, -0.8, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
  drawEye(-7.2);
  drawEye(7.2);

  // Cute curved smile
  ctx.save();
  ctx.translate(0, 3.2);
  ctx.scale(state.smileScaleX, state.smileScaleY);
  ctx.strokeStyle = '#231917';
  ctx.lineWidth = 1.65;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-3.2, -0.5);
  ctx.quadraticCurveTo(0, 2.6, 3.2, -0.5);
  ctx.stroke();
  ctx.restore();

  ctx.restore(); // face
  ctx.restore(); // body
  ctx.restore(); // root
}

export const WelcomeDoll: React.FC<WelcomeDollProps> = ({
  stageRef,
  promptBoxRef,
  promptFocused,
  inputLength,
  isBusy,
  reducedMotion = false,
  onFocusPrompt,
}) => {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const dollAnchorRef = useRef<HTMLDivElement>(null);

  // Bubble state: separate visible flag so every message hides out -> pops in like a bubble!
  const [bubble, setBubble] = useState<{
    visible: boolean;
    text: string;
    key: number;
  }>(() => ({
    visible: false,
    text: getArrivalGreeting(),
    key: 1,
  }));

  const [bubbleSide, setBubbleSide] = useState<'right' | 'left'>('right');
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [isDraggingUI, setIsDraggingUI] = useState<boolean>(false);
  const [positionReady, setPositionReady] = useState<boolean>(false);
  const [dollMetrics, setDollMetrics] = useState<DollMetrics>(() =>
    getResponsiveDollMetrics(typeof window !== 'undefined' ? window.innerWidth : 1024)
  );
  const dollMetricsRef = useRef<DollMetrics>(dollMetrics);
  dollMetricsRef.current = dollMetrics;

  const bubbleSideRef = useRef<'right' | 'left'>('right');
  const bubbleTimerRef = useRef<number | null>(null);
  const bubbleHideTimerRef = useRef<number | null>(null);
  const idleIndexRef = useRef<number>(1);
  const clickIndexRef = useRef<number>(0);
  const dropIndexRef = useRef<number>(0);
  const typingBucketRef = useRef<number>(0);

  // Roaming & drag physics state kept in ref so 60fps transforms cause zero React re-renders
  const locRef = useRef<{
    x: number;
    y: number;
    waypoints: Array<{ x: number; y: number }>;
    roamCooldown: number;
    dragging: boolean;
    dragPointerId: number | null;
    dragStartClientX: number;
    dragStartClientY: number;
    dragOriginX: number;
    dragOriginY: number;
    dragMoved: boolean;
    initialized: boolean;
    walkSpeed: number;
    facingDir: number;
  }>({
    x: 16,
    y: 120,
    waypoints: [],
    roamCooldown: 7.5,
    dragging: false,
    dragPointerId: null,
    dragStartClientX: 0,
    dragStartClientY: 0,
    dragOriginX: 16,
    dragOriginY: 120,
    dragMoved: false,
    initialized: false,
    walkSpeed: 0,
    facingDir: 0,
  });

  // Character kinematics state read directly in WebGL tick
  const animStateRef = useRef<{
    pointerX: number;
    pointerY: number;
    hovered: boolean;
    promptFocused: boolean;
    hasText: boolean;
    isBusy: boolean;
    reducedMotion: boolean;
    reaction: ReactionMode;
    reactionStart: number;
    reactionDuration: number;
    blinkTimer: number;
    blinkProgress: number;
    happySquintUntil: number;
    talkUntil: number;
    elapsed: number;
  }>({
    pointerX: 0,
    pointerY: 0,
    hovered: false,
    promptFocused,
    hasText: inputLength > 0,
    isBusy,
    reducedMotion,
    reaction: 'wave',
    reactionStart: 0.35,
    reactionDuration: 2.6,
    blinkTimer: 2.3,
    blinkProgress: 0,
    happySquintUntil: 0,
    talkUntil: 2.6,
    elapsed: 0,
  });

  // Compute current stage size & forbidden zone (protects the PromptBox itself while allowing the top side)
  const getStageMetrics = useCallback((): {
    stageW: number;
    stageH: number;
    forbidden: RectBox;
  } | null => {
    const stageEl = stageRef.current;
    if (!stageEl) return null;
    const sRect = stageEl.getBoundingClientRect();
    const stageW = sRect.width;
    const stageH = sRect.height;
    const { w: dollW, h: dollH, edgePad } = dollMetricsRef.current;
    if (stageW < dollW + edgePad * 2 || stageH < dollH + edgePad * 2) return null;

    const pbEl = promptBoxRef.current;
    if (!pbEl) {
      return {
        stageW,
        stageH,
        forbidden: {
          left: stageW * 0.22,
          right: stageW * 0.78,
          top: stageH * 0.38,
          bottom: stageH * 0.68,
        },
      };
    }

    const pbRect = pbEl.getBoundingClientRect();
    return {
      stageW,
      stageH,
      forbidden: {
        left: pbRect.left - sRect.left - 14,
        right: pbRect.right - sRect.left + 14,
        top: Math.max(0, pbRect.top - sRect.top - 14),
        bottom: pbRect.bottom - sRect.top + 12,
      },
    };
  }, [stageRef, promptBoxRef]);

  // Clamp any (x, y) strictly inside the New Prompt stage AND outside the PromptBox area
  const resolveSafePosition = useCallback(
    (rawX: number, rawY: number): { x: number; y: number } => {
      const m = getStageMetrics();
      if (!m) return { x: rawX, y: rawY };

      const { stageW, stageH, forbidden } = m;
      const { w: dollW, h: dollH, edgePad, topClearance } = dollMetricsRef.current;
      const minX = edgePad;
      const maxX = Math.max(edgePad, stageW - dollW - edgePad);
      const minY = topClearance;
      const maxY = Math.max(topClearance, stageH - dollH - edgePad);

      const x = THREE.MathUtils.clamp(rawX, minX, maxX);
      const y = THREE.MathUtils.clamp(rawY, minY, maxY);

      const overlaps =
        x + dollW > forbidden.left &&
        x < forbidden.right &&
        y + dollH > forbidden.top &&
        y < forbidden.bottom;

      if (!overlaps) return { x, y };

      const candidates: Array<{ x: number; y: number }> = [];

      // Top side (above the PromptBox)
      const aboveY = forbidden.top - dollH;
      if (aboveY >= minY) {
        candidates.push({ x, y: aboveY });
      }
      // Left side (next to sidebar)
      const leftEdgeX = forbidden.left - dollW;
      if (leftEdgeX >= minX) {
        candidates.push({ x: leftEdgeX, y });
      }
      // Right side
      const rightEdgeX = forbidden.right;
      if (rightEdgeX <= maxX) {
        candidates.push({ x: rightEdgeX, y });
      }
      // Below the text box
      const belowY = forbidden.bottom;
      if (belowY <= maxY) {
        candidates.push({ x, y: belowY });
      }

      if (candidates.length === 0) {
        return { x: minX, y: minY };
      }

      let best = candidates[0];
      let bestDist = Infinity;
      for (const c of candidates) {
        const d = Math.hypot(c.x - x, c.y - y);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      return best;
    },
    [getStageMetrics]
  );

  // Pick a fresh roaming destination across the top side, flanks, and open lower corridor
  const pickNextRoamPath = useCallback(
    (curX: number, curY: number): Array<{ x: number; y: number }> => {
      const m = getStageMetrics();
      if (!m) return [];
      const { stageW, stageH, forbidden } = m;
      const { w: dollW, h: dollH, edgePad, topClearance } = dollMetricsRef.current;
      const minX = edgePad;
      const maxX = Math.max(edgePad, stageW - dollW - edgePad);
      const minY = topClearance + 4;
      const maxY = Math.max(minY, stageH - dollH - edgePad);

      const zones: Array<{ x: number; y: number }> = [];

      // Top side corridor across the upper edge of the New Prompt window
      const topMaxY = forbidden.top - dollH - 8;
      if (topMaxY >= minY) {
        const ty = THREE.MathUtils.clamp(topClearance + 8, minY, topMaxY);
        zones.push({ x: THREE.MathUtils.clamp(stageW * 0.18 - dollW * 0.5, minX, maxX), y: ty });
        zones.push({ x: THREE.MathUtils.clamp(stageW * 0.5 - dollW * 0.5, minX, maxX), y: ty });
        zones.push({ x: THREE.MathUtils.clamp(stageW * 0.82 - dollW * 0.5, minX, maxX), y: ty });
      }

      // Left flank spots (next to sidebar)
      if (forbidden.left - dollW >= minX + 6) {
        const lx = THREE.MathUtils.lerp(minX, Math.max(minX, forbidden.left - dollW - 6), 0.35);
        zones.push({ x: lx, y: Math.min(maxY, Math.max(minY, stageH * 0.22)) });
        zones.push({ x: lx, y: Math.min(maxY, Math.max(minY, stageH * 0.52)) });
        zones.push({ x: lx, y: Math.min(maxY, Math.max(minY, stageH * 0.76)) });
      }

      // Right flank spots
      if (forbidden.right <= maxX - 6) {
        const rx = THREE.MathUtils.lerp(forbidden.right + 6, maxX, 0.55);
        zones.push({ x: rx, y: Math.min(maxY, Math.max(minY, stageH * 0.22)) });
        zones.push({ x: rx, y: Math.min(maxY, Math.max(minY, stageH * 0.52)) });
        zones.push({ x: rx, y: Math.min(maxY, Math.max(minY, stageH * 0.76)) });
      }

      // Open corridor below the text box
      if (forbidden.bottom <= maxY - 6) {
        const by = THREE.MathUtils.clamp(forbidden.bottom + 20, forbidden.bottom + 4, maxY);
        zones.push({ x: THREE.MathUtils.clamp(stageW * 0.25 - dollW * 0.5, minX, maxX), y: by });
        zones.push({ x: THREE.MathUtils.clamp(stageW * 0.5 - dollW * 0.5, minX, maxX), y: by });
        zones.push({ x: THREE.MathUtils.clamp(stageW * 0.75 - dollW * 0.5, minX, maxX), y: by });
      }

      if (zones.length === 0) return [];

      // Prefer a spot at least 110–140px away so roaming feels purposeful
      const minRoamDist = dollMetricsRef.current.compact ? 90 : 140;
      const farZones = zones.filter((z) => Math.hypot(z.x - curX, z.y - curY) > minRoamDist);
      const pool = farZones.length > 0 ? farZones : zones;
      const rawTarget = pool[Math.floor(Math.random() * pool.length)];
      const target = resolveSafePosition(rawTarget.x, rawTarget.y);

      // If crossing horizontally through the PromptBox band, route smoothly over the top or underneath
      const crossingSides =
        (curX + dollW <= forbidden.left + 8 && target.x >= forbidden.right - 8) ||
        (curX >= forbidden.right - 8 && target.x + dollW <= forbidden.left + 8);
      const inBoxBand =
        (curY + dollH > forbidden.top && curY < forbidden.bottom) ||
        (target.y + dollH > forbidden.top && target.y < forbidden.bottom);

      if (crossingSides && inBoxBand) {
        const canGoTop = topMaxY >= minY;
        const canGoBottom = forbidden.bottom <= maxY;
        const preferTop =
          canGoTop &&
          (!canGoBottom || Math.abs(curY - topMaxY) <= Math.abs(curY - forbidden.bottom));

        if (preferTop) {
          const overY = THREE.MathUtils.clamp(topClearance + 8, minY, topMaxY);
          return [
            { x: curX, y: overY },
            { x: target.x, y: overY },
            target,
          ];
        }
        if (canGoBottom) {
          const underY = THREE.MathUtils.clamp(forbidden.bottom + 14, forbidden.bottom, maxY);
          return [
            { x: curX, y: underY },
            { x: target.x, y: underY },
            target,
          ];
        }
      }

      return [target];
    },
    [getStageMetrics, resolveSafePosition]
  );

  const applyAnchorTransform = useCallback(
    (x: number, y: number) => {
      const el = dollAnchorRef.current;
      if (el) {
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      }
      const m = getStageMetrics();
      if (m) {
        const { w: dollW } = dollMetricsRef.current;
        const nextSide: 'right' | 'left' =
          x + dollW * 0.5 > m.stageW * 0.52 ? 'left' : 'right';
        if (nextSide !== bubbleSideRef.current) {
          bubbleSideRef.current = nextSide;
          setBubbleSide(nextSide);
        }
      }
    },
    [getStageMetrics]
  );

  // Sync responsive doll size on window resize and keep position safely bounded
  useEffect(() => {
    const syncResponsiveAndPlace = () => {
      const next = getResponsiveDollMetrics(window.innerWidth);
      const prev = dollMetricsRef.current;
      if (
        next.w !== prev.w ||
        next.h !== prev.h ||
        next.edgePad !== prev.edgePad ||
        next.topClearance !== prev.topClearance ||
        next.bubbleW !== prev.bubbleW ||
        next.compact !== prev.compact
      ) {
        dollMetricsRef.current = next;
        setDollMetrics(next);
      }

      const m = getStageMetrics();
      if (!m) return;
      const loc = locRef.current;
      if (!loc.initialized) {
        const startX = next.edgePad + (next.compact ? 4 : 8);
        const startY = next.topClearance + (next.compact ? 4 : 6);
        const safe = resolveSafePosition(startX, startY);
        loc.x = safe.x;
        loc.y = safe.y;
        loc.initialized = true;
        applyAnchorTransform(safe.x, safe.y);
        setPositionReady(true);
      } else if (!loc.dragging) {
        const safe = resolveSafePosition(loc.x, loc.y);
        loc.x = safe.x;
        loc.y = safe.y;
        applyAnchorTransform(safe.x, safe.y);
      }
    };

    const raf = window.requestAnimationFrame(syncResponsiveAndPlace);
    const ro = new ResizeObserver(() => syncResponsiveAndPlace());
    if (stageRef.current) ro.observe(stageRef.current);
    if (promptBoxRef.current) ro.observe(promptBoxRef.current);
    window.addEventListener('resize', syncResponsiveAndPlace, { passive: true });
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', syncResponsiveAndPlace);
    };
  }, [stageRef, promptBoxRef, getStageMetrics, resolveSafePosition, applyAnchorTransform]);

  // Bubble hide-out -> pop-in speech controller (prevents flicker & creates crisp bubble pop!)
  const speak = useCallback(
    (
      nextText: string,
      reaction?: ReactionMode,
      duration = 2.1,
      autoHideAfterMs = 5200
    ) => {
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (bubbleHideTimerRef.current) window.clearTimeout(bubbleHideTimerRef.current);

      const st = animStateRef.current;
      st.talkUntil = st.elapsed + 1.5;
      if (reaction) {
        st.reaction = reaction;
        st.reactionStart = st.elapsed;
        st.reactionDuration = duration;
      }

      // First hide the current bubble cleanly, then pop the new bubble in
      setBubble((prev) => ({ ...prev, visible: false }));

      bubbleTimerRef.current = window.setTimeout(() => {
        setBubble((prev) => ({
          visible: true,
          text: nextText,
          key: prev.key + 1,
        }));

        if (autoHideAfterMs > 0) {
          bubbleHideTimerRef.current = window.setTimeout(() => {
            setBubble((curr) => ({ ...curr, visible: false }));
          }, autoHideAfterMs);
        }
      }, 240);
    },
    []
  );

  // Initial arrival bubble pop-in synchronized with the arrival wave!
  useEffect(() => {
    const arriveTimer = window.setTimeout(() => {
      setBubble({
        visible: true,
        text: getArrivalGreeting(),
        key: 1,
      });
      bubbleHideTimerRef.current = window.setTimeout(() => {
        setBubble((curr) => ({ ...curr, visible: false }));
      }, 5400);
    }, 320);

    return () => {
      window.clearTimeout(arriveTimer);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (bubbleHideTimerRef.current) window.clearTimeout(bubbleHideTimerRef.current);
    };
  }, []);

  // Sync props into ref without recreating WebGL
  useEffect(() => {
    animStateRef.current.promptFocused = promptFocused;
  }, [promptFocused]);

  useEffect(() => {
    animStateRef.current.hasText = inputLength > 0;
  }, [inputLength]);

  useEffect(() => {
    animStateRef.current.isBusy = isBusy;
  }, [isBusy]);

  useEffect(() => {
    animStateRef.current.reducedMotion = reducedMotion;
  }, [reducedMotion]);

  // React when generation starts
  useEffect(() => {
    if (!isBusy) return;
    const pick = BUSY_MESSAGES[Math.floor(Math.random() * BUSY_MESSAGES.length)];
    speak(pick, 'thinking', 4.5, 0);
  }, [isBusy, speak]);

  // React when focusing prompt box
  useEffect(() => {
    if (isBusy) return;
    if (promptFocused && inputLength === 0) {
      const pick = FOCUSED_MESSAGES[Math.floor(Math.random() * FOCUSED_MESSAGES.length)];
      speak(pick, 'nod', 1.3, 4600);
    }
  }, [promptFocused, isBusy, inputLength, speak]);

  // React as user types
  useEffect(() => {
    if (isBusy) return;
    const bucket = inputLength === 0 ? 0 : inputLength < 36 ? 1 : inputLength < 110 ? 2 : 3;
    if (bucket > 0 && bucket !== typingBucketRef.current) {
      typingBucketRef.current = bucket;
      const line = TYPING_MESSAGES[(bucket - 1) % TYPING_MESSAGES.length];
      speak(line, 'nod', 1.2, 4600);
    } else if (bucket === 0 && typingBucketRef.current > 0) {
      typingBucketRef.current = 0;
    }
  }, [inputLength, isBusy, speak]);

  // Ambient dynamic speech cycle with clean hide-out pause between bubbles
  useEffect(() => {
    if (isBusy) return;
    const interval = window.setInterval(() => {
      if (document.hidden) return;
      if (animStateRef.current.hasText || animStateRef.current.hovered || locRef.current.dragging) {
        return;
      }
      const next = IDLE_MESSAGES[idleIndexRef.current % IDLE_MESSAGES.length];
      idleIndexRef.current += 1;
      const shouldWave = idleIndexRef.current % 3 === 0;
      speak(next, shouldWave ? 'wave' : 'nod', shouldWave ? 2.2 : 1.2, 5000);
    }, 7400);

    return () => window.clearInterval(interval);
  }, [isBusy, speak]);

  const triggerClickGreeting = useCallback(() => {
    const idx = clickIndexRef.current;
    clickIndexRef.current = (idx + 1) % CLICK_MESSAGES.length;
    const reaction: ReactionMode = idx % 2 === 0 ? 'double-wave' : 'wave';
    const st = animStateRef.current;
    st.happySquintUntil = st.elapsed + 0.9;
    speak(CLICK_MESSAGES[idx], reaction, 2.3, 5000);
  }, [speak]);

  // Pointer drag & click handlers on the doll
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const loc = locRef.current;
    loc.dragging = true;
    loc.dragPointerId = e.pointerId;
    loc.dragStartClientX = e.clientX;
    loc.dragStartClientY = e.clientY;
    loc.dragOriginX = loc.x;
    loc.dragOriginY = loc.y;
    loc.dragMoved = false;
    loc.waypoints = [];
    setIsDraggingUI(true);
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const loc = locRef.current;
      if (!loc.dragging || loc.dragPointerId !== e.pointerId) return;

      const dx = e.clientX - loc.dragStartClientX;
      const dy = e.clientY - loc.dragStartClientY;
      if (!loc.dragMoved && Math.hypot(dx, dy) > 6) {
        loc.dragMoved = true;
      }

      if (loc.dragMoved) {
        const safe = resolveSafePosition(loc.dragOriginX + dx, loc.dragOriginY + dy);
        loc.facingDir = THREE.MathUtils.clamp((safe.x - loc.x) * 0.08, -1, 1);
        loc.x = safe.x;
        loc.y = safe.y;
        applyAnchorTransform(safe.x, safe.y);
      }
    },
    [resolveSafePosition, applyAnchorTransform]
  );

  const finishDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const loc = locRef.current;
      if (!loc.dragging || loc.dragPointerId !== e.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }

      const moved = loc.dragMoved;
      loc.dragging = false;
      loc.dragPointerId = null;
      loc.dragMoved = false;
      loc.roamCooldown = moved ? 14.0 : 8.5;
      setIsDraggingUI(false);

      if (moved) {
        const idx = dropIndexRef.current;
        dropIndexRef.current = (idx + 1) % DRAG_DROP_MESSAGES.length;
        speak(DRAG_DROP_MESSAGES[idx], 'wave', 1.8, 4200);
      } else {
        triggerClickGreeting();
      }
    },
    [speak, triggerClickGreeting]
  );

  const handleDollPointerEnter = useCallback(() => {
    setIsHovered(true);
    const st = animStateRef.current;
    st.hovered = true;
    if (st.reaction === 'idle' && !st.isBusy) {
      st.reaction = 'wave';
      st.reactionStart = st.elapsed;
      st.reactionDuration = 1.8;
    }
  }, []);

  const handleDollPointerLeave = useCallback(() => {
    setIsHovered(false);
    animStateRef.current.hovered = false;
  }, []);

  // Track subtle mouse gaze relative to the doll's live position
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const mount = canvasMountRef.current;
      if (!mount) return;
      const rect = mount.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.42;
      const nx = THREE.MathUtils.clamp((e.clientX - cx) / (window.innerWidth * 0.42), -1, 1);
      const ny = THREE.MathUtils.clamp((e.clientY - cy) / (window.innerHeight * 0.42), -1, 1);
      animStateRef.current.pointerX = nx;
      animStateRef.current.pointerY = ny;
    };

    const onWindowLeave = () => {
      animStateRef.current.pointerX = 0;
      animStateRef.current.pointerY = 0;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('blur', onWindowLeave);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('blur', onWindowLeave);
    };
  }, []);

  // Keep roaming callbacks in a ref so the WebGL lifecycle effect mounts strictly ONCE
  const roamFnsRef = useRef({
    pickNextRoamPath,
    resolveSafePosition,
    applyAnchorTransform,
  });
  roamFnsRef.current = {
    pickNextRoamPath,
    resolveSafePosition,
    applyAnchorTransform,
  };

  // Dedicated isolated WebGL lifecycle (with graceful 2D Canvas fallback if WebGL is blocked)
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const initialW = Math.max(48, mount.clientWidth || dollMetricsRef.current.w);
    const initialH = Math.max(48, mount.clientHeight || dollMetricsRef.current.h);

    // Create ONE canvas and check WebGL availability BEFORE constructing THREE.WebGLRenderer
    // (never calls WEBGL_lose_context, preventing Chromium context-loss blocking!)
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';

    const glAttribs: WebGLContextAttributes = {
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    };

    let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
    try {
      gl =
        (canvas.getContext('webgl2', glAttribs) as WebGL2RenderingContext | null) ??
        (canvas.getContext('webgl', glAttribs) as WebGLRenderingContext | null);
    } catch {
      gl = null;
    }

    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let camera: THREE.PerspectiveCamera | null = null;
    let rig: PlushDollRig | null = null;
    let textures: ReturnType<typeof createDollTextures> | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    let isSoftwareGl = false;
    let contextLost = false;

    let fallbackCanvas: HTMLCanvasElement | null = null;
    let fallbackCtx: CanvasRenderingContext2D | null = null;
    let fallbackW = initialW;
    let fallbackH = initialH;

    if (gl && !gl.isContextLost()) {
      isSoftwareGl = inspectIsSoftwareGl(gl);
      try {
        renderer = new THREE.WebGLRenderer({
          canvas,
          context: gl,
          antialias: !isSoftwareGl,
          alpha: true,
          powerPreference: 'high-performance',
        });
      } catch {
        renderer = null;
      }
    }

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };

    if (renderer) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.96;
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(initialW, initialH, false);
      canvas.addEventListener('webglcontextlost', onContextLost, false);
      canvas.addEventListener('webglcontextrestored', onContextRestored, false);
      mount.appendChild(canvas);

      scene = new THREE.Scene();

      // Procedural studio reflection environment
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      roomEnv.dispose();
      pmremGenerator.dispose();

      camera = new THREE.PerspectiveCamera(29, initialW / initialH, 0.1, 20);
      camera.position.set(0, 1.04, 4.95);
      camera.lookAt(0, 0.97, 0);

      // High-contrast sculpted 3-point studio lighting so 3D form & shading shift dramatically as the doll moves
      const hemiLight = new THREE.HemisphereLight(0xf3f6ff, 0x523926, 0.46);
      hemiLight.position.set(0, 6, 0);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xfff0d9, 2.15);
      keyLight.position.set(3.2, 3.6, 2.4);
      if (!isSoftwareGl) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 12;
        keyLight.shadow.camera.left = -2.0;
        keyLight.shadow.camera.right = 2.0;
        keyLight.shadow.camera.top = 2.5;
        keyLight.shadow.camera.bottom = -1.5;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.02;
      }
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight(0xcbd8f5, 0.2);
      fillLight.position.set(-3.2, 1.2, 2.0);
      scene.add(fillLight);

      const rimLight = new THREE.DirectionalLight(0xf6d8b0, 1.05);
      rimLight.position.set(-2.2, 2.8, -3.0);
      scene.add(rimLight);

      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      textures = createDollTextures(maxAniso);
      rig = buildPlushDoll(textures, isSoftwareGl);
      scene.add(rig.root);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
    } else {
      // Seamless 2D Canvas plush fallback (zero WebGL errors!)
      fallbackCanvas = document.createElement('canvas');
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      fallbackCanvas.width = Math.round(initialW * dpr);
      fallbackCanvas.height = Math.round(initialH * dpr);
      fallbackCanvas.style.width = '100%';
      fallbackCanvas.style.height = '100%';
      fallbackCanvas.style.display = 'block';
      fallbackCtx = fallbackCanvas.getContext('2d');
      if (fallbackCtx) {
        fallbackCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      mount.appendChild(fallbackCanvas);
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(48, Math.round(entry.contentRect.width));
      const h = Math.max(48, Math.round(entry.contentRect.height));
      if (renderer && camera) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      } else if (fallbackCanvas && fallbackCtx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        fallbackW = w;
        fallbackH = h;
        fallbackCanvas.width = Math.round(w * dpr);
        fallbackCanvas.height = Math.round(h * dpr);
        fallbackCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    });
    resizeObserver.observe(mount);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();

    const fallbackState = {
      hopY: 0,
      headYaw: 0,
      headPitch: 0,
      headRoll: 0,
      leftArmZ: -0.24,
      rightArmZ: 0.24,
      footSwing: 0,
      eyeScaleY: 1,
      smileScaleX: 1,
      smileScaleY: 1,
    };

    function afterDraw(cb: () => void) {
      if (!renderer || contextLost) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const ctxGl = renderer.getContext() as WebGL2RenderingContext;
      const sync = ctxGl.fenceSync?.(ctxGl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      ctxGl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync ? ctxGl.getSyncParameter(sync, ctxGl.SYNC_STATUS) : ctxGl.SIGNALED;
        if (state === ctxGl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) ctxGl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function stepRoaming(dt: number) {
      const loc = locRef.current;
      const st = animStateRef.current;
      const fns = roamFnsRef.current;

      if (!loc.initialized || loc.dragging || st.reducedMotion) {
        loc.walkSpeed = THREE.MathUtils.damp(loc.walkSpeed, 0, 10, dt);
        return;
      }

      if (st.hovered || st.isBusy) {
        loc.walkSpeed = THREE.MathUtils.damp(loc.walkSpeed, 0, 10, dt);
        return;
      }

      if (loc.waypoints.length === 0) {
        loc.walkSpeed = THREE.MathUtils.damp(loc.walkSpeed, 0, 10, dt);
        loc.roamCooldown -= dt;
        if (loc.roamCooldown <= 0) {
          loc.waypoints = fns.pickNextRoamPath(loc.x, loc.y);
          loc.roamCooldown = 9.5 + Math.random() * 5.0;
        }
        return;
      }

      const wp = loc.waypoints[0];
      const dx = wp.x - loc.x;
      const dy = wp.y - loc.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 4) {
        loc.waypoints.shift();
        if (loc.waypoints.length === 0) {
          loc.walkSpeed = 0;
          if (st.reaction === 'idle') {
            st.reaction = 'nod';
            st.reactionStart = st.elapsed;
            st.reactionDuration = 0.9;
          }
        }
        return;
      }

      const speed = Math.min(82, Math.max(26, dist * 1.35));
      const step = Math.min(dist, speed * dt);
      const nextRawX = loc.x + (dx / dist) * step;
      const nextRawY = loc.y + (dy / dist) * step;
      const safe = fns.resolveSafePosition(nextRawX, nextRawY);

      loc.facingDir = THREE.MathUtils.damp(
        loc.facingDir,
        THREE.MathUtils.clamp(dx / Math.max(30, dist), -1, 1),
        6,
        dt
      );
      loc.walkSpeed = THREE.MathUtils.damp(loc.walkSpeed, speed / 82, 8, dt);
      loc.x = safe.x;
      loc.y = safe.y;
      fns.applyAnchorTransform(safe.x, safe.y);
    }

    function stepAnimation(dt: number) {
      const st = animStateRef.current;
      const loc = locRef.current;
      st.elapsed += dt;
      const t = st.elapsed;

      stepRoaming(dt);

      if (
        st.reaction !== 'idle' &&
        !st.isBusy &&
        t - st.reactionStart > st.reactionDuration
      ) {
        st.reaction = 'idle';
      }

      const motionScale = st.reducedMotion ? 0.15 : 1.0;
      const walkAmt = loc.walkSpeed * motionScale;

      // --- 1. Breathing, Walking Bounce, Drag Lift & Happy Hops ---
      const breath = Math.sin(t * 2.15) * 0.014 * motionScale;
      let hopY = 0;
      let squashY = 1 + breath;
      let squashXZ = 1 - breath * 0.55;

      const reactionElapsed = t - st.reactionStart;
      if (loc.dragging) {
        hopY = 0.13 * motionScale;
        squashY = 1.04;
        squashXZ = 0.97;
      } else if (walkAmt > 0.05) {
        hopY = Math.abs(Math.sin(t * 8.4)) * 0.055 * walkAmt;
      } else if (st.reaction === 'double-wave' && reactionElapsed >= 0 && reactionElapsed < 0.72) {
        const p = reactionElapsed / 0.72;
        hopY = Math.sin(p * Math.PI) * 0.13 * motionScale;
        squashY += Math.sin(p * Math.PI * 2) * 0.04 * motionScale;
        squashXZ -= Math.sin(p * Math.PI * 2) * 0.025 * motionScale;
      } else if (st.reaction === 'wave' && reactionElapsed >= 0 && reactionElapsed < 0.45) {
        const p = reactionElapsed / 0.45;
        hopY = Math.sin(p * Math.PI) * 0.045 * motionScale;
      } else if (st.isBusy) {
        hopY = Math.abs(Math.sin(t * 4.4)) * 0.04 * motionScale;
      }

      // --- 2. Head Look-At, Curious Tilts & Friendly Nods ---
      let targetHeadYaw =
        walkAmt > 0.15
          ? loc.facingDir * 0.28 + st.pointerX * 0.14
          : st.pointerX * 0.34 * motionScale;
      let targetHeadPitch = st.pointerY * 0.17 * motionScale;
      let targetHeadRoll = Math.sin(t * 1.1) * 0.03 * motionScale;

      if (walkAmt > 0.1) {
        targetHeadRoll += Math.sin(t * 8.4) * 0.065 * walkAmt;
      }
      if (st.hovered && !loc.dragging) {
        targetHeadRoll -= 0.09 * motionScale;
        targetHeadPitch -= 0.04 * motionScale;
      }
      if (st.promptFocused) {
        targetHeadPitch += 0.08 * motionScale;
      }
      if (st.reaction === 'wave' && reactionElapsed >= 0) {
        targetHeadRoll -= (0.12 + Math.sin(t * 5.2) * 0.045) * motionScale;
        targetHeadPitch -= 0.04 * motionScale;
      } else if (st.reaction === 'double-wave' && reactionElapsed >= 0) {
        targetHeadRoll += Math.sin(t * 9.5) * 0.12 * motionScale;
        targetHeadPitch -= 0.06 * motionScale;
      } else if (st.reaction === 'nod' && reactionElapsed >= 0) {
        targetHeadPitch += Math.sin(reactionElapsed * 11.5) * 0.11 * motionScale;
      } else if (st.isBusy) {
        targetHeadRoll += Math.sin(t * 3.8) * 0.11 * motionScale;
        targetHeadYaw += Math.sin(t * 2.2) * 0.14 * motionScale;
      }

      // --- 3. Articulated Waving Arms ---
      let targetRightZ = 0.24 + Math.sin(t * 1.9) * 0.032 * motionScale;
      let targetRightX = Math.sin(t * 1.4) * 0.025 * motionScale;
      let targetLeftZ = -0.24 - Math.sin(t * 1.9 + 0.6) * 0.032 * motionScale;
      let targetLeftX = -Math.sin(t * 1.4) * 0.025 * motionScale;

      if (loc.dragging) {
        targetRightZ = 0.95 + Math.sin(t * 10) * 0.12;
        targetLeftZ = -0.95 - Math.sin(t * 10) * 0.12;
      } else if (st.reaction === 'wave' && reactionElapsed >= 0) {
        const waveEnv =
          Math.min(1, reactionElapsed / 0.28) *
          Math.min(1, Math.max(0, (st.reactionDuration - reactionElapsed) / 0.35));
        const waveSwing = Math.sin(reactionElapsed * 11.8) * 0.36;
        targetRightZ = 0.24 + (2.08 + waveSwing) * waveEnv * motionScale;
        targetRightX = 0.26 * waveEnv * motionScale;
        targetLeftZ = -0.24 - 0.18 * waveEnv * motionScale;
      } else if (st.reaction === 'double-wave' && reactionElapsed >= 0) {
        const waveEnv =
          Math.min(1, reactionElapsed / 0.24) *
          Math.min(1, Math.max(0, (st.reactionDuration - reactionElapsed) / 0.35));
        const swingR = Math.sin(reactionElapsed * 13.0) * 0.34;
        const swingL = Math.sin(reactionElapsed * 13.0 + Math.PI * 0.85) * 0.34;
        targetRightZ = 0.24 + (2.1 + swingR) * waveEnv * motionScale;
        targetRightX = 0.24 * waveEnv * motionScale;
        targetLeftZ = -0.24 - (2.02 + swingL) * waveEnv * motionScale;
        targetLeftX = 0.24 * waveEnv * motionScale;
      } else if (st.isBusy) {
        targetRightZ = 0.68 + Math.sin(t * 7.2) * 0.24 * motionScale;
        targetRightX = -0.32 * motionScale;
        targetLeftZ = -0.68 + Math.sin(t * 7.2) * 0.24 * motionScale;
        targetLeftX = -0.32 * motionScale;
      } else if (walkAmt > 0.1) {
        targetRightX = Math.sin(t * 8.4) * 0.32 * walkAmt;
        targetLeftX = -Math.sin(t * 8.4) * 0.32 * walkAmt;
        targetRightZ = 0.32;
        targetLeftZ = -0.32;
      } else if (st.hovered) {
        targetRightZ = 0.62 + Math.sin(t * 4.5) * 0.12 * motionScale;
        targetRightX = -0.18 * motionScale;
      }

      let footSwing = 0;
      if (loc.dragging) {
        footSwing = Math.sin(t * 14) * 0.26;
      } else if (walkAmt > 0.08) {
        footSwing = Math.sin(t * 8.4) * 0.34 * walkAmt;
      } else if (hopY > 0.02) {
        footSwing = Math.sin(t * 16) * 0.18;
      }

      // --- 4. Natural Blinking & Happy Eye Squint ---
      st.blinkTimer -= dt;
      if (st.blinkTimer <= 0 && st.blinkProgress <= 0) {
        st.blinkProgress = 1.0;
        st.blinkTimer = 2.6 + Math.random() * 2.8;
      }
      if (st.blinkProgress > 0) {
        st.blinkProgress = Math.max(0, st.blinkProgress - dt * 6.8);
      }

      let eyeScaleY = 1.0;
      if (st.blinkProgress > 0) {
        const b = Math.sin(st.blinkProgress * Math.PI);
        eyeScaleY = 1.0 - b * 0.88;
      } else if (t < st.happySquintUntil) {
        eyeScaleY = 0.62;
      }
      const eyeScaleX = eyeScaleY < 0.7 ? 1.12 : 1.0;

      const isTalking = t < st.talkUntil;
      const smileTargetY = isTalking
        ? 1.0 + Math.abs(Math.sin(t * 14)) * 0.24 * motionScale
        : 1.0;
      const smileTargetX = t < st.happySquintUntil ? 1.16 : isTalking ? 1.06 : 1.0;

      if (rig) {
        rig.bodyBounceGroup.position.y = THREE.MathUtils.damp(
          rig.bodyBounceGroup.position.y,
          hopY,
          14,
          dt
        );
        rig.bodyBounceGroup.scale.set(
          THREE.MathUtils.damp(rig.bodyBounceGroup.scale.x, squashXZ, 12, dt),
          THREE.MathUtils.damp(rig.bodyBounceGroup.scale.y, squashY, 12, dt),
          THREE.MathUtils.damp(rig.bodyBounceGroup.scale.z, squashXZ, 12, dt)
        );
        const shadowScale = Math.max(0.65, 1 - hopY * 1.15);
        rig.contactShadowMesh.scale.set(shadowScale, 1, shadowScale);

        rig.headPivot.rotation.y = THREE.MathUtils.damp(
          rig.headPivot.rotation.y,
          targetHeadYaw,
          7.5,
          dt
        );
        rig.headPivot.rotation.x = THREE.MathUtils.damp(
          rig.headPivot.rotation.x,
          targetHeadPitch,
          7.5,
          dt
        );
        rig.headPivot.rotation.z = THREE.MathUtils.damp(
          rig.headPivot.rotation.z,
          targetHeadRoll,
          7.5,
          dt
        );

        const targetTorsoYaw =
          walkAmt > 0.1
            ? loc.facingDir * 0.22
            : st.pointerX * 0.11 * motionScale + Math.sin(t * 0.85) * 0.03 * motionScale;
        const targetTorsoRoll =
          walkAmt > 0.1
            ? Math.sin(t * 8.4) * 0.085 * walkAmt
            : -targetHeadRoll * 0.28;
        const targetTorsoPitch = st.promptFocused ? 0.05 * motionScale : 0;

        rig.torsoGroup.rotation.y = THREE.MathUtils.damp(
          rig.torsoGroup.rotation.y,
          targetTorsoYaw,
          5.5,
          dt
        );
        rig.torsoGroup.rotation.z = THREE.MathUtils.damp(
          rig.torsoGroup.rotation.z,
          targetTorsoRoll,
          6.5,
          dt
        );
        rig.torsoGroup.rotation.x = THREE.MathUtils.damp(
          rig.torsoGroup.rotation.x,
          targetTorsoPitch,
          5.5,
          dt
        );

        rig.rightArmPivot.rotation.z = THREE.MathUtils.damp(
          rig.rightArmPivot.rotation.z,
          targetRightZ,
          11.5,
          dt
        );
        rig.rightArmPivot.rotation.x = THREE.MathUtils.damp(
          rig.rightArmPivot.rotation.x,
          targetRightX,
          10.0,
          dt
        );
        rig.leftArmPivot.rotation.z = THREE.MathUtils.damp(
          rig.leftArmPivot.rotation.z,
          targetLeftZ,
          11.5,
          dt
        );
        rig.leftArmPivot.rotation.x = THREE.MathUtils.damp(
          rig.leftArmPivot.rotation.x,
          targetLeftX,
          10.0,
          dt
        );

        rig.leftLegPivot.rotation.x = THREE.MathUtils.damp(
          rig.leftLegPivot.rotation.x,
          footSwing,
          12,
          dt
        );
        rig.rightLegPivot.rotation.x = THREE.MathUtils.damp(
          rig.rightLegPivot.rotation.x,
          -footSwing,
          12,
          dt
        );

        rig.leftEyePivot.scale.y = THREE.MathUtils.damp(rig.leftEyePivot.scale.y, eyeScaleY, 24, dt);
        rig.rightEyePivot.scale.y = THREE.MathUtils.damp(rig.rightEyePivot.scale.y, eyeScaleY, 24, dt);
        rig.leftEyePivot.scale.x = THREE.MathUtils.damp(rig.leftEyePivot.scale.x, eyeScaleX, 18, dt);
        rig.rightEyePivot.scale.x = THREE.MathUtils.damp(rig.rightEyePivot.scale.x, eyeScaleX, 18, dt);

        rig.smileMesh.scale.y = THREE.MathUtils.damp(rig.smileMesh.scale.y, smileTargetY, 18, dt);
        rig.smileMesh.scale.x = THREE.MathUtils.damp(rig.smileMesh.scale.x, smileTargetX, 14, dt);
      } else {
        fallbackState.hopY = THREE.MathUtils.damp(fallbackState.hopY, hopY, 14, dt);
        fallbackState.headYaw = THREE.MathUtils.damp(fallbackState.headYaw, targetHeadYaw, 7.5, dt);
        fallbackState.headPitch = THREE.MathUtils.damp(fallbackState.headPitch, targetHeadPitch, 7.5, dt);
        fallbackState.headRoll = THREE.MathUtils.damp(fallbackState.headRoll, targetHeadRoll, 7.5, dt);
        fallbackState.leftArmZ = THREE.MathUtils.damp(fallbackState.leftArmZ, targetLeftZ, 11.5, dt);
        fallbackState.rightArmZ = THREE.MathUtils.damp(fallbackState.rightArmZ, targetRightZ, 11.5, dt);
        fallbackState.footSwing = THREE.MathUtils.damp(fallbackState.footSwing, footSwing, 12, dt);
        fallbackState.eyeScaleY = THREE.MathUtils.damp(fallbackState.eyeScaleY, eyeScaleY, 24, dt);
        fallbackState.smileScaleX = THREE.MathUtils.damp(fallbackState.smileScaleX, smileTargetX, 14, dt);
        fallbackState.smileScaleY = THREE.MathUtils.damp(fallbackState.smileScaleY, smileTargetY, 18, dt);
      }
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      stepAnimation(dt);

      if (renderer && scene && camera) {
        if (!contextLost) {
          renderer.render(scene, camera);
        }
        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = window.requestAnimationFrame(tick);
        }
      } else if (fallbackCtx) {
        render2DPlushFallback(fallbackCtx, fallbackW, fallbackH, fallbackState);
        frameId = window.requestAnimationFrame(tick);
      }
    }

    frameId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      rig?.dispose();
      textures?.dispose();
      envTarget?.dispose();
      renderer?.dispose();
      if (canvas.parentNode === mount) {
        mount.removeChild(canvas);
      }
      if (fallbackCanvas && fallbackCanvas.parentNode === mount) {
        mount.removeChild(fallbackCanvas);
      }
    };
  }, []);

  const bubbleOrigin = bubbleSide === 'right' ? 'left center' : 'right center';

  return (
    <div
      aria-label="Interactive PromptForge companion stage"
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
    >
      {/* Responsive absolute doll anchor — adapts smoothly to viewport width */}
      <div
        ref={dollAnchorRef}
        style={{
          width: `${dollMetrics.w}px`,
          height: `${dollMetrics.h}px`,
          opacity: positionReady ? 1 : 0,
          transition: 'opacity 280ms ease-out',
        }}
        className="pointer-events-auto absolute left-0 top-0 select-none will-change-transform"
      >
        <div
          role="button"
          tabIndex={0}
          aria-label="PromptForge companion doll — click to wave or drag to move"
          title="Click to wave or drag to move"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onPointerEnter={handleDollPointerEnter}
          onPointerLeave={handleDollPointerLeave}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              triggerClickGreeting();
            }
          }}
          className={`h-full w-full touch-none rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
            isDraggingUI ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div ref={canvasMountRef} className="h-full w-full" />
        </div>

        {/* Independent absolute speech bubble with juicy bubble pop hide-out & show animation */}
        <div
          style={{ width: `${dollMetrics.bubbleW}px` }}
          className={`pointer-events-none absolute top-1 z-30 md:top-2 ${
            bubbleSide === 'right' ? 'left-[calc(100%+6px)] md:left-[calc(100%+8px)]' : 'right-[calc(100%+6px)] md:right-[calc(100%+8px)]'
          }`}
        >
          <AnimatePresence mode="wait">
            {bubble.visible && (
              <motion.div
                key={bubble.key}
                style={{ transformOrigin: bubbleOrigin }}
                initial={
                  reducedMotion
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        scale: 0.42,
                        y: 8,
                        x: bubbleSide === 'right' ? -10 : 10,
                      }
                }
                animate={
                  reducedMotion
                    ? { opacity: 1 }
                    : {
                        opacity: 1,
                        scale: 1,
                        y: 0,
                        x: 0,
                        transition: {
                          type: 'spring',
                          stiffness: 430,
                          damping: 22,
                          mass: 0.72,
                        },
                      }
                }
                exit={
                  reducedMotion
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        scale: 0.45,
                        y: 6,
                        x: bubbleSide === 'right' ? -8 : 8,
                        transition: {
                          duration: 0.2,
                          ease: [0.4, 0, 1, 1],
                        },
                      }
                }
                className="pointer-events-auto relative"
              >
                {/* Stepped comic/thought bubble trail dots toward the doll (static, no pulse!) */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-3.5 h-2 w-2 rounded-full border border-slate-900/[0.10] bg-[#ffffff] shadow-xs md:top-5 md:h-2.5 md:w-2.5 dark:border-white/[0.12] dark:bg-[#191a22] ${
                    bubbleSide === 'right' ? '-left-2.5 md:-left-3' : '-right-2.5 md:-right-3'
                  }`}
                />
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-5.5 h-1.5 w-1.5 rounded-full border border-slate-900/[0.10] bg-[#ffffff] md:top-7 dark:border-white/[0.12] dark:bg-[#191a22] ${
                    bubbleSide === 'right' ? '-left-4 md:-left-5' : '-right-4 md:-right-5'
                  }`}
                />

                <button
                  type="button"
                  onClick={() => {
                    triggerClickGreeting();
                    onFocusPrompt?.();
                  }}
                  aria-live="polite"
                  className={`block w-full text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c5cff]/70 ${
                    dollMetrics.compact
                      ? 'rounded-[15px] border px-2.5 py-1.5'
                      : 'rounded-[20px] border px-3.5 py-2.5'
                  } ${
                    isHovered
                      ? 'border-amber-500/35 bg-[#ffffff] text-slate-900 shadow-[0_12px_28px_rgba(15,23,42,0.11)] dark:border-amber-200/25 dark:bg-[#1e1f27] dark:text-white dark:shadow-[0_14px_32px_rgba(0,0,0,0.48)]'
                      : 'border-slate-900/[0.09] bg-[#ffffff]/[0.97] text-slate-800 shadow-[0_10px_24px_rgba(15,23,42,0.08)] dark:border-white/[0.11] dark:bg-[#181921]/[0.97] dark:text-white/90 dark:shadow-[0_12px_28px_rgba(0,0,0,0.45)]'
                  }`}
                >
                  <p
                    className={`font-medium tracking-[-0.01em] ${
                      dollMetrics.compact
                        ? 'text-[11px] leading-[1.35]'
                        : 'text-[12.5px] leading-[1.45] sm:text-[13px]'
                    }`}
                  >
                    {bubble.text}
                  </p>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};
