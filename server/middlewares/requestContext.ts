import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import type { StoredUser } from '../repositories/types.ts';

export interface AuthContext {
  sid: string;
  uid: string;
  role: 'student' | 'admin';
  tenantId: string;
  exp: number;
  user?: StoredUser;
}

export interface RequestWithContext extends Request {
  requestId: string;
  tenantId: string;
  auth?: AuthContext;
  validatedQuery?: unknown;
}

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const ctxReq = req as RequestWithContext;
  const incomingReqId = req.headers['x-request-id'];
  const requestId =
    typeof incomingReqId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(incomingReqId)
      ? incomingReqId
      : crypto.randomUUID();

  // Hard rule: client NEVER chooses authoritative tenant scope; resolved strictly server-side
  const tenantId = env.activeTenantId;
  ctxReq.requestId = requestId;
  ctxReq.tenantId = tenantId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    if (req.originalUrl.startsWith('/api')) {
      logger.info('http_request', {
        requestId,
        tenantId,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
      });
    }
  });
  next();
}
