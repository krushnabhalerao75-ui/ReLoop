import crypto from 'node:crypto';
import { drainOutboxNow } from '../jobs/outboxWorker.ts';
import { getRepository } from '../repositories/index.ts';
import type { StoredUser } from '../repositories/types.ts';
import { NotFoundError } from '../utils/appError.ts';
import { emitAnalytics, toPublicUser } from './shared.ts';

export async function getStudentDashboard(tenantId: string, user: StoredUser) {
  await drainOutboxNow(tenantId);
  const repo = getRepository();
  const uid = user.id;

  const [
    pubUser,
    myListings,
    favorites,
    sentRequests,
    receivedRequests,
    handovers,
    notifications,
    reviews,
    myReviews,
  ] = await Promise.all([
    toPublicUser(user),
    repo.listListingsByOwner(tenantId, uid),
    repo.listFavoriteListingsByUser(tenantId, uid),
    repo.listRequestsByRequester(tenantId, uid),
    repo.listRequestsBySeller(tenantId, uid),
    repo.listHandoversForUser(tenantId, uid),
    repo.listNotificationsByUser(tenantId, uid),
    repo.listReviewsForUser(tenantId, uid),
    repo.listReviewsByReviewer(tenantId, uid),
  ]);

  return {
    user: pubUser,
    myListings,
    favorites,
    sentRequests,
    receivedRequests,
    handovers,
    notifications,
    reviews,
    myReviewsGivenIds: myReviews.map((r) => r.handoverId),
  };
}

export async function markAllNotificationsRead(tenantId: string, userId: string) {
  await drainOutboxNow(tenantId);
  const repo = getRepository();
  await repo.markAllNotificationsRead(tenantId, userId);
  return { ok: true };
}

export async function markNotificationRead(
  tenantId: string,
  userId: string,
  notificationId: string
) {
  await drainOutboxNow(tenantId);
  const repo = getRepository();
  await repo.markNotificationRead(tenantId, userId, notificationId);
  return { ok: true };
}

export async function createReport(
  tenantId: string,
  user: StoredUser,
  input: {
    targetType: 'listing' | 'user' | 'review';
    targetId: string;
    reasonCategory: string;
    details: string;
  }
) {
  const repo = getRepository();
  let targetLabel = input.targetId;

  if (input.targetType === 'listing') {
    const l = await repo.findListingById(tenantId, input.targetId);
    if (!l) throw new NotFoundError('Reported listing not found.');
    targetLabel = `${l.title} (${l.code})`;
  } else if (input.targetType === 'user') {
    const u = await repo.findUserById(tenantId, input.targetId);
    if (!u) throw new NotFoundError('Reported user not found.');
    targetLabel = u.fullName;
  } else if (input.targetType === 'review') {
    const r = await repo.findReviewById(tenantId, input.targetId);
    if (!r) throw new NotFoundError('Reported review not found.');
    targetLabel = `Review on ${r.listingTitle}`;
  }

  const report = await repo.createReport(tenantId, {
    id: `rep-${crypto.randomUUID().slice(0, 8)}`,
    tenantId,
    targetType: input.targetType,
    targetId: input.targetId,
    targetLabel,
    reporterId: user.id,
    reporterName: user.fullName,
    reasonCategory: input.reasonCategory,
    details: input.details,
    status: 'Open',
    resolutionNote: null,
    resolvedBy: null,
    resolvedAt: null,
    isDemo: user.isDemo,
    createdAt: new Date().toISOString(),
  });

  await emitAnalytics(
    tenantId,
    'report_submitted',
    user.id,
    { report_id: report.id, target_type: input.targetType, category: input.reasonCategory },
    user.isDemo
  );

  return { report };
}
