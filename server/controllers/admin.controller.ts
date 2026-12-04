import type { Response } from 'express';
import { resolveAuthContext } from '../middlewares/auth.ts';
import type { RequestWithContext } from '../middlewares/requestContext.ts';
import * as adminService from '../services/admin.service.ts';
import { ForbiddenError, UnauthorizedError } from '../utils/appError.ts';

export async function getOverview(req: RequestWithContext, res: Response): Promise<void> {
  const includeDemo = req.query.includeDemo !== 'false';
  const result = await adminService.getAdminOverview(req.tenantId, includeDemo);
  res.json(result);
}

export async function createEvidenceLink(req: RequestWithContext, res: Response): Promise<void> {
  const result = await adminService.createVerificationEvidenceLink(
    req.tenantId,
    req.requestId,
    req.auth!.uid,
    String(req.params.id)
  );
  res.json(result);
}

export async function serveEvidence(req: RequestWithContext, res: Response): Promise<void> {
  const verId = String(req.params.id);
  const sigToken = typeof req.query.sig === 'string' ? req.query.sig : '';
  let actorId = '';

  if (sigToken) {
    const verified = adminService.verifyEvidenceSignature(sigToken, verId, req.tenantId);
    if (!verified) {
      throw new UnauthorizedError('Invalid or expired evidence access signature.');
    }
    actorId = verified.actorId;
  } else {
    const auth = await resolveAuthContext(req);
    if (!auth) {
      throw new UnauthorizedError('Authentication required. Please sign in.');
    }
    if (auth.role !== 'admin') {
      throw new ForbiddenError('Administrator privileges required.');
    }
    actorId = auth.uid;
  }

  const filePath = await adminService.getAdminVerificationEvidencePath(
    req.tenantId,
    req.requestId,
    verId,
    actorId
  );
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(filePath);
}

export async function decideVerification(req: RequestWithContext, res: Response): Promise<void> {
  const result = await adminService.decideVerification(
    req.tenantId,
    req.requestId,
    req.auth!.uid,
    String(req.params.id),
    req.body
  );
  res.json(result);
}

export async function decideListing(req: RequestWithContext, res: Response): Promise<void> {
  const result = await adminService.decideListing(
    req.tenantId,
    req.requestId,
    req.auth!.uid,
    String(req.params.id),
    req.body
  );
  res.json(result);
}

export async function blockStudent(req: RequestWithContext, res: Response): Promise<void> {
  const result = await adminService.setStudentBlockStatus(
    req.tenantId,
    req.requestId,
    req.auth!.uid,
    String(req.params.id),
    req.body
  );
  res.json(result);
}

export async function resolveReport(req: RequestWithContext, res: Response): Promise<void> {
  const result = await adminService.resolveReport(
    req.tenantId,
    req.requestId,
    req.auth!.uid,
    String(req.params.id),
    req.body
  );
  res.json(result);
}

export async function forceHandoverAction(req: RequestWithContext, res: Response): Promise<void> {
  const result = await adminService.forceHandoverAction(
    req.tenantId,
    req.requestId,
    req.auth!.uid,
    String(req.params.id),
    req.body
  );
  res.json(result);
}

export async function moderateReview(req: RequestWithContext, res: Response): Promise<void> {
  const result = await adminService.moderateReview(
    req.tenantId,
    req.requestId,
    req.auth!.uid,
    String(req.params.id),
    req.body
  );
  res.json(result);
}

export async function createCategory(req: RequestWithContext, res: Response): Promise<void> {
  const result = await adminService.createCategory(
    req.tenantId,
    req.requestId,
    req.auth!.uid,
    req.body.name
  );
  res.status(201).json(result);
}

export async function updateCategory(req: RequestWithContext, res: Response): Promise<void> {
  const result = await adminService.updateCategory(
    req.tenantId,
    req.requestId,
    req.auth!.uid,
    String(req.params.id),
    req.body
  );
  res.json(result);
}
