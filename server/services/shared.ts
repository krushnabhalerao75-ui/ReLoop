import crypto from 'node:crypto';
import type { NotificationItem, PublicUser } from '../../src/types/reloop.ts';
import { scheduleOutboxDrain } from '../jobs/outboxWorker.ts';
import { getRepository } from '../repositories/index.ts';
import type { StoredUser, UserStats } from '../repositories/types.ts';

export function mapStoredUserToPublic(user: StoredUser, stats: UserStats): PublicUser {
  return {
    id: user.id,
    tenantId: user.tenantId,
    fullName: user.fullName,
    enrolmentNumber: user.enrolmentNumber,
    email: user.email,
    programBatch: user.programBatch,
    role: user.role,
    verificationStatus: user.verificationStatus,
    isBlocked: user.isBlocked,
    blockReason: user.blockReason,
    preferredSpot: user.preferredSpot,
    bio: user.bio,
    completedHandoversCount: stats.completedHandoversCount,
    averageRating: stats.averageRating,
    reviewsCount: stats.reviewsCount,
    isDemo: user.isDemo,
    createdAt: user.createdAt,
  };
}

export async function toPublicUser(user: StoredUser): Promise<PublicUser> {
  const repo = getRepository();
  const stats = await repo.getUserStats(user.tenantId, user.id);
  return mapStoredUserToPublic(user, stats);
}

export async function emitAudit(input: {
  tenantId: string;
  requestId?: string | null;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  previousState?: string | null;
  newState?: string | null;
  reason?: string | null;
}): Promise<void> {
  const repo = getRepository();
  await repo.appendAuditLog(input.tenantId, {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    tenantId: input.tenantId,
    requestId: input.requestId ?? null,
    actorId: input.actorId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    previousState: input.previousState ?? null,
    newState: input.newState ?? null,
    reason: input.reason ?? null,
    timestamp: new Date().toISOString(),
  });
}

export async function queueNotification(input: {
  tenantId: string;
  userId: string;
  eventKey: string;
  type: NotificationItem['type'];
  title: string;
  body: string;
  linkTab: string;
  linkId?: string | null;
}): Promise<void> {
  const repo = getRepository();
  await repo.enqueueOutboxNotification(input.tenantId, {
    id: `out-${crypto.randomUUID().slice(0, 8)}`,
    tenantId: input.tenantId,
    eventType: 'deliver_notification',
    eventKey: input.eventKey,
    payload: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      linkTab: input.linkTab,
      linkId: input.linkId ?? null,
    },
    status: 'Pending',
    attempts: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
    processedAt: null,
  });
  scheduleOutboxDrain(input.tenantId);
}

export async function emitAnalytics(
  tenantId: string,
  eventName: string,
  userId: string | null,
  properties: Record<string, string | number | boolean | null>,
  isDemo = false
): Promise<void> {
  const repo = getRepository();
  await repo.appendAnalyticsEvent(tenantId, {
    id: `evt-${crypto.randomUUID().slice(0, 8)}`,
    tenantId,
    eventName,
    userId,
    properties,
    isDemo,
    timestamp: new Date().toISOString(),
  });
}
