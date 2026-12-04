import express from 'express';
import * as favoriteController from '../controllers/favorite.controller.ts';
import { requireAuthMiddleware, requireStudentMiddleware } from '../middlewares/auth.ts';
import { asyncHandler } from '../utils/asyncHandler.ts';

export function createFavoriteRouter(): express.Router {
  const router = express.Router();

  router.use(requireAuthMiddleware, requireStudentMiddleware);
  router.get('/', asyncHandler(favoriteController.listFavorites));
  router.post('/:listingId', asyncHandler(favoriteController.addFavorite));
  router.delete('/:listingId', asyncHandler(favoriteController.removeFavorite));

  return router;
}
