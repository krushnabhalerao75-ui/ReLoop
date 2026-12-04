import express from 'express';
import * as adminController from '../controllers/admin.controller.ts';
import { requireAdminMiddleware, requireAuthMiddleware } from '../middlewares/auth.ts';
import { validateBody } from '../middlewares/validate.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';
import {
  adminCreateCategorySchema,
  adminHandoverForceActionSchema,
  adminListingDecisionSchema,
  adminReportResolveSchema,
  adminReviewModerateSchema,
  adminStudentBlockSchema,
  adminUpdateCategorySchema,
  adminVerificationDecisionSchema,
} from '../validators/admin.validator.ts';

export function createAdminRouter(): express.Router {
  const router = express.Router();

  // Evidence endpoint supports either ?sig= short-lived signed token OR Admin Bearer auth
  router.get('/verifications/:id/evidence', asyncHandler(adminController.serveEvidence));

  // All remaining admin routes require authenticated Admin role
  router.use(requireAuthMiddleware, requireAdminMiddleware);

  router.get('/overview', asyncHandler(adminController.getOverview));
  router.post('/verifications/:id/evidence-link', asyncHandler(adminController.createEvidenceLink));
  router.post(
    '/verifications/:id/decision',
    validateBody(adminVerificationDecisionSchema),
    asyncHandler(adminController.decideVerification)
  );
  router.post(
    '/listings/:id/decision',
    validateBody(adminListingDecisionSchema),
    asyncHandler(adminController.decideListing)
  );
  router.post(
    '/students/:id/block',
    validateBody(adminStudentBlockSchema),
    asyncHandler(adminController.blockStudent)
  );
  router.post(
    '/reports/:id/resolve',
    validateBody(adminReportResolveSchema),
    asyncHandler(adminController.resolveReport)
  );
  router.post(
    '/handovers/:id/force-action',
    validateBody(adminHandoverForceActionSchema),
    asyncHandler(adminController.forceHandoverAction)
  );
  router.post(
    '/reviews/:id/moderate',
    validateBody(adminReviewModerateSchema),
    asyncHandler(adminController.moderateReview)
  );
  router.post(
    '/categories',
    validateBody(adminCreateCategorySchema),
    asyncHandler(adminController.createCategory)
  );
  router.patch(
    '/categories/:id',
    validateBody(adminUpdateCategorySchema),
    asyncHandler(adminController.updateCategory)
  );

  return router;
}
