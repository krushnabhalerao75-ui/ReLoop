import express from 'express';
import * as profileController from '../controllers/profile.controller.ts';
import { requireAuthMiddleware, requireStudentMiddleware } from '../middlewares/auth.ts';
import { validateBody } from '../middlewares/validate.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';
import { profileUpdateSchema } from '../validators/auth.validator.ts';

export function createProfileRouter(): express.Router {
  const router = express.Router();

  router.patch(
    '/profile',
    requireAuthMiddleware,
    requireStudentMiddleware,
    validateBody(profileUpdateSchema),
    asyncHandler(profileController.updateProfile)
  );
  router.get('/sellers/:id', asyncHandler(profileController.getSellerProfile));

  return router;
}
