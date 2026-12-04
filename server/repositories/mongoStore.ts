import crypto from 'node:crypto';
import path from 'node:path';
import mongoose from 'mongoose';
import type {
  AnalyticsEvent,
  AuditLog,
  Category,
  Handover,
  HandoverStatus,
  Listing,
  ListingRequest,
  NotificationItem,
  OutboxEvent,
  Report,
  Review,
} from '../../src/types/reloop.ts';
import { connectMongo, disconnectMongo } from '../config/database.ts';
import { env } from '../config/env.ts';
import { DEFAULT_INSTITUTE_CONFIG, DEFAULT_PILOT_TENANT_ID } from '../constants/domain.ts';
import {
  AnalyticsEventModel,
  AuditLogModel,
  CategoryModel,
  FavoriteModel,
  HandoverModel,
  IdempotencyRecordModel,
  ListingModel,
  NotificationModel,
  OutboxEventModel,
  ReportModel,
  RequestModel,
  ReviewModel,
  RevokedTokenModel,
  TenantConfigModel,
  UserModel,
  VerificationModel,
} from '../models/index.ts';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/appError.ts';
import { ensureDirExists } from '../utils/fileSecurity.ts';
import { buildSeedDatabase, DEFAULT_DATA_DIR } from './seed.ts';
import type {
  IReloopRepository,
  ListingDiscoveryQuery,
  ListingDiscoveryResult,
  StoredFavorite,
  StoredUser,
  StoredVerification,
  TenantConfigRecord,
  UserStats,
} from './types.ts';

function stripMongoId<T>(doc: (T & { _id?: unknown }) | null): T | null {
  if (!doc) return null;
  const { _id: _omit, ...rest } = doc as Record<string, unknown>;
  return rest as T;
}

function stripMongoIds<T>(docs: Array<T & { _id?: unknown }>): T[] {
  return docs.map((d) => {
    const { _id: _omit, ...rest } = d as Record<string, unknown>;
    return rest as T;
  });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && 'code' in err && (err as { code?: number }).code === 11000);
}

export class MongoReloopRepository implements IReloopRepository {
  private readonly uri: string;
  private readonly tenantId: string;
  private readonly privateIdsDir: string;
  private readonly uploadsDir: string;
  private drainingOutbox = false;

  constructor(options: { uri: string; tenantId?: string; dataDir?: string }) {
    this.uri = options.uri;
    this.tenantId = options.tenantId || DEFAULT_PILOT_TENANT_ID;
    const dataDir = options.dataDir || DEFAULT_DATA_DIR;
    this.privateIdsDir = path.join(dataDir, 'private-ids');
    this.uploadsDir = path.join(dataDir, 'uploads');
  }

  public async init(): Promise<void> {
    ensureDirExists(this.privateIdsDir);
    ensureDirExists(this.uploadsDir);
    await connectMongo(this.uri);

    const existingConfig = await TenantConfigModel.findOne({ id: this.tenantId }).lean();
    if (!existingConfig) {
      await TenantConfigModel.create({
        ...DEFAULT_INSTITUTE_CONFIG,
        id: this.tenantId,
        adminCredentialHash: null,
      });
    }

    const existingCatCount = await CategoryModel.countDocuments({ tenantId: this.tenantId });
    if (existingCatCount === 0) {
      const seed = buildSeedDatabase(this.tenantId, this.privateIdsDir);
      if (env.allowDemoAuth) {
        await Promise.all([
          UserModel.insertMany(seed.users),
          VerificationModel.insertMany(seed.verifications),
          CategoryModel.insertMany(seed.categories),
          ListingModel.insertMany(seed.listings),
          FavoriteModel.insertMany(seed.favorites),
          RequestModel.insertMany(seed.requests),
          HandoverModel.insertMany(seed.handovers),
          ReviewModel.insertMany(seed.reviews),
          ReportModel.insertMany(seed.reports),
          NotificationModel.insertMany(seed.notifications),
          AuditLogModel.insertMany(seed.auditLogs),
        ]);
      } else {
        await CategoryModel.insertMany(seed.categories);
      }
    }
  }

  public async close(): Promise<void> {
    await disconnectMongo();
  }

  public getDriver(): 'mongodb' | 'json' {
    return 'mongodb';
  }

  public async ping(): Promise<boolean> {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return false;
    await mongoose.connection.db.admin().ping();
    return true;
  }

  public async getTenantConfig(tenantId: string): Promise<TenantConfigRecord> {
    const doc = stripMongoId(await TenantConfigModel.findOne({ id: tenantId }).lean());
    if (doc) return doc;
    return {
      ...DEFAULT_INSTITUTE_CONFIG,
      id: tenantId,
      adminCredentialHash: null,
    };
  }

  public async setAdminCredentialHashIfUnset(tenantId: string, hash: string): Promise<boolean> {
    const updated = await TenantConfigModel.findOneAndUpdate(
      { id: tenantId, $or: [{ adminCredentialHash: null }, { adminCredentialHash: { $exists: false } }] },
      { $set: { adminCredentialHash: hash } },
      { new: true }
    ).lean();
    return Boolean(updated);
  }

  public async isTokenRevoked(sid: string): Promise<boolean> {
    const doc = await RevokedTokenModel.findOne({ sid }).lean();
    return Boolean(doc);
  }

