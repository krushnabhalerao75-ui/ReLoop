import type { Response } from 'express';
import { getVerifiedStudentFromReq } from '../middlewares/auth.ts';
import type { RequestWithContext } from '../middlewares/requestContext.ts';
import * as dashboardService from '../services/dashboard.service.ts';

export async function getDashboard(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await dashboardService.getStudentDashboard(req.tenantId, student);
  res.json(result);
}

export async function markAllNotificationsRead(
  req: RequestWithContext,
  res: Response
): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await dashboardService.markAllNotificationsRead(req.tenantId, student.id);
  res.json(result);
}

export async function markNotificationRead(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await dashboardService.markNotificationRead(
    req.tenantId,
    student.id,
    String(req.params.id)
  );
  res.json(result);
}

export async function createReport(req: RequestWithContext, res: Response): Promise<void> {
  const student = getVerifiedStudentFromReq(req);
  const result = await dashboardService.createReport(req.tenantId, student, req.body);
  res.status(201).json(result);
}
