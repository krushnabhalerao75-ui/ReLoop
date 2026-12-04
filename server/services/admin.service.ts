import crypto from 'node:crypto';
import type { AdminStats } from '../../src/types/reloop.ts';
import { drainOutboxNow } from '../jobs/outboxWorker.ts';
import { getRepository } from '../repositories/index.ts';
import { ConflictError, NotFoundError } from '../utils/appError.ts';
import { signEvidenceAccessToken, verifyEvidenceAccessToken } from '../utils/crypto.ts';
import { resolvePrivateIdImagePath } from '../utils/mediaStorage.ts';
import { slugifyCategory } from '../utils/sanitize.ts';
import { emitAnalytics, emitAudit, mapStoredUserToPublic, queueNotification, toPublicUser } from './shared.ts';

export async function getAdminOverview(tenantId: string, includeDemo: boolean) {
  await drainOutboxNow(tenantId);
  const repo = getRepository();

  const [
    verifications,
    listings,
    users,
    reports,
    handovers,
    requests,
    reviews,
    categories,
    auditLogs,
    outboxCounts,
  ] = await Promise.all([
    repo.listVerifications(tenantId),
    repo.listAllListings(tenantId),
    repo.listUsers(tenantId),
    repo.listAllReports(tenantId),
    repo.listAllHandovers(tenantId),
    repo.listAllRequests(tenantId),
    repo.listAllReviews(tenantId),
    repo.listCategories(tenantId, false),
    repo.listAuditLogs(tenantId, 100),
    repo.getOutboxCounts(tenantId),
  ]);

  const scopedVerifications = includeDemo ? verifications : verifications.filter((v) => !v.isDemo);
  const scopedListings = includeDemo ? listings : listings.filter((l) => !l.isDemo);
  const scopedUsers = includeDemo ? users : users.filter((u) => !u.isDemo);
  const scopedReports = includeDemo ? reports : reports.filter((r) => !r.isDemo);
  const scopedHandovers = includeDemo ? handovers : handovers.filter((h) => !h.isDemo);
  const scopedRequests = includeDemo ? requests : requests.filter((r) => !r.isDemo);

  const pendingVers = scopedVerifications.filter((v) => v.status === 'Pending');
  const oldestVer = pendingVers.reduce<number | null>((oldest, v) => {
    const ageHrs = Math.max(0, Math.round((Date.now() - Date.parse(v.submittedAt)) / 3600_000));
    return oldest === null ? ageHrs : Math.max(oldest, ageHrs);
  }, null);

  const pendingListings = scopedListings.filter((l) => l.moderationStatus === 'Pending');
  const acceptedReqs = scopedRequests.filter((r) => r.status === 'Accepted').length;
  const eligibleHandovers = scopedHandovers.filter(
    (h) => !['Cancelled', 'Failed', 'NoShow'].includes(h.status)
  );
  const dualConfirmed = scopedHandovers.filter((h) => h.status === 'Completed').length;

  const stats: AdminStats = {
    tenantId,
    includeDemo,
    pendingVerifications: pendingVers.length,
    oldestVerificationHours: oldestVer,
    pendingListings: pendingListings.length,
    pendingSingleListings: pendingListings.filter((l) => l.format === 'single').length,
    pendingBundles: pendingListings.filter((l) => l.format === 'bundle').length,
    openReports: scopedReports.filter((r) => r.status === 'Open').length,
    dualConfirmedHandovers: dualConfirmed,
    totalApprovedListings: scopedListings.filter(
      (l) => l.moderationStatus === 'Approved' && l.availability === 'Open'
    ).length,
    totalVerifiedStudents: scopedUsers.filter(
      (u) => u.verificationStatus === 'Verified' && !u.isBlocked
    ).length,
    totalRequests: scopedRequests.length,
    requestAcceptanceRate:
      scopedRequests.length > 0 ? Math.round((acceptedReqs / scopedRequests.length) * 100) : 0,
    dualConfirmationRate:
      eligibleHandovers.length > 0
        ? Math.round((dualConfirmed / eligibleHandovers.length) * 100)
        : 0,
    clearanceApprovedCount: scopedListings.filter(
      (l) => l.moderationStatus === 'Approved' && l.isClearance && l.availability === 'Open'
    ).length,
    outboxPendingCount: outboxCounts.pending,
    outboxDeadLetterCount: outboxCounts.deadLetter,
  };

  const userStatsMap = await repo.getUserStatsMap(
    tenantId,
    users.map((u) => u.id)
  );

  return {
    stats,
    verifications: verifications.map(({ idImageFilename: _omit, ...rest }) => rest),
    listings,
    students: users.map((u) =>
      mapStoredUserToPublic(
        u,
        userStatsMap.get(u.id) || { completedHandoversCount: 0, averageRating: 5.0, reviewsCount: 0 }
      )
    ),
    reports,
    handovers,
    reviews,
    categories,
    auditLogs,
  };
}

