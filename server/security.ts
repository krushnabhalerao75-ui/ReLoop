import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const EVIDENCE_TTL_MS = 1000 * 120; // 120 seconds short-lived signed access

const revokedSessionIds = new Set<string>();

export const DEFAULT_PILOT_TENANT_ID = 'met-iom';

export function getTrustedTenantId(): string {
  const configured = process.env.ACTIVE_TENANT_ID?.trim();
  return configured && /^[a-z0-9-]{3,40}$/.test(configured) ? configured : DEFAULT_PILOT_TENANT_ID;
}

export interface SessionPayload {
  sid: string;
  uid: string;
  role: 'student' | 'admin';
  tenantId: string;
  exp: number;
}

export interface EvidenceAccessPayload {
  kind: 'evidence';
  vid: string;
  actorId: string;
  tenantId: string;
  exp: number;
}

export interface RequestContextFields {
  requestId?: string;
  tenantId?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signSessionToken(
  uid: string,
  role: 'student' | 'admin',
  tenantId = getTrustedTenantId()
): string {
  const payload: SessionPayload = {
    sid: crypto.randomUUID(),
    uid,
    role,
    tenantId,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string, expectedTenantId?: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || !parsed.sid || !parsed.uid || !parsed.exp || !parsed.tenantId) return null;
    if (expectedTenantId && parsed.tenantId !== expectedTenantId) return null;
    if (Date.now() > parsed.exp) return null;
    if (revokedSessionIds.has(parsed.sid)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signEvidenceAccessToken(
  verificationId: string,
  actorId: string,
  tenantId: string
): { token: string; expiresAt: string } {
  const exp = Date.now() + EVIDENCE_TTL_MS;
  const payload: EvidenceAccessPayload = {
    kind: 'evidence',
    vid: verificationId,
    actorId,
    tenantId,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyEvidenceAccessToken(
  token: string,
  verificationId: string,
  tenantId: string
): EvidenceAccessPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as EvidenceAccessPayload;
    if (
      !parsed ||
      parsed.kind !== 'evidence' ||
      parsed.vid !== verificationId ||
      parsed.tenantId !== tenantId ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string): void {
  const parsed = verifySessionToken(token);
  if (parsed) {
    revokedSessionIds.add(parsed.sid);
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function detectImageMimeFromBytes(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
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
  maxBytes = 5 * 1024 * 1024
): { buffer: Buffer; mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;

  const base64Data = match[2];
  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.length === 0 || buffer.length > maxBytes) return null;

  const detectedMime = detectImageMimeFromBytes(buffer);
  if (!detectedMime) return null;

  const ext = detectedMime === 'image/jpeg' ? 'jpg' : detectedMime === 'image/png' ? 'png' : 'webp';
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

export function sanitizeString(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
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

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

export function trustedTenantAndObservabilityMiddleware(
  req: Request & RequestContextFields,
  res: Response,
  next: NextFunction
): void {
  const incomingReqId = req.headers['x-request-id'];
  const requestId =
    typeof incomingReqId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(incomingReqId)
      ? incomingReqId
      : crypto.randomUUID();
  // Hard rule: client NEVER chooses authoritative tenant scope; resolved strictly server-side
  const tenantId = getTrustedTenantId();

  req.requestId = requestId;
  req.tenantId = tenantId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    if (req.originalUrl.startsWith('/api')) {
      const logEntry = {
        ts: new Date().toISOString(),
        requestId,
        tenantId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
      };
      console.info(JSON.stringify(logEntry));
    }
  });
  next();
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimitMiddleware(maxPerMinute: number) {
  return (req: Request & RequestContextFields, res: Response, next: NextFunction): void => {
    const tenantId = req.tenantId || getTrustedTenantId();
    const key = `${tenantId}:${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxPerMinute) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    next();
  };
}
