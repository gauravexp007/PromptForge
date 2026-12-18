import * as THREE from 'three';

export interface DollTextureBundle {
  furAlbedo: THREE.CanvasTexture;
  furNormal: THREE.DataTexture;
  furRoughness: THREE.CanvasTexture;
  furShellAlphas: THREE.CanvasTexture[];
  faceAlbedo: THREE.CanvasTexture;
  faceRoughness: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

// Deterministic fast PRNG so fur fibers look consistent and art-directed
function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function generateFurTextures(maxAnisotropy: number): {
  furAlbedo: THREE.CanvasTexture;
  furNormal: THREE.DataTexture;
  furRoughness: THREE.CanvasTexture;
  furShellAlphas: THREE.CanvasTexture[];
} {
  const size = 512;
  const rng = createRng(408219);

  // 1. Fur Albedo Canvas — rich warm champagne-oatmeal plush with clear woven fiber contrast
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  // Warm oat-bisque undercoat (deeper than pure white so boundaries and fibers clearly read)
  const baseGrad = aCtx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0, '#e3d0b5');
  baseGrad.addColorStop(0.5, '#dac3a3');
  baseGrad.addColorStop(1, '#ceb390');
  aCtx.fillStyle = baseGrad;
  aCtx.fillRect(0, 0, size, size);

  // Organic plush pile shadowing underneath strands
  for (let i = 0; i < 820; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 6 + rng() * 18;
    const dark = rng() > 0.42;
    aCtx.fillStyle = dark ? 'rgba(138, 108, 76, 0.14)' : 'rgba(255, 245, 228, 0.12)';
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();
  }

  // 2. Height canvas (shared for crisp Sobel normal map + roughness variation)
  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;
  hCtx.fillStyle = '#686868';
  hCtx.fillRect(0, 0, size, size);

  // First pass: deeper undercoat root tufts for tactile crevice shadow contrast
  aCtx.lineCap = 'round';
  hCtx.lineCap = 'round';

