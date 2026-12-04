import type { Response } from 'express';
import { getVerifiedStudentFromReq } from '../middlewares/auth.ts';
import type { RequestWithContext } from '../middlewares/requestContext.ts';
import * as verificationService from '../services/verification.service.ts';

export async function getStatus(req: RequestWithContext, res: Response): Promise<void> {
  const user = getVerifiedStudentFromReq(req);
  const result = await verificationService.getVerificationStatus(req.tenantId, user);
  res.json(result);
}

export async function submit(req: RequestWithContext, res: Response): Promise<void> {
  const user = getVerifiedStudentFromReq(req);
  const result = await verificationService.submitVerification(
    req.tenantId,
    req.requestId,
    user,
    req.body
  );
  res.status(201).json(result);
}

export async function getMyEvidence(req: RequestWithContext, res: Response): Promise<void> {
  const user = getVerifiedStudentFromReq(req);
  const filePath = await verificationService.getOwnVerificationEvidenceFilePath(
    req.tenantId,
    user.id
  );
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(filePath);
}
