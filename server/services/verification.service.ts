import crypto from 'node:crypto';
import { getRepository } from '../repositories/index.ts';
import type { StoredUser } from '../repositories/types.ts';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/appError.ts';
import { resolvePrivateIdImagePath, saveValidatedPrivateIdImage } from '../utils/mediaStorage.ts';
import { emitAnalytics, emitAudit, toPublicUser } from './shared.ts';

export async function getVerificationStatus(tenantId: string, user: StoredUser) {
  const repo = getRepository();
  const submissions = await repo.listVerificationsByUser(tenantId, user.id);
  const latest = submissions[0] || null;
  return {
    verificationStatus: user.verificationStatus,
    isBlocked: user.isBlocked,
    blockReason: user.blockReason,
    latestSubmission: latest
      ? {
          id: latest.id,
          tenantId: latest.tenantId,
          enrolmentNumber: latest.enrolmentNumber,
          programBatch: latest.programBatch,
          status: latest.status,
          submittedAt: latest.submittedAt,
          reviewedAt: latest.reviewedAt,
          rejectionReason: latest.rejectionReason,
          hasIdImage: latest.hasIdImage,
        }
      : null,
  };
}

export async function submitVerification(
  tenantId: string,
  requestId: string,
  user: StoredUser,
  input: {
    enrolmentNumber?: string;
    programBatch?: string;
    idCardImage: string;
  }
) {
  if (user.isBlocked) {
    throw new ForbiddenError('Blocked accounts cannot submit verification.');
  }
  if (user.verificationStatus === 'Verified') {
    throw new ValidationError('Your student account is already Verified.');
  }

  const enrolmentNumber = input.enrolmentNumber || user.enrolmentNumber;
  const programBatch = input.programBatch || user.programBatch;

  if (!/^[A-Z0-9-]{6,32}$/.test(enrolmentNumber)) {
    throw new ValidationError('Valid enrolment number is required.');
  }

  const repo = getRepository();
  if (enrolmentNumber !== user.enrolmentNumber) {
    const existing = await repo.findUserByEnrolment(tenantId, enrolmentNumber);
    if (existing && existing.id !== user.id) {
      throw new ValidationError('This enrolment number belongs to another account.');
    }
  }

  const idImageFilename = saveValidatedPrivateIdImage(user.id, input.idCardImage);

  const submission = {
    id: `ver-${crypto.randomUUID().slice(0, 8)}`,
    tenantId,
    userId: user.id,
    studentName: user.fullName,
    enrolmentNumber,
    programBatch,
    email: user.email,
    status: 'Pending' as const,
    submittedAt: new Date().toISOString(),
    reviewedAt: null,
    reviewedBy: null,
    rejectionReason: null,
    hasIdImage: true,
    idImageFilename,
    isDemo: user.isDemo,
  };

  const result = await repo.createVerificationAndMarkPending(tenantId, submission, {
    enrolmentNumber,
    programBatch,
  });

  await Promise.all([
    emitAudit({
      tenantId,
      requestId,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: 'student',
      action: 'VERIFICATION_SUBMITTED',
      targetType: 'verification',
      targetId: submission.id,
      previousState: user.verificationStatus,
      newState: 'Pending',
    }),
    emitAnalytics(
      tenantId,
      'verification_submitted',
      user.id,
      { submission_id: submission.id },
      user.isDemo
    ),
  ]);

  return {
    user: await toPublicUser(result.user),
    submission: {
      id: result.submission.id,
      tenantId: result.submission.tenantId,
      status: result.submission.status,
      submittedAt: result.submission.submittedAt,
      hasIdImage: result.submission.hasIdImage,
    },
  };
}

export async function getOwnVerificationEvidenceFilePath(
  tenantId: string,
  userId: string
): Promise<string> {
  const repo = getRepository();
  const submissions = await repo.listVerificationsByUser(tenantId, userId);
  const latestWithImage = submissions.find((v) => v.idImageFilename);
  if (!latestWithImage || !latestWithImage.idImageFilename) {
    throw new NotFoundError('No verification ID image found.');
  }
  const filePath = resolvePrivateIdImagePath(latestWithImage.idImageFilename);
  if (!filePath) {
    throw new NotFoundError('ID image file not found.');
  }
  return filePath;
}
