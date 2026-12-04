import fs from 'node:fs';
import path from 'node:path';
import { MAX_IMAGE_BYTES } from '../constants/domain.ts';

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type AllowedImageExt = 'jpg' | 'png' | 'webp';

export function detectImageMimeFromBytes(buf: Buffer): AllowedImageMime | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function parseValidatedBase64Image(
  dataUrl: string,
  maxBytes = MAX_IMAGE_BYTES
): { buffer: Buffer; mime: AllowedImageMime; ext: AllowedImageExt } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;

  const base64Data = match[2];
  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.length === 0 || buffer.length > maxBytes) return null;

  const detectedMime = detectImageMimeFromBytes(buffer);
  if (!detectedMime) return null;

  const ext: AllowedImageExt =
    detectedMime === 'image/jpeg' ? 'jpg' : detectedMime === 'image/png' ? 'png' : 'webp';
  return { buffer, mime: detectedMime, ext };
}

export function safeResolveInside(baseDir: string, unsafeFilename: string): string | null {
  if (!unsafeFilename || typeof unsafeFilename !== 'string') return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(unsafeFilename)) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, unsafeFilename);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

export function ensureDirExists(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export function isValidHttpOrLocalImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (val.startsWith('/api/uploads/')) return true;
  try {
    const u = new URL(val);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}
