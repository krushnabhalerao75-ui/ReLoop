import type { Response } from 'express';
import { getVerifiedStudentFromReq } from '../middlewares/auth.ts';
import type { RequestWithContext } from '../middlewares/requestContext.ts';
import * as favoriteService from '../services/favorite.service.ts';

export async function listFavorites(req: RequestWithContext, res: Response): Promise<void> {
  const user = getVerifiedStudentFromReq(req);
  const result = await favoriteService.listUserFavorites(req.tenantId, user.id);
  res.json(result);
}

export async function addFavorite(req: RequestWithContext, res: Response): Promise<void> {
  const user = getVerifiedStudentFromReq(req);
  const result = await favoriteService.addUserFavorite(
    req.tenantId,
    user.id,
    String(req.params.listingId)
  );
  res.json(result);
}

export async function removeFavorite(req: RequestWithContext, res: Response): Promise<void> {
  const user = getVerifiedStudentFromReq(req);
  const result = await favoriteService.removeUserFavorite(
    req.tenantId,
    user.id,
    String(req.params.listingId)
  );
  res.json(result);
}
