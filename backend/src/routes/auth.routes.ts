import express from 'express';
import * as authController from '../controllers/auth.controller.ts';
import { optionalAuthMiddleware } from '../middlewares/auth.ts';
import { rateLimitMiddleware } from '../middlewares/rateLimiter.ts';
import { validateBody } from '../middlewares/validate.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';
import {
  adminClaimSchema,
  adminLoginSchema,
  demoLoginSchema,
  loginSchema,
  registerSchema,
} from '../validators/auth.validator.ts';

export function createAuthRouter(): express.Router {
  const router = express.Router();

  router.get('/demo-accounts', asyncHandler(authController.getDemoAccounts));
  router.post(
    '/register',
    rateLimitMiddleware(25),
    validateBody(registerSchema),
    asyncHandler(authController.register)
  );
  router.post(
    '/login',
    rateLimitMiddleware(30),
    validateBody(loginSchema),
    asyncHandler(authController.login)
  );
  router.post(
    '/demo-login',
    rateLimitMiddleware(40),
    validateBody(demoLoginSchema),
    asyncHandler(authController.demoLogin)
  );
  router.get('/admin/status', asyncHandler(authController.getAdminStatus));
  router.post(
    '/admin/claim',
    rateLimitMiddleware(15),
    validateBody(adminClaimSchema),
    asyncHandler(authController.claimAdmin)
  );
  router.post(
    '/admin/login',
    rateLimitMiddleware(20),
    validateBody(adminLoginSchema),
    asyncHandler(authController.adminLogin)
  );
  router.post('/logout', asyncHandler(authController.logout));
  router.get('/me', optionalAuthMiddleware, asyncHandler(authController.getMe));

  return router;
}
