import type { Response } from 'express';
import type { RequestWithContext } from '../middlewares/requestContext.ts';
import * as systemService from '../services/system.service.ts';

export async function getHealth(req: RequestWithContext, res: Response): Promise<void> {
  const payload = await systemService.getHealthStatus(req.tenantId);
  res.status(payload.status === 'ok' ? 200 : 503).json(payload);
}

export async function getConfig(req: RequestWithContext, res: Response): Promise<void> {
  const payload = await systemService.getPublicConfig(req.tenantId);
  res.json(payload);
}
