import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_IMAGE_BYTES } from '../constants/domain.ts';
import { DEFAULT_DATA_DIR } from '../repositories/seed.ts';
import { ValidationError } from './appError.ts';
import { ensureDirExists, parseValidatedBase64Image, safeResolveInside } from './fileSecurity.ts';

let activeDataDir = DEFAULT_DATA_DIR;

export function setMediaDataDir(dir: string): void {
  activeDataDir = dir;
  ensureDirExists(path.join(activeDataDir, 'uploads'));
  ensureDirExists(path.join(activeDataDir, 'private-ids'));
}

export function getUploadsDir(): string {
  const dir = path.join(activeDataDir, 'uploads');
  ensureDirExists(dir);
  return dir;
}

export function getPrivateIdsDir(): string {
  const dir = path.join(activeDataDir, 'private-ids');
  ensureDirExists(dir);
  return dir;
}

export function saveValidatedListingImage(studentId: string, dataUrl: string): string {
  const parsed = parseValidatedBase64Image(dataUrl, MAX_IMAGE_BYTES);
  if (!parsed) {
    throw new ValidationError('Invalid image file. Upload JPG, PNG, or WEBP under 5 MB.');
  }
  const filename = `lst_${studentId}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${parsed.ext}`;
  const uploadsDir = getUploadsDir();
  const targetPath = safeResolveInside(uploadsDir, filename);
  if (!targetPath) {
    throw new ValidationError('Invalid filename.');
  }
  fs.writeFileSync(targetPath, parsed.buffer);
  return `/api/uploads/${filename}`;
}

export function resolveListingImagePath(filename: string): string | null {
  const filePath = safeResolveInside(getUploadsDir(), filename);
  if (!filePath || !fs.existsSync(filePath)) return null;
  return filePath;
}

export function saveValidatedPrivateIdImage(userId: string, dataUrl: string): string {
  const parsed = parseValidatedBase64Image(dataUrl, MAX_IMAGE_BYTES);
  if (!parsed) {
    throw new ValidationError(
      'Please upload a valid college ID card image (JPG, PNG, or WEBP under 5 MB).'
    );
  }
  const filename = `id_${userId}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${parsed.ext}`;
  const targetPath = safeResolveInside(getPrivateIdsDir(), filename);
  if (!targetPath) {
    throw new ValidationError('Invalid upload filename.');
  }
  fs.writeFileSync(targetPath, parsed.buffer);
  return filename;
}

export function resolvePrivateIdImagePath(filename: string): string | null {
  const filePath = safeResolveInside(getPrivateIdsDir(), filename);
  if (!filePath || !fs.existsSync(filePath)) return null;
  return filePath;
}
