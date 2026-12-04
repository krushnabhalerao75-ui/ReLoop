import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';
import { RateLimitError } from '../utils/appError.ts';
import type { RequestWithContext } from './requestContext.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();
const MAX_BUCKETS = 10_000;

function pruneExpiredBuckets(now: number): void {
  if (rateBuckets.size < MAX_BUCKETS) return;
  for (const [key, bucket] of rateBuckets.entries()) {
    if (now > bucket.resetAt) {
      rateBuckets.delete(key);
    }
  }
}

export function rateLimitMiddleware(maxPerMinute: number) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (env.nodeEnv === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true') {
      next();
      return;
    }

    const ctxReq = req as RequestWithContext;
    const tenantId = ctxReq.tenantId || env.activeTenantId;
    const key = `${tenantId}:${req.ip || 'local'}:${req.baseUrl}${req.path}`;
    const now = Date.now();

    pruneExpiredBuckets(now);

    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxPerMinute) {
      next(new RateLimitError());
      return;
    }
    next();
  };
}
