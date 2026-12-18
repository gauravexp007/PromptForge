import React, { useMemo, useRef } from 'react';

let cachedLensMapDataUrl: string | null = null;

/**
 * Generates a high-precision convex rounded-rectangle optical displacement map
 * as a PNG data URI for SVG <feDisplacementMap>.
 * Red channel encodes horizontal refraction (X), Green channel encodes vertical refraction (Y).
 * The outer bezel bends background pixels smoothly like thick curved liquid glass,
 * while the central body applies a subtle optical barrel lens curve so text stays crisp.
 */
function getLiquidGlassLensMap(): string {
  if (cachedLensMapDataUrl) return cachedLensMapDataUrl;
  if (typeof document === 'undefined') return '';

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Rounded-box SDF in normalized [-1, 1] coordinates
  const halfExtent = 0.98;
  const cornerRadius = 0.17;
  const innerBox = halfExtent - cornerRadius;
  const bezelWidth = 0.26;

  const sdf = (x: number, y: number): number => {
    const qx = Math.abs(x) - innerBox;
    const qy = Math.abs(y) - innerBox;
    const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
    const inDist = Math.min(Math.max(qx, qy), 0);
    return outDist + inDist - cornerRadius;
  };

  const eps = 1.5 / size;

  for (let py = 0; py < size; py += 1) {
    const v = (py / (size - 1)) * 2 - 1;
    for (let px = 0; px < size; px += 1) {
      const u = (px / (size - 1)) * 2 - 1;

      const d = sdf(u, v);
      // Distance inward from the rounded glass rim (>= 0 inside the glass)
      const distIn = Math.max(0, -d);

      // Finite-difference outward normal of the rounded-rectangle SDF
      const gx = sdf(u + eps, v) - sdf(u - eps, v);
      const gy = sdf(u, v + eps) - sdf(u, v - eps);
      const gLen = Math.hypot(gx, gy) || 1;
      const nx = gx / gLen;
      const ny = gy / gLen;

      // Smooth convex bezel refraction curve (strong optical bending along rounded edge)
      let bezelBend = 0;
      if (distIn < bezelWidth) {
        const t = 1 - distIn / bezelWidth; // 0 at inner bezel edge -> 1 at outer rim
        // Smooth S-curve optical lens profile (Fresnel-like steepening near edge)
        const smooth = t * t * (3 - 2 * t);
        bezelBend = Math.pow(smooth, 1.35);
      }

      // Gentle barrel lens curvature across the glass interior + micro organic liquid ripple
      const r2 = u * u + v * v;
      const barrel = 0.14 * Math.min(1, r2 * 0.55);
      const waveX = Math.sin(v * Math.PI * 1.5) * 0.035;
      const waveY = Math.cos(u * Math.PI * 1.5) * 0.035;

      const dx = Math.max(-1, Math.min(1, nx * bezelBend * 0.9 + u * barrel + waveX));
      const dy = Math.max(-1, Math.min(1, ny * bezelBend * 0.9 + v * barrel + waveY));

      const offset = (py * size + px) * 4;
      data[offset] = Math.round(128 + dx * 127);
      data[offset + 1] = Math.round(128 + dy * 127);
      data[offset + 2] = 128;
      data[offset + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  cachedLensMapDataUrl = canvas.toDataURL('image/png');
  return cachedLensMapDataUrl;
}

export const LIQUID_GLASS_FILTER_ID = 'pf-liquid-glass-refract';

/**
 * Hidden SVG filter definitions providing live optical background bending
 * via <feDisplacementMap> for Liquid Glass surfaces.
 */
export const LiquidGlassFilterDefs: React.FC = () => {
  const lensMapUrl = useMemo(() => getLiquidGlassLensMap(), []);

  if (!lensMapUrl) return null;

  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      className="pointer-events-none fixed left-0 top-0 h-0 w-0 overflow-hidden"
    >
      <defs>
        <filter
          id={LIQUID_GLASS_FILTER_ID}
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={lensMapUrl}
            x="0%"
            y="0%"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="lensMap"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="lensMap"
            scale={40}
            xChannelSelector="R"
            yChannelSelector="G"
            result="refracted"
          />
          <feGaussianBlur in="refracted" stdDeviation="1.15" result="softRefracted" />
        </filter>
      </defs>
    </svg>
  );
};

interface LiquidGlassPanelProps {
  children: React.ReactNode;
  className?: string;
  themeSection?: string;
  variant?: 'default' | 'black-frost';
}

/**
 * Frosted Liquid Glass container with live optical backdrop refraction (background bending),
 * crystalline frost veil, curved specular rim caustics, and subtle pointer-reactive glass sheen.
 */
export const LiquidGlassPanel: React.FC<LiquidGlassPanelProps> = ({
  children,
  className = '',
  themeSection,
  variant = 'default',
}) => {
  const panelRef = useRef<HTMLDivElement>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = panelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 100;
    el.style.setProperty('--lg-x', `${x.toFixed(1)}%`);
    el.style.setProperty('--lg-y', `${y.toFixed(1)}%`);
  };

  const isBlackFrost = variant === 'black-frost';

  return (
    <div
      ref={panelRef}
      data-theme-section={themeSection}
      onPointerMove={handlePointerMove}
      className={`${
        isBlackFrost ? 'pf-liquid-glass-panel-black' : 'pf-liquid-glass-panel'
      } relative overflow-hidden rounded-[26px] ${className}`}
    >
      {/* Frosted satin ice veil + smoked black layer (optional) + curved optical specular sheen + prismatic rim */}
      <div aria-hidden="true" className="pf-liquid-glass-frost" />
      {isBlackFrost && <div aria-hidden="true" className="pf-frost-black-layer" />}
      <div aria-hidden="true" className="pf-liquid-glass-caustics" />
      <div aria-hidden="true" className="pf-liquid-glass-rim" />
      <div className="relative z-10">{children}</div>
    </div>
  );
};
