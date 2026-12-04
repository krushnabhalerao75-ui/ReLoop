import crypto from 'node:crypto';
import type {
  Listing,
  ListingCondition,
  ListingFormat,
  ListingType,
} from '../../src/types/reloop.ts';
import { BUNDLE_MAX_ITEMS, BUNDLE_MIN_ITEMS } from '../constants/domain.ts';
import type { AuthContext } from '../middlewares/requestContext.ts';
import { getRepository } from '../repositories/index.ts';
import type { ListingDiscoveryQuery, StoredUser } from '../repositories/types.ts';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../utils/appError.ts';
import { resolveListingImagePath, saveValidatedListingImage } from '../utils/mediaStorage.ts';
import { emitAnalytics, emitAudit, toPublicUser } from './shared.ts';

export function uploadListingImage(student: StoredUser, imageDataUrl: string): { url: string } {
  const url = saveValidatedListingImage(student.id, imageDataUrl);
  return { url };
}

export function getListingImageFilePath(filename: string): string {
  const filePath = resolveListingImagePath(filename);
  if (!filePath) {
    throw new NotFoundError('Image not found.');
  }
  return filePath;
}

export async function discoverListings(
  tenantId: string,
  auth: AuthContext | undefined,
  query: ListingDiscoveryQuery
) {
  const repo = getRepository();
  const result = await repo.queryApprovedOpenListings(tenantId, query);

  if (
    query.q ||
    query.category !== 'all' ||
    query.type !== 'all' ||
    query.condition !== 'all' ||
    query.clearanceOnly ||
    query.minPrice !== null ||
    query.maxPrice !== null
  ) {
    await emitAnalytics(
      tenantId,
      'search_performed',
      auth?.uid || null,
      {
        category: query.category,
        type: query.type,
        condition: query.condition,
        clearance: query.clearanceOnly,
        result_count: result.total,
      },
      Boolean(auth?.user?.isDemo)
    );
  }

  return result;
}

export async function getListingDetail(
  tenantId: string,
  listingId: string,
  auth: AuthContext | undefined
) {
  const repo = getRepository();
  const listing = await repo.findListingById(tenantId, listingId);
  if (!listing) {
    throw new NotFoundError('Listing not found.');
  }

  const isOwner = auth?.uid === listing.ownerId;
  const isAdmin = auth?.role === 'admin';
  if (listing.moderationStatus !== 'Approved' && !isOwner && !isAdmin) {
    throw new NotFoundError('Listing is not publicly available.');
  }

  const [owner, activeRequest, isFavorited] = await Promise.all([
    repo.findUserById(tenantId, listing.ownerId),
    auth ? repo.findActiveRequestForListingByUser(tenantId, listing.id, auth.uid) : Promise.resolve(null),
    auth ? repo.isFavorited(tenantId, auth.uid, listing.id) : Promise.resolve(false),
  ]);

  const ownerPub = owner ? await toPublicUser(owner) : null;

  return {
    listing,
    seller: ownerPub
      ? {
          id: ownerPub.id,
          fullName: ownerPub.fullName,
          programBatch: ownerPub.programBatch,
          verificationStatus: ownerPub.verificationStatus,
          completedHandoversCount: ownerPub.completedHandoversCount,
          averageRating: ownerPub.averageRating,
          reviewsCount: ownerPub.reviewsCount,
        }
      : null,
    activeRequest,
    isFavorited,
  };
}