  for (let i = 0; i < 6500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 8 + rng() * 14;
    const sway = (rng() - 0.5) * 0.65;
    const dx = Math.sin(sway) * len;
    const dy = Math.cos(sway) * len;
    const ctrlX = x + dx * 0.5 + (rng() - 0.5) * 3.5;
    const ctrlY = y + dy * 0.5;
    const width = 1.2 + rng() * 1.8;
    const shade = rng() > 0.5 ? '#b99c78' : '#c6aa86';

    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const sx = x + ox * size;
        const sy = y + oy * size;
        if (sx < -20 || sx > size + 20 || sy < -20 || sy > size + 20) continue;
        aCtx.strokeStyle = shade;
        aCtx.globalAlpha = 0.34;
        aCtx.lineWidth = width;
        aCtx.beginPath();
        aCtx.moveTo(sx, sy);
        aCtx.quadraticCurveTo(ctrlX + ox * size, ctrlY + oy * size, sx + dx, sy + dy);
        aCtx.stroke();

        hCtx.strokeStyle = 'rgba(42,42,42,0.45)';
        hCtx.lineWidth = width;
        hCtx.beginPath();
        hCtx.moveTo(sx, sy);
        hCtx.quadraticCurveTo(ctrlX + ox * size, ctrlY + oy * size, sx + dx, sy + dy);
        hCtx.stroke();
      }
    }
  }

  // Second pass: crisp directional plush fur strands with clear highlight-to-midtone variation
  const strandCount = 16500;
  const palette = [
    '#f4e8d5',
    '#eddcc2',
    '#e4ceb0',
    '#d9be9b',
    '#cdb089',
    '#be9e77',
    '#faf1e3',
  ];

  for (let i = 0; i < strandCount; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 7 + rng() * 15;
    const sway = (rng() - 0.5) * 0.58 + Math.sin((x / size) * Math.PI * 6) * 0.14;
    const dx = Math.sin(sway) * len;
    const dy = Math.cos(sway) * len;
    const ctrlX = x + dx * 0.5 + (rng() - 0.5) * 3.4;
    const ctrlY = y + dy * 0.5;
    const width = 0.8 + rng() * 1.5;
    const color = palette[Math.floor(rng() * palette.length)];
    const alpha = 0.36 + rng() * 0.44;

    const shadeVal = Math.floor(125 + rng() * 130);
    const heightColor = `rgba(${shadeVal}, ${shadeVal}, ${shadeVal}, ${0.42 + rng() * 0.45})`;

    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const sx = x + ox * size;
        const sy = y + oy * size;
        if (sx < -20 || sx > size + 20 || sy < -20 || sy > size + 20) continue;

        aCtx.strokeStyle = color;
        aCtx.globalAlpha = alpha;
        aCtx.lineWidth = width;
        aCtx.beginPath();
        aCtx.moveTo(sx, sy);
        aCtx.quadraticCurveTo(ctrlX + ox * size, ctrlY + oy * size, sx + dx, sy + dy);
        aCtx.stroke();

        hCtx.strokeStyle = heightColor;
        hCtx.lineWidth = width * 0.95;
        hCtx.beginPath();
        hCtx.moveTo(sx, sy);
        hCtx.quadraticCurveTo(ctrlX + ox * size, ctrlY + oy * size, sx + dx, sy + dy);
        hCtx.stroke();
      }
    }
  }
  aCtx.globalAlpha = 1;

  // 3. Build Normal Map (Linear DataTexture) with stronger relief so light reveals fur grain
  const hData = hCtx.getImageData(0, 0, size, size).data;
  const normalBytes = new Uint8Array(size * size * 4);
  const strength = 4.2;

  const sampleH = (px: number, py: number) => {
    const wx = ((px % size) + size) % size;
    const wy = ((py % size) + size) % size;
    return hData[(wy * size + wx) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dZ = 1.0;
      const invLen = 1 / Math.sqrt(dX * dX + dY * dY + dZ * dZ);

      const idx = (y * size + x) * 4;
      normalBytes[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
      normalBytes[idx + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
      normalBytes[idx + 2] = Math.round((dZ * invLen * 0.5 + 0.5) * 255);
      normalBytes[idx + 3] = 255;
    }
  }

  const furNormal = new THREE.DataTexture(normalBytes, size, size, THREE.RGBAFormat);
  furNormal.wrapS = THREE.RepeatWrapping;
  furNormal.wrapT = THREE.RepeatWrapping;
  furNormal.repeat.set(3.4, 3.4);
  furNormal.anisotropy = maxAnisotropy;
  furNormal.needsUpdate = true;

  // 4. Roughness canvas (velvety plush range 0.80 - 0.98)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const h = hData[i * 4] / 255;
    const roughByte = Math.round((0.82 + (1 - h) * 0.16) * 255);
    rImg.data[i * 4] = roughByte;
    rImg.data[i * 4 + 1] = roughByte;
    rImg.data[i * 4 + 2] = roughByte;
    rImg.data[i * 4 + 3] = 255;
  }
  rCtx.putImageData(rImg, 0, 0);

  const furAlbedo = new THREE.CanvasTexture(albedoCanvas);
  furAlbedo.colorSpace = THREE.SRGBColorSpace;
  furAlbedo.wrapS = THREE.RepeatWrapping;
  furAlbedo.wrapT = THREE.RepeatWrapping;
  furAlbedo.repeat.set(3.4, 3.4);
  furAlbedo.anisotropy = maxAnisotropy;

  const furRoughness = new THREE.CanvasTexture(roughCanvas);
  furRoughness.wrapS = THREE.RepeatWrapping;
  furRoughness.wrapT = THREE.RepeatWrapping;
  furRoughness.repeat.set(3.4, 3.4);
  furRoughness.anisotropy = maxAnisotropy;

  // 5. Concentric shell alpha maps (crisp fluffy fibers without glowing white washout)
  const shellSize = 256;
  const shellConfigs = [
    { density: 0.68, radius: 1.45 },
    { density: 0.42, radius: 1.15 },
    { density: 0.22, radius: 0.85 },
  ];

  const tuftRng = createRng(99173);
  const tuftCount = 6600;
  const tufts: Array<{ x: number; y: number; h: number; dx: number; dy: number }> = [];
  for (let i = 0; i < tuftCount; i++) {
    tufts.push({
      x: tuftRng() * shellSize,
      y: tuftRng() * shellSize,
      h: tuftRng(),
      dx: (tuftRng() - 0.5) * 2.2,
      dy: 0.8 + tuftRng() * 2.1,
    });
  }

  const furShellAlphas = shellConfigs.map((cfg, layerIndex) => {
    const c = document.createElement('canvas');
    c.width = shellSize;
    c.height = shellSize;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, shellSize, shellSize);

    const threshold = 1 - cfg.density;
    const layerShift = (layerIndex + 1) * 0.72;

    for (let i = 0; i < tufts.length; i++) {
      const t = tufts[i];
      if (t.h < threshold) continue;
      const tipStrength = Math.min(1, (t.h - threshold) / (1 - threshold));
      const tx = t.x + t.dx * layerShift;
      const ty = t.y + t.dy * layerShift;
      const r = cfg.radius * (0.65 + tipStrength * 0.55);
      const alpha = 0.48 + tipStrength * 0.52;

      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const px = tx + ox * shellSize;
          const py = ty + oy * shellSize;
          if (px < -4 || px > shellSize + 4 || py < -4 || py > shellSize + 4) continue;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4.6, 4.6);
    tex.anisotropy = maxAnisotropy;
    return tex;
  });

  return { furAlbedo, furNormal, furRoughness, furShellAlphas };
}

