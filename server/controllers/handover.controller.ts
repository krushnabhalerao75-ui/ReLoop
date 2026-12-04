import type { Response } from 'express';
import { getVerifiedStudentFromReq } from '../middlewares/auth.ts';
import type { RequestWithContext } from '../middlewares/requestContext.ts';
import * as handoverService from '../services/handover.service.ts';

export async function updatePlan(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await handoverService.updateHandoverPlan(
    req.tenantId,
    student,
    String(req.params.id),
    req.body
  );
  res.json(result);
}

export async function confirm(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await handoverService.confirmHandover(
    req.tenantId,
    req.requestId,
    student,
    String(req.params.id)
  );
  res.json(result);
}

export async function recordOutcome(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await handoverService.recordHandoverOutcome(
    req.tenantId,
    req.requestId,
    student,
    String(req.params.id),
    req.body
  );
  res.json(result);
}

export async function createReview(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await handoverService.createReview(req.tenantId, student, req.body);
  res.status(201).json(result);
}
