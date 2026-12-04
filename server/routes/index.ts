import express from 'express';
import { createAdminRouter } from './admin.routes.ts';
import { createAuthRouter } from './auth.routes.ts';
import { createDashboardAndReportRouter } from './dashboard.routes.ts';
import { createFavoriteRouter } from './favorite.routes.ts';
import { createHandoverAndReviewRouter } from './handover.routes.ts';
import { createListingAndUploadRouter } from './listing.routes.ts';
import { createProfileRouter } from './profile.routes.ts';
import { createRequestRouter } from './request.routes.ts';
import { createSystemRouter } from './system.routes.ts';
import { createVerificationRouter } from './verification.routes.ts';

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.use('/', createSystemRouter());
  router.use('/auth', createAuthRouter());
  router.use('/verification', createVerificationRouter());
  router.use('/', createProfileRouter());
  router.use('/', createListingAndUploadRouter());
  router.use('/favorites', createFavoriteRouter());
  router.use('/requests', createRequestRouter());
  router.use('/', createHandoverAndReviewRouter());
  router.use('/', createDashboardAndReportRouter());
  router.use('/admin', createAdminRouter());

  return router;
}
