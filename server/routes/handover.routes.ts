import express from 'express';
import * as handoverController from '../controllers/handover.controller.ts';
import { requireVerifiedStudentMiddleware } from '../middlewares/auth.ts';
import { idempotencyMiddleware } from '../middlewares/idempotency.ts';
import { validateBody } from '../middlewares/validate.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';
import {
  createReviewSchema,
  handoverOutcomeSchema,
  updateHandoverPlanSchema,
} from '../validators/handover.validator.ts';

export function createHandoverAndReviewRouter(): express.Router {
  const router = express.Router();

  router.patch(
    '/handovers/:id',
    requireVerifiedStudentMiddleware,
    validateBody(updateHandoverPlanSchema),
    asyncHandler(handoverController.updatePlan)
  );
  router.post(
    '/handovers/:id/confirm',
    requireVerifiedStudentMiddleware,
    idempotencyMiddleware,
    asyncHandler(handoverController.confirm)
  );
  router.post(
    '/handovers/:id/outcome',
    requireVerifiedStudentMiddleware,
    validateBody(handoverOutcomeSchema),
    asyncHandler(handoverController.recordOutcome)
  );

  router.post(
    '/reviews',
    requireVerifiedStudentMiddleware,
    validateBody(createReviewSchema),
    asyncHandler(handoverController.createReview)
  );

  return router;
}
