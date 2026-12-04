import type { Response } from 'express';
import { getVerifiedStudentFromReq } from '../middlewares/auth.ts';
import type { RequestWithContext } from '../middlewares/requestContext.ts';
import * as profileService from '../services/profile.service.ts';

export async function updateProfile(req: RequestWithContext, res: Response): Promise<void> {
  const user = getVerifiedStudentFromReq(req);
  const result = await profileService.updateStudentProfile(req.tenantId, user, req.body);
  res.json(result);
}

export async function getSellerProfile(req: RequestWithContext, res: Response): Promise<void> {
  const result = await profileService.getPublicSellerProfile(req.tenantId, String(req.params.id));
  res.json(result);
}