export async function createVerificationEvidenceLink(
  tenantId: string,
  requestId: string,
  adminUid: string,
  verId: string
) {
  const repo = getRepository();
  const ver = await repo.findVerificationById(tenantId, verId);
  if (!ver || !ver.idImageFilename) {
    throw new NotFoundError('ID evidence not found.');
  }

  const signed = signEvidenceAccessToken(ver.id, adminUid, tenantId);
  await emitAudit({
    tenantId,
    requestId,
    actorId: adminUid,
    actorName: 'Admin Operator',
    actorRole: 'admin',
    action: 'ISSUED_ID_EVIDENCE_LINK',
    targetType: 'verification',
    targetId: ver.id,
    reason: `Short-lived signed evidence access link generated for ${ver.studentName}`,
  });

  return {
    url: `/api/admin/verifications/${ver.id}/evidence?sig=${encodeURIComponent(signed.token)}`,
    expiresAt: signed.expiresAt,
  };
}

export async function getAdminVerificationEvidencePath(
  tenantId: string,
  requestId: string,
  verId: string,
  actorId: string
): Promise<string> {
  const repo = getRepository();
  const ver = await repo.findVerificationById(tenantId, verId);
  if (!ver || !ver.idImageFilename) {
    throw new NotFoundError('ID evidence not found.');
  }
  const filePath = resolvePrivateIdImagePath(ver.idImageFilename);
  if (!filePath) {
    throw new NotFoundError('Private ID file missing.');
  }

  await emitAudit({
    tenantId,
    requestId,
    actorId,
    actorName: 'Admin Operator',
    actorRole: 'admin',
    action: 'VIEWED_ID_EVIDENCE',
    targetType: 'verification',
    targetId: ver.id,
    reason: `Admin inspected private ID image for ${ver.studentName}`,
  });

  return filePath;
}

export function verifyEvidenceSignature(
  sigToken: string,
  verificationId: string,
  tenantId: string
) {
  return verifyEvidenceAccessToken(sigToken, verificationId, tenantId);
}

export async function decideVerification(
  tenantId: string,
  requestId: string,
  adminUid: string,
  verId: string,
  input: { decision: 'Verified' | 'Rejected'; reason: string }
) {
  const repo = getRepository();
  const nowIso = new Date().toISOString();
  const result = await repo.decideVerification(
    tenantId,
    verId,
    input.decision,
    'Admin Operator',
    input.reason || null,
    nowIso
  );
  if (!result) {
    throw new NotFoundError('Verification submission or student account not found.');
  }

  const { verification, user, previousStatus } = result;
  const { idImageFilename: _omit, ...safeVer } = verification;

  await Promise.all([
    queueNotification({
      tenantId,
      userId: user.id,
      eventKey: `ver-decision:${verification.id}:${input.decision}`,
      type: 'verification',
      title: input.decision === 'Verified' ? 'Student ID Verified' : 'Verification Rejected',
      body:
        input.decision === 'Verified'
          ? user.isBlocked
            ? 'Your student ID was verified, but your account remains blocked.'
            : 'Your MET IOM ID was verified. You can now post listings and submit requests.'
          : `Your verification was rejected: ${input.reason}`,
      linkTab: 'auth',
      linkId: verification.id,
    }),
    emitAudit({
      tenantId,
      requestId,
      actorId: adminUid,
      actorName: 'Admin Operator',
      actorRole: 'admin',
      action: `VERIFICATION_${input.decision.toUpperCase()}`,
      targetType: 'verification',
      targetId: verification.id,
      previousState: previousStatus,
      newState: input.decision,
      reason: input.reason || 'College ID verified against enrolment details.',
    }),
    emitAnalytics(
      tenantId,
      'verification_decided',
      adminUid,
      { submission_id: verification.id, decision: input.decision },
      verification.isDemo
    ),
  ]);

  return {
    verification: safeVer,
    user: await toPublicUser(user),
  };
}