function generateFaceTextures(maxAnisotropy: number): {
  faceAlbedo: THREE.CanvasTexture;
  faceRoughness: THREE.CanvasTexture;
} {
  const size = 512;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm peach bisque skin with clear recessed rim AO shadow where hood meets face
  const skinGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.45,
    size * 0.06,
    size * 0.5,
    size * 0.5,
    size * 0.54
  );
  skinGrad.addColorStop(0, '#ffe4cc');
  skinGrad.addColorStop(0.55, '#f8d3b4');
  skinGrad.addColorStop(0.80, '#e8b590');
  skinGrad.addColorStop(0.94, '#cf946f');
  skinGrad.addColorStop(1, '#b87c58');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, size, size);

  // Soft overhead hood cast shadow along top forehead edge
  const browShadow = ctx.createLinearGradient(0, 0, 0, size * 0.28);
  browShadow.addColorStop(0, 'rgba(130, 82, 54, 0.36)');
  browShadow.addColorStop(0.55, 'rgba(150, 98, 68, 0.12)');
  browShadow.addColorStop(1, 'rgba(150, 98, 68, 0)');
  ctx.fillStyle = browShadow;
  ctx.fillRect(0, 0, size, size * 0.28);

  // Subtle jaw shading along lower chin edge
  const jawGrad = ctx.createLinearGradient(0, size * 0.72, 0, size);
  jawGrad.addColorStop(0, 'rgba(158, 102, 70, 0)');
  jawGrad.addColorStop(1, 'rgba(136, 84, 56, 0.34)');
  ctx.fillStyle = jawGrad;
  ctx.fillRect(0, 0, size, size);

  // Airbrushed rosy coral-pink cheeks
  const drawCheek = (cx: number, cy: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.18, 0.88);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 0.14);
    g.addColorStop(0, 'rgba(235, 114, 108, 0.58)');
    g.addColorStop(0.45, 'rgba(238, 134, 124, 0.36)');
    g.addColorStop(0.78, 'rgba(242, 160, 148, 0.12)');
    g.addColorStop(1, 'rgba(242, 160, 148, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawCheek(size * 0.28, size * 0.575);
  drawCheek(size * 0.72, size * 0.575);

  // Ultra-fine matte vinyl micro-grain
  const rng = createRng(7751);
  for (let i = 0; i < 3800; i++) {
    const gx = rng() * size;
    const gy = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,248,240,0.06)' : 'rgba(165,108,78,0.05)';
    ctx.fillRect(gx, gy, 1.5, 1.5);
  }

  const faceAlbedo = new THREE.CanvasTexture(canvas);
  faceAlbedo.colorSpace = THREE.SRGBColorSpace;
  faceAlbedo.anisotropy = maxAnisotropy;

  // Roughness: velvety satin matte vinyl
  const rCanvas = document.createElement('canvas');
  rCanvas.width = 256;
  rCanvas.height = 256;
  const rCtx = rCanvas.getContext('2d')!;
  const rGrad = rCtx.createRadialGradient(128, 118, 12, 128, 128, 128);
  rGrad.addColorStop(0, '#7c7c7c');
  rGrad.addColorStop(0.7, '#909090');
  rGrad.addColorStop(1, '#a6a6a6');
  rCtx.fillStyle = rGrad;
  rCtx.fillRect(0, 0, 256, 256);

  const faceRoughness = new THREE.CanvasTexture(rCanvas);
  faceRoughness.anisotropy = maxAnisotropy;

  return { faceAlbedo, faceRoughness };
}

function generateContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  const mainGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.04,
    size * 0.5,
    size * 0.5,
    size * 0.48
  );
  mainGrad.addColorStop(0, 'rgba(18, 13, 10, 0.48)');
  mainGrad.addColorStop(0.45, 'rgba(18, 13, 10, 0.26)');
  mainGrad.addColorStop(0.78, 'rgba(18, 13, 10, 0.08)');
  mainGrad.addColorStop(1, 'rgba(18, 13, 10, 0)');
  ctx.fillStyle = mainGrad;
  ctx.fillRect(0, 0, size, size);

  const drawFootSpot = (fx: number) => {
    const g = ctx.createRadialGradient(fx, size * 0.5, 2, fx, size * 0.5, size * 0.16);
    g.addColorStop(0, 'rgba(12, 8, 6, 0.38)');
    g.addColorStop(1, 'rgba(12, 8, 6, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(fx, size * 0.5, size * 0.16, 0, Math.PI * 2);
    ctx.fill();
  };
  drawFootSpot(size * 0.38);
  drawFootSpot(size * 0.62);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDollTextures(maxAnisotropy: number): DollTextureBundle {
  const { furAlbedo, furNormal, furRoughness, furShellAlphas } =
    generateFurTextures(maxAnisotropy);
  const { faceAlbedo, faceRoughness } = generateFaceTextures(maxAnisotropy);
  const contactShadow = generateContactShadowTexture();

  return {
    furAlbedo,
    furNormal,
    furRoughness,
    furShellAlphas,
    faceAlbedo,
    faceRoughness,
    contactShadow,
    dispose: () => {
      furAlbedo.dispose();
      furNormal.dispose();
      furRoughness.dispose();
      furShellAlphas.forEach((t) => t.dispose());
      faceAlbedo.dispose();
      faceRoughness.dispose();
      contactShadow.dispose();
    },
  };
}
