import type { NextFunction, Response } from 'express';
import { IDEMPOTENCY_TTL_MS } from '../constants/domain.ts';
import { getRepository } from '../repositories/index.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';
import type { RequestWithContext } from './requestContext.ts';

export const idempotencyMiddleware = asyncHandler(
  async (req: RequestWithContext, res: Response, next: NextFunction) => {
    const rawKey = req.headers['idempotency-key'];
    if (typeof rawKey !== 'string' || !rawKey.trim()) {
      next();
      return;
    }
    const key = rawKey.trim().slice(0, 128);
    const actorId = req.auth?.uid || 'anonymous';
    const repo = getRepository();
    const cached = await repo.getIdempotencyRecord(
      req.tenantId,
      actorId,
      req.method,
      req.originalUrl,
      key
    );
    if (cached) {
      res.status(cached.statusCode).json(cached.responseBody);
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        void repo.saveIdempotencyRecord({
          tenantId: req.tenantId,
          actorId,
          method: req.method,
          path: req.originalUrl,
          key,
          statusCode: res.statusCode,
          responseBody: body,
          expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
        });
      }
      return originalJson(body);
    }) as Response['json'];

    next();
  }
);