export async function decideListing(
  tenantId: string,
  requestId: string,
  adminUid: string,
  listingId: string,
  input: { decision: 'Approved' | 'Rejected' | 'Removed'; reason: string }
) {
  const repo = getRepository();
  const existing = await repo.findListingById(tenantId, listingId);
  if (!existing) {
    throw new NotFoundError('Listing not found.');
  }

  const nowIso = new Date().toISOString();
  const moderationReason = input.reason || 'Approved for MET IOM campus discovery.';
  const patch: Record<string, unknown> = {
    moderationStatus: input.decision,
    moderationReason,
    moderatedBy: 'Admin Operator',
    moderatedAt: nowIso,
    updatedAt: nowIso,
  };
  if (input.decision === 'Approved') {
    patch.approvedAt = nowIso;
  }

  const updated = (await repo.updateListing(tenantId, listingId, patch))!;

  const sideEffects: Promise<void>[] = [
    queueNotification({
      tenantId,
      userId: updated.ownerId,
      eventKey: `lst-decision:${updated.id}:${input.decision}:${nowIso.slice(0, 16)}`,
      type: 'moderation',
      title: `Listing ${input.decision}`,
      body:
        input.decision === 'Approved'
          ? `Your listing "${updated.title}" is now approved and live in Browse.`
          : `Your listing "${updated.title}" was marked ${input.decision}: ${input.reason}`,
      linkTab: 'dashboard',
      linkId: updated.id,
    }),
    emitAudit({
      tenantId,
      requestId,
      actorId: adminUid,
      actorName: 'Admin Operator',
      actorRole: 'admin',
      action: `LISTING_${input.decision.toUpperCase()}`,
      targetType: 'listing',
      targetId: updated.id,
      previousState: existing.moderationStatus,
      newState: input.decision,
      reason: moderationReason,
    }),
  ];

  if (input.decision === 'Approved') {
    sideEffects.push(
      emitAnalytics(
        tenantId,
        'listing_approved',
        adminUid,
        { listing_id: updated.id },
        updated.isDemo
      )
    );
  }

  await Promise.all(sideEffects);
  return { listing: updated };
}

export async function setStudentBlockStatus(
  tenantId: string,
  requestId: string,
  adminUid: string,
  studentId: string,
  input: { isBlocked: boolean; reason: string }
) {
  const repo = getRepository();
  const existing = await repo.findUserById(tenantId, studentId);
  if (!existing || existing.role !== 'student') {
    throw new NotFoundError('Student not found.');
  }

  const prev = existing.isBlocked ? 'Blocked' : 'Active';
  const updated = (await repo.updateUser(tenantId, studentId, {
    isBlocked: input.isBlocked,
    blockReason: input.isBlocked ? input.reason : null,
  }))!;

  await Promise.all([
    queueNotification({
      tenantId,
      userId: updated.id,
      eventKey: `usr-block:${updated.id}:${input.isBlocked}:${Date.now()}`,
      type: 'system',
      title: input.isBlocked ? 'Account restricted' : 'Account access restored',
      body: input.isBlocked
        ? `Your ReLoop privileges were restricted: ${input.reason}`
        : `Your ReLoop access was restored by administration: ${input.reason}`,
      linkTab: 'dashboard',
    }),
    emitAudit({
      tenantId,
      requestId,
      actorId: adminUid,
      actorName: 'Admin Operator',
      actorRole: 'admin',
      action: input.isBlocked ? 'STUDENT_BLOCKED' : 'STUDENT_UNBLOCKED',
      targetType: 'user',
      targetId: updated.id,
      previousState: prev,
      newState: input.isBlocked ? 'Blocked' : 'Active',
      reason: input.reason,
    }),
  ]);

  return { student: await toPublicUser(updated) };
}

export async function resolveReport(
  tenantId: string,
  requestId: string,
  adminUid: string,
  reportId: string,
  input: {
    status: 'Resolved' | 'Dismissed';
    resolutionNote: string;
    removeTargetListing: boolean;
  }
) {
  const repo = getRepository();
  const nowIso = new Date().toISOString();
  const res = await repo.resolveReportAndOptionalListing(
    tenantId,
    reportId,
    input.status,
    input.resolutionNote,
    'Admin Operator',
    input.removeTargetListing,
    nowIso
  );
  if (!res) {
    throw new NotFoundError('Report not found.');
  }

  await emitAudit({
    tenantId,
    requestId,
    actorId: adminUid,
    actorName: 'Admin Operator',
    actorRole: 'admin',
    action: `REPORT_${input.status.toUpperCase()}`,
    targetType: 'report',
    targetId: res.report.id,
    previousState: res.previousStatus,
    newState: input.status,
    reason: input.resolutionNote,
  });

  return { report: res.report };
}

