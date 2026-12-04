import crypto from 'node:crypto';
import type { Handover } from '../../src/types/reloop.ts';
import { CLOSED_HANDOVER_STATUSES } from '../constants/domain.ts';
import { getRepository } from '../repositories/index.ts';
import type { StoredUser } from '../repositories/types.ts';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/appError.ts';
import { emitAnalytics, emitAudit, queueNotification } from './shared.ts';

export async function updateHandoverPlan(
  tenantId: string,
  student: StoredUser,
  handoverId: string,
  input: {
    campusLocation?: string;
    plannedWindow?: string;
    notes?: string;
  }
) {
  const repo = getRepository();
  const [ho, tenantConfig] = await Promise.all([
    repo.findHandoverById(tenantId, handoverId),
    repo.getTenantConfig(tenantId),
  ]);
  if (!ho) {
    throw new NotFoundError('Handover not found.');
  }
  if (ho.buyerId !== student.id && ho.sellerId !== student.id) {
    throw new ForbiddenError('Only accepted handover participants can update details.');
  }
  if (CLOSED_HANDOVER_STATUSES.has(ho.status)) {
    throw new ConflictError('Closed handovers cannot be modified.');
  }

  const patch: Partial<Handover> = { updatedAt: new Date().toISOString() };
  if (input.campusLocation && tenantConfig.campusZones.includes(input.campusLocation)) {
    patch.campusLocation = input.campusLocation;
  }
  if (input.plannedWindow !== undefined) {
    patch.plannedWindow = input.plannedWindow;
  }
  if (input.notes !== undefined) {
    patch.notes = input.notes;
  }

  const updated = await repo.updateHandoverPlan(tenantId, ho.id, patch);
  return { handover: updated };
}

export async function confirmHandover(
  tenantId: string,
  requestIdHeader: string,
  student: StoredUser,
  handoverId: string
) {
  const repo = getRepository();
  const nowIso = new Date().toISOString();
  const { handover, previousStatus, newlyConfirmedParty, becameCompleted } =
    await repo.confirmHandoverAtomic(tenantId, handoverId, student.id, nowIso);

  const sideEffects: Promise<void>[] = [];

  if (becameCompleted) {
    sideEffects.push(
      queueNotification({
        tenantId,
        userId: handover.buyerId,
        eventKey: `ho-completed:${handover.id}`,
        type: 'handover',
        title: 'Handover dual-confirmed',
        body: `Both parties confirmed ${handover.listingTitle}. You can now submit a review.`,
        linkTab: 'my-requests',
        linkId: handover.id,
      }),
      queueNotification({
        tenantId,
        userId: handover.sellerId,
        eventKey: `ho-completed:${handover.id}`,
        type: 'handover',
        title: 'Handover dual-confirmed',
        body: `Both parties confirmed ${handover.listingTitle}. You can now submit a review.`,
        linkTab: 'my-requests',
        linkId: handover.id,
      }),
      emitAnalytics(
        tenantId,
        'handover_completed',
        student.id,
        { handover_id: handover.id },
        handover.isDemo
      )
    );
  } else if (newlyConfirmedParty === 'buyer') {
    sideEffects.push(
      queueNotification({
        tenantId,
        userId: handover.sellerId,
        eventKey: `ho-buyer-confirm:${handover.id}`,
        type: 'handover',
        title: 'Buyer confirmed handover',
        body: `${handover.buyerName} confirmed handover for ${handover.listingTitle}. Please confirm to complete.`,
        linkTab: 'my-requests',
        linkId: handover.id,
      })
    );
  } else if (newlyConfirmedParty === 'seller') {
    sideEffects.push(
      queueNotification({
        tenantId,
        userId: handover.buyerId,
        eventKey: `ho-seller-confirm:${handover.id}`,
        type: 'handover',
        title: 'Seller confirmed handover',
        body: `${handover.sellerName} confirmed handover for ${handover.listingTitle}. Please confirm to complete.`,
        linkTab: 'my-requests',
        linkId: handover.id,
      })
    );
  }

  if (newlyConfirmedParty) {
    sideEffects.push(
      emitAudit({
        tenantId,
        requestId: requestIdHeader,
        actorId: student.id,
        actorName: student.fullName,
        actorRole: 'student',
        action: 'HANDOVER_PARTY_CONFIRMED',
        targetType: 'handover',
        targetId: handover.id,
        previousState: previousStatus,
        newState: handover.status,
      }),
      emitAnalytics(
        tenantId,
        'handover_confirmed_by_party',
        student.id,
        { handover_id: handover.id, party_role: newlyConfirmedParty },
        handover.isDemo
      )
    );
  }

  await Promise.all(sideEffects);
  return { handover };
}