export async function createListing(
  tenantId: string,
  requestId: string,
  student: StoredUser,
  input: {
    format: ListingFormat;
    type: ListingType;
    title: string;
    description: string;
    category: string;
    condition: ListingCondition;
    handoverSpot: string;
    isClearance: boolean;
    priceInr: number;
    swapFor: string | null;
    bundleItems: string[];
    images: string[];
  }
) {
  const repo = getRepository();
  const [tenantConfig, categories, existingCount, pubOwner] = await Promise.all([
    repo.getTenantConfig(tenantId),
    repo.listCategories(tenantId, true),
    repo.countListings(tenantId),
    toPublicUser(student),
  ]);

  const validCat = categories.find((c) => c.name === input.category);
  const finalCategory = validCat ? validCat.name : categories[0]?.name || 'Study Gear';
  const finalSpot = tenantConfig.campusZones.includes(input.handoverSpot)
    ? input.handoverSpot
    : tenantConfig.campusZones[0] || 'MET Canteen';

  const nowIso = new Date().toISOString();
  const seq = 158 + existingCount;
  const codeSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();

  const listing: Listing = {
    id: `lst-${crypto.randomUUID().slice(0, 8)}`,
    tenantId,
    code: `RL-2026-${String(seq).padStart(4, '0')}-${codeSuffix}`,
    ownerId: student.id,
    ownerName: student.fullName,
    ownerBatch: student.programBatch,
    ownerVerified: true,
    ownerRating: pubOwner.averageRating,
    ownerCompletedCount: pubOwner.completedHandoversCount,
    title: input.title,
    description: input.description,
    format: input.format,
    type: input.type,
    priceInr: input.type === 'Sell' ? Math.round(input.priceInr) : 0,
    swapFor: input.type === 'Exchange' ? input.swapFor : null,
    category: finalCategory,
    condition: input.condition,
    handoverSpot: finalSpot,
    images: input.images,
    bundleItems: input.format === 'bundle' ? input.bundleItems : [],
    isClearance: input.isClearance,
    moderationStatus: 'Pending',
    moderationReason: null,
    moderatedBy: null,
    moderatedAt: null,
    availability: 'Open',
    acceptedRequestId: null,
    isDemo: student.isDemo,
    createdAt: nowIso,
    updatedAt: nowIso,
    approvedAt: null,
  };

  const created = await repo.createListing(tenantId, listing);

  await Promise.all([
    emitAudit({
      tenantId,
      requestId,
      actorId: student.id,
      actorName: student.fullName,
      actorRole: 'student',
      action: input.format === 'bundle' ? 'BUNDLE_SUBMITTED' : 'LISTING_SUBMITTED',
      targetType: 'listing',
      targetId: created.id,
      newState: 'Pending',
    }),
    emitAnalytics(
      tenantId,
      'listing_submitted',
      student.id,
      { listing_id: created.id, type: input.type, format: input.format, category: finalCategory },
      student.isDemo
    ),
  ]);

  return { listing: created };
}

export async function editListing(
  tenantId: string,
  requestId: string,
  student: StoredUser,
  listingId: string,
  input: {
    title?: string;
    description?: string;
    priceInr?: number;
    handoverSpot?: string;
    isClearance?: boolean;
    swapFor?: string;
    category?: string;
    condition?: ListingCondition;
    bundleItems?: string[];
    images?: string[];
  }
) {
  const repo = getRepository();
  const [existing, tenantConfig, categories] = await Promise.all([
    repo.findListingById(tenantId, listingId),
    repo.getTenantConfig(tenantId),
    repo.listCategories(tenantId, true),
  ]);

  if (!existing) {
    throw new NotFoundError('Listing not found.');
  }
  if (existing.ownerId !== student.id) {
    throw new ForbiddenError('Only the listing owner can edit this listing.');
  }
  if (existing.moderationStatus === 'Removed') {
    throw new ForbiddenError('Listings removed by administration cannot be edited or resubmitted.');
  }
  if (existing.availability === 'Committed' || existing.availability === 'Completed' || existing.availability === 'Closed') {
    throw new ConflictError('Committed, completed, or closed listings cannot be edited.');
  }

  const patch: Partial<Listing> = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.priceInr !== undefined && existing.type === 'Sell') {
    patch.priceInr = Math.round(input.priceInr);
  }
  if (input.handoverSpot && tenantConfig.campusZones.includes(input.handoverSpot)) {
    patch.handoverSpot = input.handoverSpot;
  }
  if (input.isClearance !== undefined) patch.isClearance = input.isClearance;
  if (input.swapFor !== undefined && existing.type === 'Exchange') {
    patch.swapFor = input.swapFor;
  }
  if (input.category) {
    const validCat = categories.find((c) => c.name === input.category);
    if (validCat) patch.category = validCat.name;
  }
  if (input.condition) patch.condition = input.condition;
  if (input.images !== undefined) {
    if (input.images.length === 0) {
      throw new ValidationError('At least one valid item photo is required.');
    }
    patch.images = input.images;
  }
  if (input.bundleItems !== undefined && existing.format === 'bundle') {
    if (input.bundleItems.length < BUNDLE_MIN_ITEMS || input.bundleItems.length > BUNDLE_MAX_ITEMS) {
      throw new ValidationError('Bundles must contain between 2 and 20 items.');
    }
    patch.bundleItems = input.bundleItems;
  }

  // Material edits always return listing to Pending Moderation so stale approvals are never reused
  patch.moderationStatus = 'Pending';
  patch.moderationReason = null;
  patch.approvedAt = null;
  patch.updatedAt = new Date().toISOString();

  const updated = await repo.updateListing(tenantId, existing.id, patch);

  await emitAudit({
    tenantId,
    requestId,
    actorId: student.id,
    actorName: student.fullName,
    actorRole: 'student',
    action: 'LISTING_EDITED_RESUBMITTED',
    targetType: 'listing',
    targetId: existing.id,
    previousState: existing.moderationStatus,
    newState: 'Pending',
    reason: 'Owner updated listing details; returned to moderation queue.',
  });

  return { listing: updated };
}
