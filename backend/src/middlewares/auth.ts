import type { Request } from 'express';
import { env } from '../config/env.ts';
import { getRepository } from '../repositories/index.ts';
import type { StoredUser } from '../repositories/types.ts';
import { ForbiddenError, UnauthorizedError } from '../utils/appError.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';
import { parseAndVerifySessionToken } from '../utils/crypto.ts';
import type { AuthContext, RequestWithContext } from './requestContext.ts';

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export async function resolveAuthContext(req: RequestWithContext): Promise<AuthContext | null> {
  const token = extractBearerToken(req);
  if (!token) return null;

  const tenantId = req.tenantId || env.activeTenantId;
  const payload = parseAndVerifySessionToken(token, tenantId);
  if (!payload) return null;

  const repo = getRepository();
  const revoked = await repo.isTokenRevoked(payload.sid);
  if (revoked) return null;

  if (payload.role === 'admin' && payload.uid === 'admin') {
    return {
      sid: payload.sid,
      uid: 'admin',
      role: 'admin',
      tenantId,
      exp: payload.exp,
    };
  }

  const user = await repo.findUserById(tenantId, payload.uid);
  if (!user) return null;
  return {
    sid: payload.sid,
    uid: user.id,
    role: user.role,
    tenantId,
    exp: payload.exp,
    user,
  };
}

async function ensureAuthenticated(req: RequestWithContext): Promise<AuthContext> {
  if (!req.auth) {
    req.auth = (await resolveAuthContext(req)) || undefined;
  }
  if (!req.auth) {
    throw new UnauthorizedError('Authentication required. Please sign in.');
  }
  return req.auth;
}

export const optionalAuthMiddleware = asyncHandler(async (req: RequestWithContext, _res, next) => {
  req.auth = (await resolveAuthContext(req)) || undefined;
  next();
});

export const requireAuthMiddleware = asyncHandler(async (req: RequestWithContext, _res, next) => {
  await ensureAuthenticated(req);
  next();
});

export const requireStudentMiddleware = asyncHandler(async (req: RequestWithContext, _res, next) => {
  const auth = await ensureAuthenticated(req);
  if (auth.role !== 'student' || !auth.user) {
    throw new ForbiddenError('Student account required.');
  }
  next();
});

export const requireUnblockedStudentMiddleware = asyncHandler(
  async (req: RequestWithContext, _res, next) => {
    const auth = await ensureAuthenticated(req);
    if (auth.role !== 'student' || !auth.user) {
      throw new ForbiddenError('Student account required for this action.');
    }
    if (auth.user.isBlocked) {
      throw new ForbiddenError(
        `Account is blocked: ${auth.user.blockReason || 'Contact MET IOM administration.'}`
      );
    }
    next();
  }
);

export const requireVerifiedStudentMiddleware = asyncHandler(
  async (req: RequestWithContext, _res, next) => {
    const auth = await ensureAuthenticated(req);
    if (auth.role !== 'student' || !auth.user) {
      throw new ForbiddenError('Student account required for this action.');
    }
    if (auth.user.isBlocked) {
      throw new ForbiddenError(
        `Account is blocked: ${auth.user.blockReason || 'Contact MET IOM administration.'}`
      );
    }
    if (auth.user.verificationStatus !== 'Verified') {
      throw new ForbiddenError(
        `Account verification status is ${auth.user.verificationStatus}. Only Verified students can perform this action.`
      );
    }
    next();
  }
);

export const requireAdminMiddleware = asyncHandler(async (req: RequestWithContext, _res, next) => {
  const auth = await ensureAuthenticated(req);
  if (auth.role !== 'admin') {
    throw new ForbiddenError('Administrator privileges required.');
  }
  next();
});

export function getVerifiedStudentFromReq(req: RequestWithContext): StoredUser {
  if (!req.auth?.user) {
    throw new ForbiddenError('Student account required.');
  }
  return req.auth.user;
}
