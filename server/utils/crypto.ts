import crypto from 'node:crypto';
import { env } from '../config/env.ts';
import { EVIDENCE_TTL_MS, TOKEN_TTL_MS } from '../constants/domain.ts';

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

export function sha256TimingSafeEqual(a: string, b: string): boolean {
  const da = crypto.createHash('sha256').update(a).digest();
  const db = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(da, db);
}

function signEncodedPayload(encoded: string): string {
  return crypto.createHmac('sha256', env.sessionSecret).update(encoded).digest('base64url');
}

function verifySignedToken(token: string): string | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = signEncodedPayload(encoded);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  return encoded;
}

export function signSessionToken(
  uid: string,
  role: 'student' | 'admin',
  tenantId = env.activeTenantId
): string {
  const payload: SessionPayload = {
    sid: crypto.randomUUID(),
    uid,
    role,
    tenantId,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${encoded}.${signEncodedPayload(encoded)}`;
}

export function parseAndVerifySessionToken(
  token: string,
  expectedTenantId?: string
): SessionPayload | null {
  const encoded = verifySignedToken(token);
  if (!encoded) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || !parsed.sid || !parsed.uid || !parsed.exp || !parsed.tenantId) return null;
    if (expectedTenantId && parsed.tenantId !== expectedTenantId) return null;
    if (Date.now() > parsed.exp) return null;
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
  return {
    token: `${encoded}.${signEncodedPayload(encoded)}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyEvidenceAccessToken(
  token: string,
  verificationId: string,
  tenantId: string
): EvidenceAccessPayload | null {
  const encoded = verifySignedToken(token);
  if (!encoded) return null;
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
