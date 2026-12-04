import crypto from 'node:crypto';
import type { ListingRequest } from '../../src/types/reloop.ts';
import { getRepository } from '../repositories/index.ts';
import type { StoredUser } from '../repositories/types.ts';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../utils/appError.ts';
import { emitAnalytics, emitAudit, queueNotification } from './shared.ts';

export async function createRequest(
  tenantId: string,
  requestId: string,
  student: StoredUser,
  input: {
    listingId: string;
    handoverSlot: string;
    swapOffer: string;
    note: string;
  }
) {
  const repo = getRepository();
  const listing = await repo.findListingById(tenantId, input.listingId);

  if (!listing || listing.moderationStatus !== 'Approved') {
    throw new NotFoundError('Listing is not available for requests.');
  }
  if (listing.ownerId === student.id) {
    throw new ValidationError('You cannot submit a request on your own listing.');
  }
  if (listing.availability !== 'Open') {
    throw new ConflictError(
      `This listing is currently ${listing.availability} and cannot accept new requests.`
    );
  }
  if (listing.type === 'Exchange' && input.swapOffer.trim().length < 2) {
    throw new ValidationError('Please specify the item you are offering to swap.');
  }

  const nowIso = new Date().toISOString();
  const newReq: ListingRequest = {
    id: `req-${crypto.randomUUID().slice(0, 8)}`,
    tenantId,
    listingId: listing.id,
    listingTitle: listing.title,
    listingCode: listing.code,
    listingType: listing.type,
    listingFormat: listing.format,
    listingPriceInr: listing.priceInr,
    listingImage: listing.images[0] || '',
    sellerId: listing.ownerId,
    sellerName: listing.ownerName,
    requesterId: student.id,
    requesterName: student.fullName,
    requesterBatch: student.programBatch,
    requesterVerified: true,
    handoverSlot: input.handoverSlot,
    swapOffer: listing.type === 'Exchange' ? input.swapOffer : null,
    note: input.note,
    status: 'Pending',
    decisionReason: null,
    isDemo: student.isDemo,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const created = await repo.createRequest(tenantId, newReq);

  await Promise.all([
    queueNotification({
      tenantId,
      userId: listing.ownerId,
      eventKey: `req-created:${created.id}`,
      type: 'request',
      title: 'New request received',
      body: `${student.fullName} requested your ${listing.title}.`,
      linkTab: 'my-requests',
      linkId: created.id,
    }),
    emitAudit({
      tenantId,
      requestId,
      actorId: student.id,
      actorName: student.fullName,
      actorRole: 'student',
      action: 'REQUEST_SUBMITTED',
      targetType: 'request',
      targetId: created.id,
      newState: 'Pending',
    }),
    emitAnalytics(
      tenantId,
      'request_submitted',
      student.id,
      { request_id: created.id, target_id: listing.id, listing_type: listing.type },
      student.isDemo
    ),
  ]);

  return { request: created };
}

export async function cancelRequest(
  tenantId: string,
  requestIdHeader: string,
  student: StoredUser,
  reqId: string
) {
  const repo = getRepository();
  const updated = await repo.cancelPendingRequest(
    tenantId,
    reqId,
    student.id,
    new Date().toISOString()
  );
  if (!updated) {
    throw new NotFoundError('Request not found.');
  }

  await emitAudit({
    tenantId,
    requestId: requestIdHeader,
    actorId: student.id,
    actorName: student.fullName,
    actorRole: 'student',
    action: 'REQUEST_CANCELLED',
    targetType: 'request',
    targetId: updated.id,
    previousState: 'Pending',
    newState: 'Cancelled',
  });

  return { request: updated };
}

export async function rejectRequest(
  tenantId: string,
  requestIdHeader: string,
  student: StoredUser,
  reqId: string,
  reason: string
) {
  const repo = getRepository();
  const updated = await repo.rejectPendingRequest(
    tenantId,
    reqId,
    student.id,
    reason,
    new Date().toISOString()
  );
  if (!updated) {
    throw new NotFoundError('Request not found.');
  }

  await Promise.all([
    queueNotification({
      tenantId,
      userId: updated.requesterId,
      eventKey: `req-rejected:${updated.id}`,
      type: 'request',
      title: 'Request declined',
      body: `Your request for ${updated.listingTitle} was declined by ${student.fullName}.`,
      linkTab: 'my-requests',
      linkId: updated.id,
    }),
    emitAudit({
      tenantId,
      requestId: requestIdHeader,
      actorId: student.id,
      actorName: student.fullName,
      actorRole: 'student',
      action: 'REQUEST_REJECTED',
      targetType: 'request',
      targetId: updated.id,
      previousState: 'Pending',
      newState: 'Rejected',
      reason,
    }),
  ]);

  return { request: updated };
}

export async function acceptRequest(
  tenantId: string,
  requestIdHeader: string,
  student: StoredUser,
  reqId: string
) {
  const repo = getRepository();
  const nowIso = new Date().toISOString();

  const { request, listing, handover, closedCompetitors } = await repo.acceptRequestAtomic(
    tenantId,
    reqId,
    student.id,
    nowIso,
    ({ request: acceptedReq, listing: claimedListing, hoCode }) => ({
      id: `ho-${crypto.randomUUID().slice(0, 8)}`,
      tenantId,
      code: hoCode,
      requestId: acceptedReq.id,
      listingId: claimedListing.id,
      listingTitle: claimedListing.title,
      listingType: claimedListing.type,
      listingPriceInr: claimedListing.priceInr,
      listingImage: claimedListing.images[0] || '',
      buyerId: acceptedReq.requesterId,
      buyerName: acceptedReq.requesterName,
      sellerId: claimedListing.ownerId,
      sellerName: claimedListing.ownerName,
      campusLocation: claimedListing.handoverSpot,
      plannedWindow: acceptedReq.handoverSlot,
      notes: acceptedReq.note || '',
      status: 'Planned',
      buyerConfirmedAt: null,
      sellerConfirmedAt: null,
      outcomeReason: null,
      adminForceReason: null,
      isDemo: claimedListing.isDemo || acceptedReq.isDemo,
      createdAt: nowIso,
      completedAt: null,
      updatedAt: nowIso,
    })
  );

  await Promise.all([
    ...closedCompetitors.map((comp) =>
      queueNotification({
        tenantId,
        userId: comp.requesterId,
        eventKey: `req-closed:${comp.id}`,
        type: 'request',
        title: 'Listing committed to another student',
        body: `${listing.title} was accepted with another buyer, so your request was closed.`,
        linkTab: 'my-requests',
        linkId: comp.id,
      })
    ),
    queueNotification({
      tenantId,
      userId: request.requesterId,
      eventKey: `req-accepted:${request.id}`,
      type: 'handover',
      title: 'Request accepted — Plan campus handover',
      body: `${student.fullName} accepted your request for ${listing.title}. Coordinate pickup at ${handover.campusLocation}.`,
      linkTab: 'my-requests',
      linkId: handover.id,
    }),
    emitAudit({
      tenantId,
      requestId: requestIdHeader,
      actorId: student.id,
      actorName: student.fullName,
      actorRole: 'student',
      action: 'REQUEST_ACCEPTED',
      targetType: 'request',
      targetId: request.id,
      previousState: 'Pending',
      newState: 'Accepted',
      reason: `Accepted buyer ${request.requesterName}; closed ${closedCompetitors.length} competing requests.`,
    }),
    emitAnalytics(
      tenantId,
      'request_accepted',
      student.id,
      { request_id: request.id, target_id: listing.id },
      listing.isDemo
    ),
  ]);

  return {
    request,
    handover,
    closedCount: closedCompetitors.length,
  };
}
