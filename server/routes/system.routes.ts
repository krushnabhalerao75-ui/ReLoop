import express from 'express';
import * as systemController from '../controllers/system.controller.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';

export function createSystemRouter(): express.Router {
  const router = express.Router();
  router.get('/health', asyncHandler(systemController.getHealth));
  router.get('/config', asyncHandler(systemController.getConfig));
  return router;
}
