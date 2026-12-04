import express from 'express';
import * as requestController from '../controllers/request.controller.ts';
import { requireVerifiedStudentMiddleware } from '../middlewares/auth.ts';
import { idempotencyMiddleware } from '../middlewares/idempotency.ts';
import { rateLimitMiddleware } from '../middlewares/rateLimiter.ts';
import { validateBody } from '../middlewares/validate.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';
import { createRequestSchema, rejectRequestSchema } from '../validators/request.validator.ts';

export function createRequestRouter(): express.Router {
  const router = express.Router();

  router.post(
    '/',
    rateLimitMiddleware(25),
    requireVerifiedStudentMiddleware,
    idempotencyMiddleware,
    validateBody(createRequestSchema),
    asyncHandler(requestController.createRequest)
  );
  router.post(
    '/:id/cancel',
    requireVerifiedStudentMiddleware,
    asyncHandler(requestController.cancelRequest)
  );
  router.post(
    '/:id/reject',
    requireVerifiedStudentMiddleware,
    validateBody(rejectRequestSchema),
    asyncHandler(requestController.rejectRequest)
  );
  router.post(
    '/:id/accept',
    requireVerifiedStudentMiddleware,
    idempotencyMiddleware,
    asyncHandler(requestController.acceptRequest)
  );

  return router;
}
