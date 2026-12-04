import type { Response } from 'express';
import { extractBearerToken } from '../middlewares/auth.ts';
import type { RequestWithContext } from '../middlewares/requestContext.ts';
import * as authService from '../services/auth.service.ts';

export async function getDemoAccounts(req: RequestWithContext, res: Response): Promise<void> {
  const result = await authService.listDemoAccounts(req.tenantId);
  res.json(result);
}

export async function register(req: RequestWithContext, res: Response): Promise<void> {
  const result = await authService.registerStudent(req.tenantId, req.requestId, req.body);
  res.status(201).json(result);
}

export async function login(req: RequestWithContext, res: Response): Promise<void> {
  const result = await authService.loginStudent(req.tenantId, req.requestId, req.body);
  res.json(result);
}

export async function demoLogin(req: RequestWithContext, res: Response): Promise<void> {
  const result = await authService.loginDemoStudent(req.tenantId, req.body.userId);
  res.json(result);
}

export async function getAdminStatus(req: RequestWithContext, res: Response): Promise<void> {
  const result = await authService.getAdminAuthStatus(req.tenantId);
  res.json(result);
}

export async function claimAdmin(req: RequestWithContext, res: Response): Promise<void> {
  const result = await authService.claimAdminAccess(req.tenantId, req.requestId, req.body.password);
  res.status(201).json(result);
}

export async function adminLogin(req: RequestWithContext, res: Response): Promise<void> {
  const result = await authService.loginAdmin(req.tenantId, req.requestId, req.body.password);
  res.json(result);
}

export async function logout(req: RequestWithContext, res: Response): Promise<void> {
  const token = extractBearerToken(req);
  await authService.logoutSession(req.tenantId, token);
  res.json({ ok: true });
}

export async function getMe(req: RequestWithContext, res: Response): Promise<void> {
  const result = await authService.getCurrentSessionSummary(req.tenantId, req.auth);
  res.json(result);
}