export async function forceHandoverAction(
  tenantId: string,
  requestId: string,
  adminUid: string,
  handoverId: string,
  input: { action: 'force_complete' | 'reopen_listing'; reason: string }
) {
  const repo = getRepository();
  const nowIso = new Date().toISOString();
  const { handover, previousStatus } = await repo.adminForceHandoverAtomic(
    tenantId,
    handoverId,
    input.action,
    input.reason,
    nowIso
  );

  await emitAudit({
    tenantId,
    requestId,
    actorId: adminUid,
    actorName: 'Admin Operator',
    actorRole: 'admin',
    action: `ADMIN_HANDOVER_${input.action.toUpperCase()}`,
    targetType: 'handover',
    targetId: handover.id,
    previousState: previousStatus,
    newState: handover.status,
    reason: input.reason,
  });

  return { handover };
}

export async function moderateReview(
  tenantId: string,
  requestId: string,
  adminUid: string,
  reviewId: string,
  input: { isHidden: boolean; reason: string }
) {
  const repo = getRepository();
  const existing = await repo.findReviewById(tenantId, reviewId);
  if (!existing) {
    throw new NotFoundError('Review not found.');
  }

  const prev = existing.isHidden ? 'Hidden' : 'Visible';
  const updated = (await repo.updateReview(tenantId, reviewId, {
    isHidden: input.isHidden,
    moderationReason: input.reason,
    moderatedBy: 'Admin Operator',
  }))!;

  await emitAudit({
    tenantId,
    requestId,
    actorId: adminUid,
    actorName: 'Admin Operator',
    actorRole: 'admin',
    action: input.isHidden ? 'REVIEW_HIDDEN' : 'REVIEW_RESTORED',
    targetType: 'review',
    targetId: updated.id,
    previousState: prev,
    newState: input.isHidden ? 'Hidden' : 'Visible',
    reason: input.reason,
  });

  return { review: updated };
}

export async function createCategory(
  tenantId: string,
  requestId: string,
  adminUid: string,
  name: string
) {
  const repo = getRepository();
  const slug = slugifyCategory(name) || `cat-${crypto.randomUUID().slice(0, 4)}`;
  const existing = await repo.findCategoryByNameOrSlug(tenantId, name, slug);
  if (existing) {
    throw new ConflictError('Category already exists.');
  }

  const category = await repo.createCategory(tenantId, {
    id: `cat-${crypto.randomUUID().slice(0, 6)}`,
    tenantId,
    name,
    slug,
    isActive: true,
    createdAt: new Date().toISOString(),
  });

  await emitAudit({
    tenantId,
    requestId,
    actorId: adminUid,
    actorName: 'Admin Operator',
    actorRole: 'admin',
    action: 'CATEGORY_CREATED',
    targetType: 'category',
    targetId: category.id,
    newState: category.name,
  });

  return { category };
}

export async function updateCategory(
  tenantId: string,
  requestId: string,
  adminUid: string,
  catId: string,
  input: { isActive?: boolean; name?: string }
) {
  const repo = getRepository();
  const existing = await repo.findCategoryById(tenantId, catId);
  if (!existing) {
    throw new NotFoundError('Category not found.');
  }

  const prev = existing.isActive ? 'Active' : 'Inactive';
  const patch: Partial<typeof existing> = {};
  if (input.isActive !== undefined) patch.isActive = input.isActive;
  if (input.name !== undefined) {
    patch.name = input.name;
    patch.slug = slugifyCategory(input.name) || existing.slug;
  }

  const updated = (await repo.updateCategory(tenantId, catId, patch))!;

  await emitAudit({
    tenantId,
    requestId,
    actorId: adminUid,
    actorName: 'Admin Operator',
    actorRole: 'admin',
    action: 'CATEGORY_UPDATED',
    targetType: 'category',
    targetId: updated.id,
    previousState: prev,
    newState: updated.isActive ? 'Active' : 'Inactive',
  });

  return { category: updated };
}
