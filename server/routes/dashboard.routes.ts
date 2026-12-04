import express from 'express';
import * as dashboardController from '../controllers/dashboard.controller.ts';
import {
  requireAuthMiddleware,
  requireStudentMiddleware,
  requireUnblockedStudentMiddleware,
} from '../middlewares/auth.ts';
import { rateLimitMiddleware } from '../middlewares/rateLimiter.ts';
import { validateBody } from '../middlewares/validate.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';
import { createReportSchema } from '../validators/handover.validator.ts';

export function createDashboardAndReportRouter(): express.Router {
  const router = express.Router();

  router.get(
    '/dashboard',
    requireAuthMiddleware,
    requireStudentMiddleware,
    asyncHandler(dashboardController.getDashboard)
  );
  router.post(
    '/notifications/read-all',
    requireAuthMiddleware,
    requireStudentMiddleware,
    asyncHandler(dashboardController.markAllNotificationsRead)
  );
  router.post(
    '/notifications/:id/read',
    requireAuthMiddleware,
    requireStudentMiddleware,
    asyncHandler(dashboardController.markNotificationRead)
  );
  router.post(
    '/reports',
    rateLimitMiddleware(15),
    requireUnblockedStudentMiddleware,
    validateBody(createReportSchema),
    asyncHandler(dashboardController.createReport)
  );

  return router;
}