  public async revokeToken(sid: string, tenantId: string, expiresAt: Date): Promise<void> {
    await RevokedTokenModel.updateOne(
      { sid },
      { $setOnInsert: { sid, tenantId, expiresAt } },
      { upsert: true }
    );
  }

  public async getIdempotencyRecord(
    tenantId: string,
    actorId: string,
    method: string,
    reqPath: string,
    key: string
  ): Promise<{ statusCode: number; responseBody: unknown } | null> {
    const doc = await IdempotencyRecordModel.findOne({
      tenantId,
      actorId,
      method,
      path: reqPath,
      key,
    }).lean();
    return doc ? { statusCode: doc.statusCode, responseBody: doc.responseBody } : null;
  }

  public async saveIdempotencyRecord(record: {
    tenantId: string;
    actorId: string;
    method: string;
    path: string;
    key: string;
    statusCode: number;
    responseBody: unknown;
    expiresAt: Date;
  }): Promise<void> {
    try {
      await IdempotencyRecordModel.create(record);
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
    }
  }

  public async findUserById(tenantId: string, userId: string): Promise<StoredUser | null> {
    return stripMongoId(await UserModel.findOne({ tenantId, id: userId }).lean());
  }

  public async findUserByEmail(tenantId: string, email: string): Promise<StoredUser | null> {
    return stripMongoId(
      await UserModel.findOne({ tenantId, email: email.toLowerCase() }).lean()
    );
  }

  public async findUserByEnrolment(
    tenantId: string,
    enrolmentNumber: string
  ): Promise<StoredUser | null> {
    return stripMongoId(
      await UserModel.findOne({ tenantId, enrolmentNumber: enrolmentNumber.toUpperCase() }).lean()
    );
  }

  public async listDemoStudents(tenantId: string): Promise<StoredUser[]> {
    return stripMongoIds(
      await UserModel.find({ tenantId, isDemo: true, role: 'student' }).lean()
    );
  }

  public async listUsers(tenantId: string): Promise<StoredUser[]> {
    return stripMongoIds(await UserModel.find({ tenantId }).lean());
  }