export async function recordHandoverOutcome(
  tenantId: string,
  requestIdHeader: string,
  student: StoredUser,
  handoverId: string,
  input: { outcome: 'Cancelled' | 'Failed' | 'NoShow'; reason: string }
) {
  const repo = getRepository();
  const existing = await repo.findHandoverById(tenantId, handoverId);
  if (!existing) {
    throw new NotFoundError('Handover not found.');
  }
  if (existing.buyerId !== student.id && existing.sellerId !== student.id) {
    throw new ForbiddenError('Only handover participants can report an outcome.');
  }

  const nowIso = new Date().toISOString();
  const { handover, previousStatus } = await repo.recordHandoverOutcomeAtomic(
    tenantId,
    handoverId,
    input.outcome,
    input.reason,
    nowIso
  );

  const otherUserId = handover.buyerId === student.id ? handover.sellerId : handover.buyerId;
  await Promise.all([
    queueNotification({
      tenantId,
      userId: otherUserId,
      eventKey: `ho-outcome:${handover.id}:${input.outcome}`,
      type: 'handover',
      title: `Handover marked ${input.outcome}`,
      body: `${student.fullName} marked handover for ${handover.listingTitle} as ${input.outcome}: ${input.reason}`,
      linkTab: 'my-requests',
      linkId: handover.id,
    }),
    emitAudit({
      tenantId,
      requestId: requestIdHeader,
      actorId: student.id,
      actorName: student.fullName,
      actorRole: 'student',
      action: `HANDOVER_${input.outcome.toUpperCase()}`,
      targetType: 'handover',
      targetId: handover.id,
      previousState: previousStatus,
      newState: input.outcome,
      reason: input.reason,
    }),
  ]);

  return { handover };
}

export async function createReview(
  tenantId: string,
  student: StoredUser,
  input: { handoverId: string; rating: number; comment: string }
) {
  const repo = getRepository();
  const ho = await repo.findHandoverById(tenantId, input.handoverId);
  if (!ho) {
    throw new NotFoundError('Handover not found.');
  }
  if (ho.buyerId !== student.id && ho.sellerId !== student.id) {
    throw new ForbiddenError('Only handover participants can submit a review.');
  }
  if (ho.status !== 'Completed') {
    throw new ForbiddenError(
      'Reviews unlock only after both buyer and seller confirm handover completion.'
    );
  }

  const existing = await repo.findReviewByHandoverAndReviewer(tenantId, ho.id, student.id);
  if (existing) {
    throw new ConflictError('You have already reviewed this handover.');
  }

  const isBuyer = ho.buyerId === student.id;
  const targetUserId = isBuyer ? ho.sellerId : ho.buyerId;
  const targetUserName = isBuyer ? ho.sellerName : ho.buyerName;

  const review = await repo.createReview(tenantId, {
    id: `rev-${crypto.randomUUID().slice(0, 8)}`,
    tenantId,
    handoverId: ho.id,
    listingId: ho.listingId,
    listingTitle: ho.listingTitle,
    reviewerId: student.id,
    reviewerName: student.fullName,
    targetUserId,
    targetUserName,
    rating: Math.round(input.rating),
    comment: input.comment,
    isHidden: false,
    moderationReason: null,
    moderatedBy: null,
    isDemo: ho.isDemo,
    createdAt: new Date().toISOString(),
  });

  await Promise.all([
    queueNotification({
      tenantId,
      userId: targetUserId,
      eventKey: `rev-created:${review.id}`,
      type: 'review',
      title: 'New handover review',
      body: `${student.fullName} left a ${review.rating}★ review for ${ho.listingTitle}.`,
      linkTab: 'dashboard',
      linkId: review.id,
    }),
    emitAnalytics(
      tenantId,
      'review_submitted',
      student.id,
      { review_id: review.id, handover_id: ho.id },
      ho.isDemo
    ),
  ]);

  return { review };
}
