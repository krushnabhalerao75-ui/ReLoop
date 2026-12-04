import type { Response } from 'express';
import { getVerifiedStudentFromReq } from '../middlewares/auth.ts';
import type { RequestWithContext } from '../middlewares/requestContext.ts';
import * as requestService from '../services/request.service.ts';

export async function createRequest(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await requestService.createRequest(
    req.tenantId,
    req.requestId,
    student,
    req.body
  );
  res.status(201).json(result);
}

export async function cancelRequest(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await requestService.cancelRequest(
    req.tenantId,
    req.requestId,
    student,
    String(req.params.id)
  );
  res.json(result);
}

export async function rejectRequest(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await requestService.rejectRequest(
    req.tenantId,
    req.requestId,
    student,
    String(req.params.id),
    req.body.reason
  );
  res.json(result);
}

export async function acceptRequest(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await requestService.acceptRequest(
    req.tenantId,
    req.requestId,
    student,
    String(req.params.id)
  );
  res.json(result);
}