  public async createUser(tenantId: string, user: StoredUser): Promise<StoredUser> {
    try {
      const created = await UserModel.create({ ...user, tenantId });
      return stripMongoId(created.toObject())!;
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new ConflictError('An account with this email or enrolment number already exists.');
      }
      throw err;
    }
  }

  public async updateUser(
    tenantId: string,
    userId: string,
    patch: Partial<StoredUser>
  ): Promise<StoredUser | null> {
    const safePatch = { ...patch, tenantId };
    return stripMongoId(
      await UserModel.findOneAndUpdate({ tenantId, id: userId }, { $set: safePatch }, { new: true }).lean()
    );
  }

  public async getUserStats(tenantId: string, userId: string): Promise<UserStats> {
    const [completedHandoversCount, reviews] = await Promise.all([
      HandoverModel.countDocuments({
        tenantId,
        status: 'Completed',
        $or: [{ buyerId: userId }, { sellerId: userId }],
      }),
      ReviewModel.find({ tenantId, isHidden: false, targetUserId: userId })
        .select({ rating: 1 })
        .lean(),
    ]);
    const averageRating =
      reviews.length > 0
        ? Number((reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1))
        : 5.0;
    return { completedHandoversCount, averageRating, reviewsCount: reviews.length };
  }

  public async getUserStatsMap(
    tenantId: string,
    userIds: string[]
  ): Promise<Map<string, UserStats>> {
    const map = new Map<string, UserStats>();
    for (const uid of userIds) {
      map.set(uid, { completedHandoversCount: 0, averageRating: 5.0, reviewsCount: 0 });
    }
    if (userIds.length === 0) return map;

    const [completedHandovers, visibleReviews] = await Promise.all([
      HandoverModel.find({
        tenantId,
        status: 'Completed',
        $or: [{ buyerId: { $in: userIds } }, { sellerId: { $in: userIds } }],
      })
        .select({ buyerId: 1, sellerId: 1 })
        .lean(),
      ReviewModel.find({ tenantId, isHidden: false, targetUserId: { $in: userIds } })
        .select({ targetUserId: 1, rating: 1 })
        .lean(),
    ]);

    for (const h of completedHandovers) {
      const b = map.get(h.buyerId);
      if (b) b.completedHandoversCount += 1;
      const s = map.get(h.sellerId);
      if (s && h.sellerId !== h.buyerId) s.completedHandoversCount += 1;
    }

    const ratingsByUser = new Map<string, number[]>();
    for (const r of visibleReviews) {
      const arr = ratingsByUser.get(r.targetUserId) || [];
      arr.push(r.rating);
      ratingsByUser.set(r.targetUserId, arr);
    }
    for (const [uid, ratings] of ratingsByUser.entries()) {
      const entry = map.get(uid);
      if (entry && ratings.length > 0) {
        entry.reviewsCount = ratings.length;
        entry.averageRating = Number(
          (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)
        );
      }
    }

    return map;
  }

  public async listVerificationsByUser(
    tenantId: string,
    userId: string
  ): Promise<StoredVerification[]> {
    return stripMongoIds(
      await VerificationModel.find({ tenantId, userId }).sort({ submittedAt: -1 }).lean()
    );
  }

  public async listVerifications(tenantId: string): Promise<StoredVerification[]> {
    return stripMongoIds(
      await VerificationModel.find({ tenantId }).sort({ submittedAt: -1 }).lean()
    );
  }

  public async findVerificationById(
    tenantId: string,
    verId: string
  ): Promise<StoredVerification | null> {
    return stripMongoId(await VerificationModel.findOne({ tenantId, id: verId }).lean());
  }

  public async createVerificationAndMarkPending(
    tenantId: string,
    submission: StoredVerification,
    userPatch: { enrolmentNumber: string; programBatch: string }
  ): Promise<{ user: StoredUser; submission: StoredVerification }> {
    const user = stripMongoId(
      await UserModel.findOneAndUpdate(
        { tenantId, id: submission.userId },
        {
          $set: {
            enrolmentNumber: userPatch.enrolmentNumber,
            programBatch: userPatch.programBatch,
            verificationStatus: 'Pending',
          },
        },
        { new: true }
      ).lean()
    );
    if (!user) throw new NotFoundError('Student account not found.');
    const created = await VerificationModel.create({ ...submission, tenantId });
    return { user, submission: stripMongoId(created.toObject())! };
  }

  public async decideVerification(
    tenantId: string,
    verId: string,
    decision: 'Verified' | 'Rejected',
    reviewedBy: string,
    reason: string | null,
    reviewedAt: string
  ): Promise<{ verification: StoredVerification; user: StoredUser; previousStatus: string } | null> {
    const existing = await VerificationModel.findOne({ tenantId, id: verId }).lean();
    if (!existing) return null;
    const previousStatus = existing.status;

    const ver = stripMongoId(
      await VerificationModel.findOneAndUpdate(
        { tenantId, id: verId },
        {
          $set: {
            status: decision,
            reviewedAt,
            reviewedBy,
            rejectionReason: decision === 'Rejected' ? reason : null,
          },
        },
        { new: true }
      ).lean()
    );
    if (!ver) return null;

    const user = stripMongoId(
      await UserModel.findOneAndUpdate(
        { tenantId, id: ver.userId },
        { $set: { verificationStatus: decision } },
        { new: true }
      ).lean()
    );
    if (!user) return null;
    return { verification: ver, user, previousStatus };
  }

  public async listCategories(tenantId: string, activeOnly = false): Promise<Category[]> {
    const filter: Record<string, unknown> = { tenantId };
    if (activeOnly) filter.isActive = true;
    return stripMongoIds(await CategoryModel.find(filter).sort({ createdAt: 1 }).lean());
  }

  public async findCategoryById(tenantId: string, catId: string): Promise<Category | null> {
    return stripMongoId(await CategoryModel.findOne({ tenantId, id: catId }).lean());
  }

  public async findCategoryByNameOrSlug(
    tenantId: string,
    name: string,
    slug: string
  ): Promise<Category | null> {
    return stripMongoId(
      await CategoryModel.findOne({
        tenantId,
        $or: [
          { slug },
          { name: new RegExp(`^${escapeRegex(name)}$`, 'i') },
        ],
      }).lean()
    );
  }

  public async createCategory(tenantId: string, cat: Category): Promise<Category> {
    try {
      const created = await CategoryModel.create({ ...cat, tenantId });
      return stripMongoId(created.toObject())!;
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new ConflictError('Category already exists.');
      }
      throw err;
    }
  }

  public async updateCategory(
    tenantId: string,
    catId: string,
    patch: Partial<Category>
  ): Promise<Category | null> {
    return stripMongoId(
      await CategoryModel.findOneAndUpdate(
        { tenantId, id: catId },
        { $set: { ...patch, tenantId } },
        { new: true }
      ).lean()
    );
  }

  public async countListings(tenantId: string): Promise<number> {
    return ListingModel.countDocuments({ tenantId });
  }

  public async findListingById(tenantId: string, listingId: string): Promise<Listing | null> {
    return stripMongoId(await ListingModel.findOne({ tenantId, id: listingId }).lean());
  }

  public async listListingsByOwner(tenantId: string, ownerId: string): Promise<Listing[]> {
    return stripMongoIds(
      await ListingModel.find({ tenantId, ownerId }).sort({ createdAt: -1 }).lean()
    );
  }

  public async listAllListings(tenantId: string): Promise<Listing[]> {
    return stripMongoIds(await ListingModel.find({ tenantId }).sort({ createdAt: -1 }).lean());
  }

  public async queryApprovedOpenListings(
    tenantId: string,
    query: ListingDiscoveryQuery
  ): Promise<ListingDiscoveryResult> {
    const baseMatch: Record<string, unknown> = {
      tenantId,
      moderationStatus: 'Approved',
      availability: 'Open',
    };
    const filter: Record<string, unknown> = { ...baseMatch };

    if (query.q) {
      const rx = new RegExp(escapeRegex(query.q), 'i');
      filter.$or = [
        { title: rx },
        { description: rx },
        { category: rx },
        { ownerName: rx },
        { handoverSpot: rx },
        { bundleItems: rx },
      ];
    }
    if (query.category !== 'all') filter.category = query.category;
    if (query.type === 'Bundle') {
      filter.format = 'bundle';
    } else if (query.type !== 'all') {
      filter.type = query.type;
    }
    if (query.condition !== 'all') filter.condition = query.condition;
    if (query.clearanceOnly) filter.isClearance = true;
    if (query.minPrice !== null || query.maxPrice !== null) {
      const priceFilter: Record<string, number> = {};
      if (query.minPrice !== null) priceFilter.$gte = query.minPrice;
      if (query.maxPrice !== null) priceFilter.$lte = query.maxPrice;
      filter.priceInr = priceFilter;
    }

    const sortSpec: Record<string, 1 | -1> =
      query.sort === 'price-asc'
        ? { priceInr: 1, id: 1 }
        : query.sort === 'price-desc'
          ? { priceInr: -1, id: 1 }
          : { approvedAt: -1, createdAt: -1, id: 1 };

    const [total, approvedCount, clearanceCount, verifiedPeersCount, clearanceSpotlights] =
      await Promise.all([
        ListingModel.countDocuments(filter),
        ListingModel.countDocuments(baseMatch),
        ListingModel.countDocuments({ ...baseMatch, isClearance: true }),
        UserModel.countDocuments({ tenantId, verificationStatus: 'Verified', isBlocked: false }),
        ListingModel.find({ ...baseMatch, isClearance: true })
          .sort({ approvedAt: -1, createdAt: -1 })
          .limit(3)
          .lean(),
      ]);

    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const safePage = Math.min(query.page, totalPages);
    const items = stripMongoIds(
      await ListingModel.find(filter)
        .sort(sortSpec)
        .skip((safePage - 1) * query.limit)
        .limit(query.limit)
        .lean()
    );

    return {
      items,
      total,
      page: safePage,
      limit: query.limit,
      totalPages,
      clearanceSpotlights: stripMongoIds(clearanceSpotlights),
      stats: {
        approvedCount,
        clearanceCount,
        verifiedPeersCount,
      },
    };
  }

  public async createListing(tenantId: string, listing: Listing): Promise<Listing> {
    const created = await ListingModel.create({ ...listing, tenantId });
    return stripMongoId(created.toObject())!;
  }

  public async updateListing(
    tenantId: string,
    listingId: string,
    patch: Partial<Listing>
  ): Promise<Listing | null> {
    return stripMongoId(
      await ListingModel.findOneAndUpdate(
        { tenantId, id: listingId },
        { $set: { ...patch, tenantId } },
        { new: true }
      ).lean()
    );
  }

  public async listFavoriteListingIdsByUser(tenantId: string, userId: string): Promise<string[]> {
    const favs = await FavoriteModel.find({ tenantId, userId }).select({ listingId: 1 }).lean();
    return favs.map((f) => f.listingId);
  }

  public async listFavoriteListingsByUser(tenantId: string, userId: string): Promise<Listing[]> {
    const ids = await this.listFavoriteListingIdsByUser(tenantId, userId);
    if (ids.length === 0) return [];
    return stripMongoIds(
      await ListingModel.find({
        tenantId,
        id: { $in: ids },
        moderationStatus: 'Approved',
      }).lean()
    );
  }

  public async isFavorited(tenantId: string, userId: string, listingId: string): Promise<boolean> {
    const doc = await FavoriteModel.findOne({ tenantId, userId, listingId }).lean();
    return Boolean(doc);
  }

  public async addFavorite(tenantId: string, fav: StoredFavorite): Promise<void> {
    await FavoriteModel.updateOne(
      { tenantId, userId: fav.userId, listingId: fav.listingId },
      { $setOnInsert: { ...fav, tenantId } },
      { upsert: true }
    );
  }

  public async removeFavorite(tenantId: string, userId: string, listingId: string): Promise<void> {
    await FavoriteModel.deleteOne({ tenantId, userId, listingId });
  }

  public async findRequestById(tenantId: string, requestId: string): Promise<ListingRequest | null> {
    return stripMongoId(await RequestModel.findOne({ tenantId, id: requestId }).lean());
  }

  public async findActiveRequestForListingByUser(
    tenantId: string,
    listingId: string,
    requesterId: string
  ): Promise<ListingRequest | null> {
    return stripMongoId(
      await RequestModel.findOne({
        tenantId,
        listingId,
        requesterId,
        status: { $in: ['Pending', 'Accepted'] },
      }).lean()
    );
  }

  public async listRequestsByRequester(
    tenantId: string,
    requesterId: string
  ): Promise<ListingRequest[]> {
    return stripMongoIds(
      await RequestModel.find({ tenantId, requesterId }).sort({ createdAt: -1 }).lean()
    );
  }

  public async listRequestsBySeller(tenantId: string, sellerId: string): Promise<ListingRequest[]> {
    return stripMongoIds(
      await RequestModel.find({ tenantId, sellerId }).sort({ createdAt: -1 }).lean()
    );
  }

  public async listAllRequests(tenantId: string): Promise<ListingRequest[]> {
    return stripMongoIds(await RequestModel.find({ tenantId }).sort({ createdAt: -1 }).lean());
  }

  public async createRequest(tenantId: string, request: ListingRequest): Promise<ListingRequest> {
    try {
      const created = await RequestModel.create({ ...request, tenantId });
      return stripMongoId(created.toObject())!;
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        const existing = await this.findActiveRequestForListingByUser(
          tenantId,
          request.listingId,
          request.requesterId
        );
        throw new ConflictError('You already have an active request for this listing.', {
          request: existing,
        });
      }
      throw err;
    }
  }

  public async cancelPendingRequest(
    tenantId: string,
    requestId: string,
    requesterId: string,
    nowIso: string
  ): Promise<ListingRequest | null> {
    const existing = await this.findRequestById(tenantId, requestId);
    if (!existing) return null;
    if (existing.requesterId !== requesterId) {
      throw new ForbiddenError('Only the requester can cancel this request.');
    }
    const updated = stripMongoId(
      await RequestModel.findOneAndUpdate(
        { tenantId, id: requestId, requesterId, status: 'Pending' },
        { $set: { status: 'Cancelled', updatedAt: nowIso } },
        { new: true }
      ).lean()
    );
    if (!updated) {
      throw new ConflictError(`Cannot cancel a request that is already ${existing.status}.`);
    }
    return updated;
  }

  public async rejectPendingRequest(
    tenantId: string,
    requestId: string,
    sellerId: string,
    reason: string,
    nowIso: string
  ): Promise<ListingRequest | null> {
    const existing = await this.findRequestById(tenantId, requestId);
    if (!existing) return null;
    if (existing.sellerId !== sellerId) {
      throw new ForbiddenError('Only the listing owner can reject requests.');
    }
    const updated = stripMongoId(
      await RequestModel.findOneAndUpdate(
        { tenantId, id: requestId, sellerId, status: 'Pending' },
        { $set: { status: 'Rejected', decisionReason: reason, updatedAt: nowIso } },
        { new: true }
      ).lean()
    );
    if (!updated) {
      throw new ConflictError(`Cannot reject a request in ${existing.status} state.`);
    }
    return updated;
  }

  public async acceptRequestAtomic(
    tenantId: string,
    requestId: string,
    sellerId: string,
    nowIso: string,
    createHandover: (ctx: { request: ListingRequest; listing: Listing; hoCode: string }) => Handover
  ): Promise<{
    request: ListingRequest;
    listing: Listing;
    handover: Handover;
    closedCompetitors: ListingRequest[];
  }> {
    const existingReq = await this.findRequestById(tenantId, requestId);
    if (!existingReq) throw new NotFoundError('Request not found.');
    if (existingReq.sellerId !== sellerId) {
      throw new ForbiddenError('Only the listing owner can accept a buyer.');
    }
    if (existingReq.status !== 'Pending') {
      throw new ConflictError(`This request is already ${existingReq.status} and cannot be accepted.`);
    }

    // Conditional atomic claim on the listing first (guarantees one-buyer even under concurrent requests)
    const claimedListing = stripMongoId(
      await ListingModel.findOneAndUpdate(
        {
          tenantId,
          id: existingReq.listingId,
          moderationStatus: 'Approved',
          availability: 'Open',
          acceptedRequestId: null,
        },
        {
          $set: {
            availability: 'Committed',
            acceptedRequestId: existingReq.id,
            updatedAt: nowIso,
          },
        },
        { new: true }
      ).lean()
    );

    if (!claimedListing) {
      throw new ConflictError('Another buyer has already been accepted for this listing.');
    }

    const acceptedReq = stripMongoId(
      await RequestModel.findOneAndUpdate(
        { tenantId, id: existingReq.id, status: 'Pending' },
        { $set: { status: 'Accepted', updatedAt: nowIso } },
        { new: true }
      ).lean()
    );

    if (!acceptedReq) {
      // Roll back listing claim if request transitioned concurrently (e.g. cancelled)
      await ListingModel.updateOne(
        { tenantId, id: claimedListing.id, acceptedRequestId: existingReq.id },
        { $set: { availability: 'Open', acceptedRequestId: null, updatedAt: nowIso } }
      );
      throw new ConflictError('Request is no longer Pending and cannot be accepted.');
    }

    const competingPending = stripMongoIds(
      await RequestModel.find({
        tenantId,
        listingId: claimedListing.id,
        id: { $ne: acceptedReq.id },
        status: 'Pending',
      }).lean()
    );

    if (competingPending.length > 0) {
      await RequestModel.updateMany(
        {
          tenantId,
          listingId: claimedListing.id,
          id: { $ne: acceptedReq.id },
          status: 'Pending',
        },
        {
          $set: {
            status: 'Closed',
            decisionReason: 'Seller accepted another buyer.',
            updatedAt: nowIso,
          },
        }
      );
    }

    const hoCount = await HandoverModel.countDocuments({ tenantId });
    const hoCode = `HO-2026-${String(90 + hoCount).padStart(3, '0')}`;
    const handoverDoc = { ...createHandover({ request: acceptedReq, listing: claimedListing, hoCode }), tenantId };
    await HandoverModel.create(handoverDoc);

    const closedCompetitors = competingPending.map((c) => ({
      ...c,
      status: 'Closed' as const,
      decisionReason: 'Seller accepted another buyer.',
      updatedAt: nowIso,
    }));

    return {
      request: acceptedReq,
      listing: claimedListing,
      handover: handoverDoc,
      closedCompetitors,
    };
  }

  public async findHandoverById(tenantId: string, handoverId: string): Promise<Handover | null> {
    return stripMongoId(await HandoverModel.findOne({ tenantId, id: handoverId }).lean());
  }

  public async listHandoversForUser(tenantId: string, userId: string): Promise<Handover[]> {
    return stripMongoIds(
      await HandoverModel.find({
        tenantId,
        $or: [{ buyerId: userId }, { sellerId: userId }],
      })
        .sort({ createdAt: -1 })
        .lean()
    );
  }

  public async listAllHandovers(tenantId: string): Promise<Handover[]> {
    return stripMongoIds(await HandoverModel.find({ tenantId }).sort({ createdAt: -1 }).lean());
  }

  public async updateHandoverPlan(
    tenantId: string,
    handoverId: string,
    patch: Partial<Handover>
  ): Promise<Handover | null> {
    return stripMongoId(
      await HandoverModel.findOneAndUpdate(
        { tenantId, id: handoverId },
        { $set: { ...patch, tenantId } },
        { new: true }
      ).lean()
    );
  }

  public async confirmHandoverAtomic(
    tenantId: string,
    handoverId: string,
    actorId: string,
    nowIso: string
  ): Promise<{
    handover: Handover;
    previousStatus: HandoverStatus;
    newlyConfirmedParty: 'buyer' | 'seller' | null;
    becameCompleted: boolean;
  }> {
    const ho = await this.findHandoverById(tenantId, handoverId);
    if (!ho) throw new NotFoundError('Handover not found.');

    const isBuyer = ho.buyerId === actorId;
    const isSeller = ho.sellerId === actorId;
    if (!isBuyer && !isSeller) {
      throw new ForbiddenError('Only the accepted buyer or seller can confirm this handover.');
    }
    if (ho.status === 'Cancelled' || ho.status === 'Failed' || ho.status === 'NoShow') {
      throw new ConflictError(`Handover was marked ${ho.status} and cannot be confirmed.`);
    }

    const previousStatus = ho.status;
    let newlyConfirmedParty: 'buyer' | 'seller' | null = null;
    const setFields: Record<string, unknown> = {};

    if (isBuyer && !ho.buyerConfirmedAt) {
      setFields.buyerConfirmedAt = nowIso;
      newlyConfirmedParty = 'buyer';
    }
    if (isSeller && !ho.sellerConfirmedAt) {
      setFields.sellerConfirmedAt = nowIso;
      newlyConfirmedParty = 'seller';
    }

    if (newlyConfirmedParty) {
      setFields.updatedAt = nowIso;
      await HandoverModel.updateOne(
        {
          tenantId,
          id: handoverId,
          status: { $nin: ['Cancelled', 'Failed', 'NoShow'] },
        },
        { $set: setFields }
      );
    }

    const refreshed = (await this.findHandoverById(tenantId, handoverId))!;
    let becameCompleted = false;

    if (refreshed.buyerConfirmedAt && refreshed.sellerConfirmedAt) {
      const completed = stripMongoId(
        await HandoverModel.findOneAndUpdate(
          {
            tenantId,
            id: handoverId,
            buyerConfirmedAt: { $ne: null },
            sellerConfirmedAt: { $ne: null },
            status: { $nin: ['Cancelled', 'Failed', 'NoShow'] },
          },
          {
            $set: {
              status: 'Completed',
              completedAt: refreshed.completedAt || nowIso,
              updatedAt: nowIso,
            },
          },
          { new: true }
        ).lean()
      );
      if (completed) {
        becameCompleted = previousStatus !== 'Completed';
        await ListingModel.updateOne(
          { tenantId, id: completed.listingId },
          { $set: { availability: 'Completed', updatedAt: nowIso } }
        );
        return {
          handover: completed,
          previousStatus,
          newlyConfirmedParty,
          becameCompleted,
        };
      }
    } else if (refreshed.buyerConfirmedAt && refreshed.status === 'Planned') {
      const updated = stripMongoId(
        await HandoverModel.findOneAndUpdate(
          { tenantId, id: handoverId, status: 'Planned', sellerConfirmedAt: null },
          { $set: { status: 'AwaitingSeller', updatedAt: nowIso } },
          { new: true }
        ).lean()
      );
      if (updated) {
        return {
          handover: updated,
          previousStatus,
          newlyConfirmedParty,
          becameCompleted: false,
        };
      }
    } else if (refreshed.sellerConfirmedAt && refreshed.status === 'Planned') {
      const updated = stripMongoId(
        await HandoverModel.findOneAndUpdate(
          { tenantId, id: handoverId, status: 'Planned', buyerConfirmedAt: null },
          { $set: { status: 'AwaitingBuyer', updatedAt: nowIso } },
          { new: true }
        ).lean()
      );
      if (updated) {
        return {
          handover: updated,
          previousStatus,
          newlyConfirmedParty,
          becameCompleted: false,
        };
      }
    }

    return {
      handover: (await this.findHandoverById(tenantId, handoverId))!,
      previousStatus,
      newlyConfirmedParty,
      becameCompleted,
    };
  }

  public async recordHandoverOutcomeAtomic(
    tenantId: string,
    handoverId: string,
    outcome: 'Cancelled' | 'Failed' | 'NoShow',
    reason: string,
    nowIso: string
  ): Promise<{ handover: Handover; previousStatus: HandoverStatus }> {
    const existing = await this.findHandoverById(tenantId, handoverId);
    if (!existing) throw new NotFoundError('Handover not found.');
    if (existing.status === 'Completed') {
      throw new ConflictError('Completed handovers cannot be cancelled.');
    }

    const updated = stripMongoId(
      await HandoverModel.findOneAndUpdate(
        { tenantId, id: handoverId, status: { $ne: 'Completed' } },
        { $set: { status: outcome, outcomeReason: reason, updatedAt: nowIso } },
        { new: true }
      ).lean()
    );
    if (!updated) throw new ConflictError('Completed handovers cannot be cancelled.');

    await ListingModel.updateOne(
      { tenantId, id: updated.listingId, availability: 'Committed' },
      { $set: { availability: 'Closed', updatedAt: nowIso } }
    );
    return { handover: updated, previousStatus: existing.status };
  }

  public async adminForceHandoverAtomic(
    tenantId: string,
    handoverId: string,
    action: 'force_complete' | 'reopen_listing',
    reason: string,
    nowIso: string
  ): Promise<{ handover: Handover; previousStatus: HandoverStatus }> {
    const existing = await this.findHandoverById(tenantId, handoverId);
    if (!existing) throw new NotFoundError('Handover not found.');
    const previousStatus = existing.status;

    if (action === 'force_complete') {
      const updated = stripMongoId(
        await HandoverModel.findOneAndUpdate(
          { tenantId, id: handoverId },
          {
            $set: {
              status: 'Completed',
              completedAt: existing.completedAt || nowIso,
              buyerConfirmedAt: existing.buyerConfirmedAt || nowIso,
              sellerConfirmedAt: existing.sellerConfirmedAt || nowIso,
              adminForceReason: reason,
              updatedAt: nowIso,
            },
          },
          { new: true }
        ).lean()
      )!;
      await ListingModel.updateOne(
        { tenantId, id: updated.listingId },
        { $set: { availability: 'Completed', updatedAt: nowIso } }
      );
      return { handover: updated, previousStatus };
    }

    const updated = stripMongoId(
      await HandoverModel.findOneAndUpdate(
        { tenantId, id: handoverId },
        {
          $set: {
            status: 'Cancelled',
            outcomeReason: `Admin reopened listing: ${reason}`,
            adminForceReason: reason,
            updatedAt: nowIso,
          },
        },
        { new: true }
      ).lean()
    )!;
    await Promise.all([
      ListingModel.updateOne(
        { tenantId, id: updated.listingId },
        { $set: { availability: 'Open', acceptedRequestId: null, updatedAt: nowIso } }
      ),
      RequestModel.updateOne(
        { tenantId, id: updated.requestId },
        { $set: { status: 'Cancelled', updatedAt: nowIso } }
      ),
    ]);
    return { handover: updated, previousStatus };
  }

  public async findReviewById(tenantId: string, reviewId: string): Promise<Review | null> {
    return stripMongoId(await ReviewModel.findOne({ tenantId, id: reviewId }).lean());
  }

  public async findReviewByHandoverAndReviewer(
    tenantId: string,
    handoverId: string,
    reviewerId: string
  ): Promise<Review | null> {
    return stripMongoId(
      await ReviewModel.findOne({ tenantId, handoverId, reviewerId }).lean()
    );
  }

  public async listReviewsForUser(tenantId: string, userId: string): Promise<Review[]> {
    return stripMongoIds(
      await ReviewModel.find({
        tenantId,
        isHidden: false,
        $or: [{ targetUserId: userId }, { reviewerId: userId }],
      })
        .sort({ createdAt: -1 })
        .lean()
    );
  }

  public async listReviewsByReviewer(tenantId: string, reviewerId: string): Promise<Review[]> {
    return stripMongoIds(await ReviewModel.find({ tenantId, reviewerId }).lean());
  }

  public async listVisibleReviewsForTarget(
    tenantId: string,
    targetUserId: string
  ): Promise<Review[]> {
    return stripMongoIds(
      await ReviewModel.find({ tenantId, isHidden: false, targetUserId })
        .sort({ createdAt: -1 })
        .lean()
    );
  }

  public async listAllReviews(tenantId: string): Promise<Review[]> {
    return stripMongoIds(await ReviewModel.find({ tenantId }).sort({ createdAt: -1 }).lean());
  }

  public async createReview(tenantId: string, review: Review): Promise<Review> {
    try {
      const created = await ReviewModel.create({ ...review, tenantId });
      return stripMongoId(created.toObject())!;
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new ConflictError('You have already reviewed this handover.');
      }
      throw err;
    }
  }

  public async updateReview(
    tenantId: string,
    reviewId: string,
    patch: Partial<Review>
  ): Promise<Review | null> {
    return stripMongoId(
      await ReviewModel.findOneAndUpdate(
        { tenantId, id: reviewId },
        { $set: { ...patch, tenantId } },
        { new: true }
      ).lean()
    );
  }

  public async findReportById(tenantId: string, reportId: string): Promise<Report | null> {
    return stripMongoId(await ReportModel.findOne({ tenantId, id: reportId }).lean());
  }

  public async listAllReports(tenantId: string): Promise<Report[]> {
    return stripMongoIds(await ReportModel.find({ tenantId }).sort({ createdAt: -1 }).lean());
  }

  public async createReport(tenantId: string, report: Report): Promise<Report> {
    const created = await ReportModel.create({ ...report, tenantId });
    return stripMongoId(created.toObject())!;
  }

  public async resolveReportAndOptionalListing(
    tenantId: string,
    reportId: string,
    status: 'Resolved' | 'Dismissed',
    resolutionNote: string,
    resolvedBy: string,
    removeTargetListing: boolean,
    nowIso: string
  ): Promise<{ report: Report; previousStatus: string } | null> {
    const existing = await this.findReportById(tenantId, reportId);
    if (!existing) return null;
    const previousStatus = existing.status;

    const updated = stripMongoId(
      await ReportModel.findOneAndUpdate(
        { tenantId, id: reportId },
        {
          $set: {
            status,
            resolutionNote,
            resolvedBy,
            resolvedAt: nowIso,
          },
        },
        { new: true }
      ).lean()
    );
    if (!updated) return null;

    if (removeTargetListing && updated.targetType === 'listing') {
      await ListingModel.updateOne(
        { tenantId, id: updated.targetId },
        {
          $set: {
            moderationStatus: 'Removed',
            moderationReason: `Removed via report ${updated.id}: ${resolutionNote}`,
            updatedAt: nowIso,
          },
        }
      );
    }

    return { report: updated, previousStatus };
  }

  public async listNotificationsByUser(
    tenantId: string,
    userId: string
  ): Promise<NotificationItem[]> {
    return stripMongoIds(
      await NotificationModel.find({ tenantId, userId }).sort({ createdAt: -1 }).lean()
    );
  }

  public async countUnreadNotifications(tenantId: string, userId: string): Promise<number> {
    return NotificationModel.countDocuments({ tenantId, userId, isRead: false });
  }

  public async markAllNotificationsRead(tenantId: string, userId: string): Promise<void> {
    await NotificationModel.updateMany({ tenantId, userId }, { $set: { isRead: true } });
  }

  public async markNotificationRead(
    tenantId: string,
    userId: string,
    notificationId: string
  ): Promise<void> {
    await NotificationModel.updateOne(
      { tenantId, id: notificationId, userId },
      { $set: { isRead: true } }
    );
  }

  public async enqueueOutboxNotification(tenantId: string, event: OutboxEvent): Promise<void> {
    const [delivered, queued] = await Promise.all([
      NotificationModel.findOne({
        tenantId,
        userId: event.payload.userId,
        eventKey: event.eventKey,
      }).lean(),
      OutboxEventModel.findOne({
        tenantId,
        'payload.userId': event.payload.userId,
        eventKey: event.eventKey,
        status: { $ne: 'DeadLetter' },
      }).lean(),
    ]);
    if (delivered || queued) return;
    await OutboxEventModel.create({ ...event, tenantId });
  }

  public async processOutboxBatch(tenantId?: string): Promise<number> {
    if (this.drainingOutbox) return 0;
    this.drainingOutbox = true;
    try {
      const query: Record<string, unknown> = { status: 'Pending' };
      if (tenantId) query.tenantId = tenantId;
      const pending = stripMongoIds(
        await OutboxEventModel.find(query).sort({ createdAt: 1 }).limit(100).lean()
      );
      if (pending.length === 0) return 0;

      let processed = 0;
      const nowIso = new Date().toISOString();
      for (const evt of pending) {
        try {
          if (evt.eventType === 'deliver_notification') {
            await NotificationModel.updateOne(
              {
                tenantId: evt.tenantId,
                userId: evt.payload.userId,
                eventKey: evt.eventKey,
              },
              {
                $setOnInsert: {
                  id: `not-${crypto.randomUUID().slice(0, 8)}`,
                  tenantId: evt.tenantId,
                  userId: evt.payload.userId,
                  eventKey: evt.eventKey,
                  type: evt.payload.type,
                  title: evt.payload.title,
                  body: evt.payload.body,
                  linkTab: evt.payload.linkTab,
                  linkId: evt.payload.linkId,
                  isRead: false,
                  createdAt: nowIso,
                },
              },
              { upsert: true }
            );
          }
          await OutboxEventModel.updateOne(
            { tenantId: evt.tenantId, id: evt.id },
            {
              $set: { status: 'Processed', processedAt: nowIso },
              $inc: { attempts: 1 },
            }
          );
          processed += 1;
        } catch (err) {
          const nextAttempts = evt.attempts + 1;
          await OutboxEventModel.updateOne(
            { tenantId: evt.tenantId, id: evt.id },
            {
              $set: {
                status: nextAttempts >= 3 ? 'DeadLetter' : 'Pending',
                lastError: err instanceof Error ? err.message : 'Outbox delivery error',
              },
              $inc: { attempts: 1 },
            }
          );
        }
      }
      return processed;
    } finally {
      this.drainingOutbox = false;
    }
  }

  public async getOutboxCounts(tenantId: string): Promise<{ pending: number; deadLetter: number }> {
    const [pending, deadLetter] = await Promise.all([
      OutboxEventModel.countDocuments({ tenantId, status: 'Pending' }),
      OutboxEventModel.countDocuments({ tenantId, status: 'DeadLetter' }),
    ]);
    return { pending, deadLetter };
  }

  public async appendAuditLog(tenantId: string, entry: AuditLog): Promise<void> {
    await AuditLogModel.create({ ...entry, tenantId });
  }

  public async listAuditLogs(tenantId: string, limit: number): Promise<AuditLog[]> {
    return stripMongoIds(
      await AuditLogModel.find({ tenantId }).sort({ timestamp: -1 }).limit(limit).lean()
    );
  }

  public async appendAnalyticsEvent(tenantId: string, event: AnalyticsEvent): Promise<void> {
    await AnalyticsEventModel.create({ ...event, tenantId });
  }
}
