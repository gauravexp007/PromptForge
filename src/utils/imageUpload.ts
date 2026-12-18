import type { ALLOWED_IMAGE_MIME_TYPES } from '../../server/types/api';

export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

const ALLOWED_IMAGE_SET = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const MAX_RAW_FILE_BYTES = 12 * 1024 * 1024; // 12 MB pre-compression guard
const MAX_DIMENSION_PX = 1600;
const DIRECT_PASS_BYTES = 900 * 1024; // Keep crisp PNG/GIF untouched if already small

export interface PreparedImagePayload {
  base64: string;
  mimeType: AllowedImageMime;
  previewUrl: string;
  fileName: string;
  width: number;
  height: number;
  sizeKB: number;
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    img.src = src;
  });
}

export function extractImageFromDataTransfer(dt: DataTransfer | null | undefined): File | null {
  if (!dt) return null;

  if (dt.items && dt.items.length > 0) {
    for (let i = 0; i < dt.items.length; i += 1) {
      const item = dt.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }

  if (dt.files && dt.files.length > 0) {
    for (let i = 0; i < dt.files.length; i += 1) {
      const file = dt.files[i];
      if (file.type.startsWith('image/')) return file;
    }
  }

  return null;
}

export async function prepareImageForAnalysis(file: File): Promise<PreparedImagePayload> {
  const normalizedType = file.type.toLowerCase();
  if (!ALLOWED_IMAGE_SET.has(normalizedType)) {
    throw new Error('Please drop or upload a PNG, JPEG, WebP, or GIF screenshot or wireframe.');
  }

  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Image is larger than 12 MB. Please crop or use a smaller screenshot.');
  }

  const originalDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(originalDataUrl);
  const { naturalWidth, naturalHeight } = img;

  const fallbackName =
    file.name && file.name !== 'image.png'
      ? file.name
      : `screenshot-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.${
          normalizedType.split('/')[1] || 'png'
        }`;

  const needsResize = naturalWidth > MAX_DIMENSION_PX || naturalHeight > MAX_DIMENSION_PX;
  const shouldCompress = needsResize || file.size > DIRECT_PASS_BYTES;

  if (!shouldCompress) {
    const commaIdx = originalDataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? originalDataUrl.slice(commaIdx + 1) : '';
    return {
      base64,
      mimeType: normalizedType as AllowedImageMime,
      previewUrl: originalDataUrl,
      fileName: fallbackName,
      width: naturalWidth,
      height: naturalHeight,
      sizeKB: Math.max(1, Math.round(file.size / 1024)),
    };
  }

  const scale = needsResize
    ? Math.min(MAX_DIMENSION_PX / naturalWidth, MAX_DIMENSION_PX / naturalHeight)
    : 1;
  const targetW = Math.max(1, Math.round(naturalWidth * scale));
  const targetH = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable to optimize the screenshot.');
  }

  // Paint clean white backing when converting transparent PNG/WebP to JPEG
  const outputMime: AllowedImageMime =
    normalizedType === 'image/png' && !needsResize ? 'image/png' : 'image/jpeg';

  if (outputMime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const encodedDataUrl =
    outputMime === 'image/jpeg'
      ? canvas.toDataURL('image/jpeg', 0.86)
      : canvas.toDataURL('image/png');

  const commaIdx = encodedDataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? encodedDataUrl.slice(commaIdx + 1) : '';
  const approxBytes = Math.round((base64.length * 3) / 4);

  return {
    base64,
    mimeType: outputMime,
    previewUrl: encodedDataUrl,
    fileName: fallbackName,
    width: targetW,
    height: targetH,
    sizeKB: Math.max(1, Math.round(approxBytes / 1024)),
  };
}
