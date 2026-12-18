import React, { useEffect, useRef, useState } from 'react';

interface GradientBackgroundProps {
  boosted?: boolean;
  showTopBlueFlow?: boolean;
  hideSecondaryBlobs?: boolean;
  thinking?: boolean;
}

const GRID_SIZE = 28;
const BASE_RADIUS = 84;
const BULGE_AMPLITUDE = 34;
const CURVE_STEP = 6;

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface FieldParams {
  cx: number;
  cy: number;
  strength: number;
  motion: number;
  dirX: number;
  dirY: number;
  rAhead: number;
  rBack: number;
}

interface WarpSample {
  wx: number;
  wy: number;
  uSq: number;
  dirWeight: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgba(light: RGB, dark: RGB, darkT: number, alpha: number): string {
  const r = Math.round(lerp(light.r, dark.r, darkT));
  const g = Math.round(lerp(light.g, dark.g, darkT));
  const b = Math.round(lerp(light.b, dark.b, darkT));
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

const LIGHT_LINE: RGB = { r: 15, g: 23, b: 42 };
const DARK_LINE: RGB = { r: 255, g: 255, b: 255 };
const LIGHT_ACCENT: RGB = { r: 109, g: 74, b: 255 };
const DARK_ACCENT: RGB = { r: 156, g: 130, b: 255 };
const LIGHT_BLUE: RGB = { r: 59, g: 130, b: 246 };
const DARK_BLUE: RGB = { r: 56, g: 189, b: 248 };

/**
 * Directional C1-continuous velocity-warped field:
 * - At rest (motion -> 0): relaxes smoothly into a subtle, calm lens.
 * - While moving (motion -> 1): deforms into an asymmetric teardrop / bow-wave
 *   with heavy bulging + forward momentum push in the direction of cursor movement
 *   and a longer, tapered, lighter-weight trailing wake at leaving positions.
 * - Because radialPush and surgePush both scale by (1 - uSq)^2, displacement and
 *   its slope reach zero seamlessly on the boundary (zero kinks on grid lines).
 */
function sampleField(x: number, y: number, f: FieldParams): WarpSample {
  if (f.strength <= 0.001) {
    return { wx: x, wy: y, uSq: 2, dirWeight: 1 };
  }

  const dx = x - f.cx;
  const dy = y - f.cy;

  // Project onto cursor movement direction (along) and perpendicular axis (perp)
  const along = dx * f.dirX + dy * f.dirY;
  const perp = -dx * f.dirY + dy * f.dirX;

  // Asymmetric longitudinal reach: compact heavy front, extended tapering back wake
  const s = along >= 0 ? along / f.rAhead : along / f.rBack;

  // Taper perpendicular width along the trailing wake for a true teardrop silhouette
  const backRatio = along < 0 ? Math.min(1, -along / f.rBack) : 0;
  const rPerp = BASE_RADIUS * (1 + 0.1 * f.motion - 0.36 * f.motion * backRatio * backRatio);
  const p = perp / rPerp;

  const uSq = s * s + p * p;
  if (uSq >= 1) {
    return { wx: x, wy: y, uSq, dirWeight: 1 };
  }

  const dist = Math.hypot(dx, dy);
  const cosTheta = dist > 0.001 ? along / dist : 0;
  const frontBias = Math.max(0, cosTheta);
  const backBias = Math.max(0, -cosTheta);

  // Heavy hovering ahead in direction of motion, light trailing weight behind
  const dirWeight = 1 + f.motion * (0.85 * frontBias - 0.68 * backBias);
  const falloff = (1 - uSq) * (1 - uSq);
  const u = Math.sqrt(uSq);

  // Outward convex dome pop weighted heavily toward the moving edge
  const radialPush = f.strength * BULGE_AMPLITUDE * dirWeight * u * falloff;

  // Forward bow-wave surge along movement heading
  const surgePush = f.strength * f.motion * 17 * falloff * (0.28 + 0.92 * frontBias);

  const rx = dist > 0.001 ? (dx / dist) * radialPush : 0;
  const ry = dist > 0.001 ? (dy / dist) * radialPush : 0;

  return {
    wx: x + rx + f.dirX * surgePush,
    wy: y + ry + f.dirY * surgePush,
    uSq,
    dirWeight,
  };
}

export const GradientBackground: React.FC<GradientBackgroundProps> = ({
  boosted = false,
  showTopBlueFlow = true,
  hideSecondaryBlobs = false,
  thinking = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [wavesPaused, setWavesPaused] = useState(!showTopBlueFlow);

  useEffect(() => {
    if (showTopBlueFlow) {
      setWavesPaused(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setWavesPaused(true);
    }, 1450);
    return () => window.clearTimeout(timer);
  }, [showTopBlueFlow]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const prefersReducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const isReducedMotion = () =>
      prefersReducedQuery.matches ||
      document.documentElement.getAttribute('data-reduced-motion') === 'true';

    const readDarkMode = () => document.documentElement.classList.contains('dark');

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Pointer, velocity, and spring animation state (zero React re-renders!)
    let targetX = width * 0.5;
    let targetY = height * 0.5;
    let curX = targetX;
    let curY = targetY;
    let targetStrength = 0;
    let curStrength = 0;

    // Smoothed directional velocity + persistent heading for distortion & wake
    let velX = 0;
    let velY = 0;
    let dirX = 1;
    let dirY = 0;
    let motion = 0;

    // Smooth dark/light theme interpolation for the canvas grid
    let targetDark = readDarkMode() ? 1 : 0;
    let curDark = targetDark;

    let rafId = 0;
    let running = false;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      scheduleFrame();
    };

    const drawGrid = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const reduced = isReducedMotion();
      const activeStrength = reduced ? 0 : curStrength;
      const activeMotion = reduced ? 0 : motion;
      const baseAlpha = lerp(0.068, 0.052, curDark);

      const cols = Math.ceil(width / GRID_SIZE) + 1;
      const rows = Math.ceil(height / GRID_SIZE) + 1;

      const rAhead = BASE_RADIUS * (1 + 0.3 * activeMotion);
      const rBack = BASE_RADIUS * (1 + 0.85 * activeMotion);
      const maxReach = Math.max(rAhead, rBack) + 5;

      const field: FieldParams = {
        cx: curX,
        cy: curY,
        strength: activeStrength,
        motion: activeMotion,
        dirX,
        dirY,
        rAhead,
        rBack,
      };

      // 1. Asymmetric directional under-glow: heavy bow-wave ahead + soft trailing wake behind
      if (activeStrength > 0.01) {
        const frontX = curX + dirX * activeMotion * 20;
        const frontY = curY + dirY * activeMotion * 20;
        const wakeX = curX - dirX * activeMotion * 24;
        const wakeY = curY - dirY * activeMotion * 24;
        const outerR = BASE_RADIUS * (1.02 + 0.62 * activeMotion);

        const glow = ctx.createRadialGradient(frontX, frontY, 4, wakeX, wakeY, outerR);
        glow.addColorStop(
          0,
          lerpRgba(
            LIGHT_ACCENT,
            DARK_ACCENT,
            curDark,
            (0.14 + 0.075 * activeMotion) * activeStrength
          )
        );
        glow.addColorStop(
          0.38,
          lerpRgba(
            LIGHT_BLUE,
            DARK_BLUE,
            curDark,
            (0.07 + 0.025 * activeMotion) * activeStrength
          )
        );
        glow.addColorStop(
          0.72,
          lerpRgba(LIGHT_ACCENT, DARK_ACCENT, curDark, 0.024 * activeStrength)
        );
        glow.addColorStop(1, 'rgba(124,92,255,0)');

        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(wakeX, wakeY, outerR, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Base grid pass (straight lines outside field, smooth directional curves inside)
      ctx.lineWidth = 1;
      ctx.strokeStyle = lerpRgba(LIGHT_LINE, DARK_LINE, curDark, baseAlpha);
      ctx.beginPath();

      // Vertical lines
      for (let i = 0; i <= cols; i += 1) {
        const x = i * GRID_SIZE;
        const dxAbs = Math.abs(x - curX);

        if (activeStrength <= 0.005 || dxAbs >= maxReach) {
          ctx.moveTo(x + 0.5, 0);
          ctx.lineTo(x + 0.5, height);
        } else {
          const halfSpan = Math.sqrt(maxReach * maxReach - dxAbs * dxAbs);
          const yStart = Math.max(0, curY - halfSpan);
          const yEnd = Math.min(height, curY + halfSpan);

          if (yStart > 0) {
            ctx.moveTo(x + 0.5, 0);
            ctx.lineTo(x + 0.5, yStart);
          } else {
            const s0 = sampleField(x, 0, field);
            ctx.moveTo(s0.wx + 0.5, s0.wy);
          }

          for (let y = yStart; y <= yEnd; y += CURVE_STEP) {
            const s = sampleField(x, y, field);
            ctx.lineTo(s.wx + 0.5, s.wy);
          }
          const sEnd = sampleField(x, yEnd, field);
          ctx.lineTo(sEnd.wx + 0.5, sEnd.wy);

          if (yEnd < height) {
            ctx.lineTo(x + 0.5, height);
          }
        }
      }

      // Horizontal lines
      for (let j = 0; j <= rows; j += 1) {
        const y = j * GRID_SIZE;
        const dyAbs = Math.abs(y - curY);

        if (activeStrength <= 0.005 || dyAbs >= maxReach) {
          ctx.moveTo(0, y + 0.5);
          ctx.lineTo(width, y + 0.5);
        } else {
          const halfSpan = Math.sqrt(maxReach * maxReach - dyAbs * dyAbs);
          const xStart = Math.max(0, curX - halfSpan);
          const xEnd = Math.min(width, curX + halfSpan);

          if (xStart > 0) {
            ctx.moveTo(0, y + 0.5);
            ctx.lineTo(xStart, y + 0.5);
          } else {
            const s0 = sampleField(0, y, field);
            ctx.moveTo(s0.wx, s0.wy + 0.5);
          }

          for (let x = xStart; x <= xEnd; x += CURVE_STEP) {
            const s = sampleField(x, y, field);
            ctx.lineTo(s.wx, s.wy + 0.5);
          }
          const sEnd = sampleField(xEnd, y, field);
          ctx.lineTo(sEnd.wx, sEnd.wy + 0.5);

          if (xEnd < width) {
            ctx.lineTo(width, y + 0.5);
          }
        }
      }

      ctx.stroke();

      // 3. Illuminated asymmetric curves + weighted intersection nodes
      if (activeStrength > 0.01) {
        const frontX = curX + dirX * activeMotion * 21;
        const frontY = curY + dirY * activeMotion * 21;
        const wakeX = curX - dirX * activeMotion * 22;
        const wakeY = curY - dirY * activeMotion * 22;
        const gradOuterR = BASE_RADIUS * (0.96 + 0.62 * activeMotion);

        const lensGrad = ctx.createRadialGradient(frontX, frontY, 2, wakeX, wakeY, gradOuterR);
        lensGrad.addColorStop(
          0,
          lerpRgba(
            LIGHT_ACCENT,
            DARK_ACCENT,
            curDark,
            (0.46 + 0.16 * activeMotion) * activeStrength
          )
        );
        lensGrad.addColorStop(
          0.36,
          lerpRgba(
            LIGHT_BLUE,
            DARK_BLUE,
            curDark,
            (0.24 + 0.06 * activeMotion) * activeStrength
          )
        );
        lensGrad.addColorStop(
          0.72,
          lerpRgba(LIGHT_ACCENT, DARK_ACCENT, curDark, 0.075 * activeStrength)
        );
        lensGrad.addColorStop(1, 'rgba(124,92,255,0)');

        const minCol = Math.max(0, Math.floor((curX - maxReach) / GRID_SIZE));
        const maxCol = Math.min(cols, Math.ceil((curX + maxReach) / GRID_SIZE));
        const minRow = Math.max(0, Math.floor((curY - maxReach) / GRID_SIZE));
        const maxRow = Math.min(rows, Math.ceil((curY + maxReach) / GRID_SIZE));

        ctx.lineWidth = 1.25;
        ctx.strokeStyle = lensGrad;
        ctx.beginPath();

        for (let i = minCol; i <= maxCol; i += 1) {
          const x = i * GRID_SIZE;
          const dxAbs = Math.abs(x - curX);
          if (dxAbs >= maxReach) continue;
          const halfSpan = Math.sqrt(maxReach * maxReach - dxAbs * dxAbs);
          const yStart = Math.max(0, curY - halfSpan);
          const yEnd = Math.min(height, curY + halfSpan);

          const s0 = sampleField(x, yStart, field);
          ctx.moveTo(s0.wx + 0.5, s0.wy);
          for (let y = yStart + CURVE_STEP; y <= yEnd; y += CURVE_STEP) {
            const s = sampleField(x, y, field);
            ctx.lineTo(s.wx + 0.5, s.wy);
          }
          const sEnd = sampleField(x, yEnd, field);
          ctx.lineTo(sEnd.wx + 0.5, sEnd.wy);
        }

        for (let j = minRow; j <= maxRow; j += 1) {
          const y = j * GRID_SIZE;
          const dyAbs = Math.abs(y - curY);
          if (dyAbs >= maxReach) continue;
          const halfSpan = Math.sqrt(maxReach * maxReach - dyAbs * dyAbs);
          const xStart = Math.max(0, curX - halfSpan);
          const xEnd = Math.min(width, curX + halfSpan);

          const s0 = sampleField(xStart, y, field);
          ctx.moveTo(s0.wx, s0.wy + 0.5);
          for (let x = xStart + CURVE_STEP; x <= xEnd; x += CURVE_STEP) {
            const s = sampleField(x, y, field);
            ctx.lineTo(s.wx, s.wy + 0.5);
          }
          const sEnd = sampleField(xEnd, y, field);
          ctx.lineTo(sEnd.wx, sEnd.wy + 0.5);
        }

        ctx.stroke();

        // Extra crisp heavy-weight bow-wave stroke focused purely at the moving leading edge
        if (activeMotion > 0.08) {
          const bowCenterX = curX + dirX * (18 + 18 * activeMotion);
          const bowCenterY = curY + dirY * (18 + 18 * activeMotion);
          const bowRadius = BASE_RADIUS * (0.58 + 0.2 * activeMotion);
          const bowGrad = ctx.createRadialGradient(
            bowCenterX,
            bowCenterY,
            0,
            bowCenterX,
            bowCenterY,
            bowRadius
          );
          bowGrad.addColorStop(
            0,
            lerpRgba(LIGHT_ACCENT, DARK_ACCENT, curDark, 0.34 * activeMotion * activeStrength)
          );
          bowGrad.addColorStop(
            0.55,
            lerpRgba(LIGHT_BLUE, DARK_BLUE, curDark, 0.14 * activeMotion * activeStrength)
          );
          bowGrad.addColorStop(1, 'rgba(124,92,255,0)');

          ctx.lineWidth = 1.65;
          ctx.strokeStyle = bowGrad;
          ctx.stroke();
        }

        // Elevated intersection dots: bold & heavy in the direction of motion, faint & light in leaving wake
        for (let i = minCol; i <= maxCol; i += 1) {
          const x = i * GRID_SIZE;
          for (let j = minRow; j <= maxRow; j += 1) {
            const y = j * GRID_SIZE;
            const s = sampleField(x, y, field);
            if (s.uSq >= 0.92) continue;

            const normU = s.uSq / 0.92;
            const lift = (1 - normU) * (1 - normU);
            const weight = Math.max(0.26, s.dirWeight);

            const dotRadius = (0.85 + lift * 1.45 * weight) * (0.7 + 0.3 * activeStrength);
            const dotAlpha = Math.min(0.82, (0.11 + lift * 0.44 * weight) * activeStrength);

            ctx.fillStyle = lerpRgba(LIGHT_ACCENT, DARK_ACCENT, curDark, dotAlpha);
            ctx.beginPath();
            ctx.arc(s.wx + 0.5, s.wy + 0.5, dotRadius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    };

    const tick = () => {
      running = false;
      const reduced = isReducedMotion();

      if (reduced) {
        curStrength = 0;
        motion = 0;
        velX = 0;
        velY = 0;
        curDark = targetDark;
        drawGrid();
        return;
      }

      // Smooth spring follow for cursor position
      const stepX = (targetX - curX) * 0.19;
      const stepY = (targetY - curY) * 0.19;
      curX += stepX;
      curY += stepY;

      // Velocity smoothing: quick attack when moving, gentle elastic decay when slowing
      const rawSpeed = Math.hypot(stepX, stepY);
      const curSpeed = Math.hypot(velX, velY);
      const velBlend = rawSpeed > curSpeed ? 0.32 : 0.1;
      velX += (stepX - velX) * velBlend;
      velY += (stepY - velY) * velBlend;

      const speed = Math.hypot(velX, velY);
      const targetMotion = Math.min(1, speed / 14);
      const motionBlend = targetMotion > motion ? 0.28 : 0.095;
      motion += (targetMotion - motion) * motionBlend;

      // Smoothly steer heading vector when moving so direction shifts feel fluid, never snappy
      if (speed > 0.12) {
        const nx = velX / speed;
        const ny = velY / speed;
        const steer = Math.min(0.38, 0.14 + targetMotion * 0.24);
        const bx = dirX + (nx - dirX) * steer;
        const by = dirY + (ny - dirY) * steer;
        const bLen = Math.hypot(bx, by);
        if (bLen > 0.001) {
          dirX = bx / bLen;
          dirY = by / bLen;
        }
      }

      const darkStep = document.documentElement.classList.contains('pf-theme-transitioning')
        ? 0.085
        : 0.12;
      curStrength += (targetStrength - curStrength) * 0.13;
      curDark += (targetDark - curDark) * darkStep;

      drawGrid();

      const needsMore =
        Math.abs(targetX - curX) > 0.35 ||
        Math.abs(targetY - curY) > 0.35 ||
        motion > 0.005 ||
        speed > 0.05 ||
        Math.abs(targetStrength - curStrength) > 0.004 ||
        Math.abs(targetDark - curDark) > 0.004;

      if (needsMore) {
        scheduleFrame();
      } else {
        curX = targetX;
        curY = targetY;
        velX = 0;
        velY = 0;
        motion = 0;
        curStrength = targetStrength;
        curDark = targetDark;
        drawGrid();
      }
    };

    const scheduleFrame = () => {
      if (running) return;
      running = true;
      rafId = window.requestAnimationFrame(tick);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      targetX = e.clientX;
      targetY = e.clientY;
      targetStrength = 1;
      scheduleFrame();
    };

    const handlePointerLeave = () => {
      targetStrength = 0;
      scheduleFrame();
    };

    let themeDelayTimer = 0;

    // Observe theme class changes & reduced motion attribute on <html>
    const observer = new MutationObserver(() => {
      const nextDark = readDarkMode() ? 1 : 0;
      if (themeDelayTimer) {
        window.clearTimeout(themeDelayTimer);
        themeDelayTimer = 0;
      }
      if (document.documentElement.classList.contains('pf-theme-transitioning') && !isReducedMotion()) {
        themeDelayTimer = window.setTimeout(() => {
          themeDelayTimer = 0;
          targetDark = nextDark;
          scheduleFrame();
        }, 110);
        return;
      }
      targetDark = nextDark;
      scheduleFrame();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-reduced-motion'],
    });

    const handleReducedMotionChange = () => scheduleFrame();
    prefersReducedQuery.addEventListener('change', handleReducedMotionChange);
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave, { passive: true });
    window.addEventListener('blur', handlePointerLeave, { passive: true });

    resize();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (themeDelayTimer) window.clearTimeout(themeDelayTimer);
      observer.disconnect();
      prefersReducedQuery.removeEventListener('change', handleReducedMotionChange);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      window.removeEventListener('blur', handlePointerLeave);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      data-theme-section="background"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#f4f5f8] dark:bg-[#0b0b0d]"
      style={{ contain: 'strict' }}
    >
      {/* Top-down moving navy-to-sky blue atmospheric gradient (smoothly eases out once prompt completes) */}
      <div
        data-active={showTopBlueFlow ? 'true' : 'false'}
        data-paused={wavesPaused ? 'true' : 'false'}
        data-thinking={thinking ? 'true' : 'false'}
        className={`pf-blue-top-stage ${
          showTopBlueFlow
            ? thinking
              ? 'opacity-100'
              : boosted
                ? 'opacity-95'
                : 'opacity-88'
            : 'opacity-0'
        }`}
      >
        <div className="pf-blue-navy" />
        <div className="pf-blue-crown" />
        <div className="pf-blue-stream-left" />
        <div className="pf-blue-stream-right" />
        <div className="pf-blue-sky-ribbon" />
        <div className="pf-blue-thinking-surge" />
      </div>

      {/* Subtle secondary blobs on non-blue-flow pages only (not on completed chat) */}
      <div
        className={`absolute inset-0 transition-opacity duration-500 ${
          hideSecondaryBlobs
            ? 'opacity-0'
            : boosted
              ? 'opacity-70 dark:opacity-90'
              : 'opacity-50 dark:opacity-75'
        }`}
      >
        <div
          className="pf-blob-1 absolute left-[46%] top-[28%] h-[720px] w-[800px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(59,130,246,0.14) 0%, rgba(59,130,246,0.06) 36%, rgba(59,130,246,0) 74%)',
          }}
        />
        <div
          className="pf-blob-2 absolute left-[58%] top-[24%] h-[680px] w-[760px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(124,92,255,0.11) 0%, rgba(124,92,255,0.045) 36%, rgba(124,92,255,0) 74%)',
          }}
        />
      </div>

      {/* Full-viewport interactive velocity-warped directional grid canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
    </div>
  );
};
