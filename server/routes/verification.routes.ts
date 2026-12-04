import express from 'express';
import * as verificationController from '../controllers/verification.controller.ts';
import { requireAuthMiddleware, requireStudentMiddleware } from '../middlewares/auth.ts';
import { rateLimitMiddleware } from '../middlewares/rateLimiter.ts';
import { validateBody } from '../middlewares/validate.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';
import { verificationSubmitSchema } from '../validators/verification.validator.ts';

export function createVerificationRouter(): express.Router {
  const router = express.Router();

  router.get(
    '/status',
    requireAuthMiddleware,
    requireStudentMiddleware,
    asyncHandler(verificationController.getStatus)
  );
  router.post(
    '/submit',
    rateLimitMiddleware(15),
    requireAuthMiddleware,
    requireStudentMiddleware,
    validateBody(verificationSubmitSchema),
    asyncHandler(verificationController.submit)
  );
  router.get(
    '/my-evidence',
    requireAuthMiddleware,
    requireStudentMiddleware,
    asyncHandler(verificationController.getMyEvidence)
  );

  return router;
}
