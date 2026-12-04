import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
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
import { DEFAULT_INSTITUTE_CONFIG, DEFAULT_PILOT_TENANT_ID } from '../constants/domain.ts';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/appError.ts';
import { ensureDirExists } from '../utils/fileSecurity.ts';
import { buildSeedDatabase, DEFAULT_DATA_DIR } from './seed.ts';
import type {
  IReloopRepository,
  ListingDiscoveryQuery,
  ListingDiscoveryResult,
  ReloopDatabase,
  StoredFavorite,
  StoredUser,
  StoredVerification,
  TenantConfigRecord,
  UserStats,
} from './types.ts';

export class JsonReloopRepository implements IReloopRepository {
  private readonly dbPath: string;
  private readonly privateIdsDir: string;
  private readonly uploadsDir: string;
  private readonly tenantId: string;
  private db!: ReloopDatabase;
  private lockChain: Promise<void> = Promise.resolve();
  private drainingOutbox = false;

  constructor(options?: {
    dataDir?: string;
    dbPath?: string;
    tenantId?: string;
  }) {
    const dataDir = options?.dataDir || DEFAULT_DATA_DIR;
    this.dbPath = options?.dbPath || path.join(dataDir, 'reloop-db.json');
    this.privateIdsDir = path.join(dataDir, 'private-ids');
    this.uploadsDir = path.join(dataDir, 'uploads');
    this.tenantId = options?.tenantId || DEFAULT_PILOT_TENANT_ID;
  }

  public getPaths(): { dbPath: string; privateIdsDir: string; uploadsDir: string } {
    return {
      dbPath: this.dbPath,
      privateIdsDir: this.privateIdsDir,
      uploadsDir: this.uploadsDir,
    };
  }

  public async init(): Promise<void> {
    ensureDirExists(path.dirname(this.dbPath));
    ensureDirExists(this.privateIdsDir);
    ensureDirExists(this.uploadsDir);

    if (fs.existsSync(this.dbPath)) {
      try {
        const raw = fs.readFileSync(this.dbPath, 'utf8');
        this.db = this.normalizeLoadedDb(JSON.parse(raw) as Partial<ReloopDatabase>);
      } catch {
        this.db = buildSeedDatabase(this.tenantId, this.privateIdsDir);
        this.persistSync();
      }
    } else {
      this.db = buildSeedDatabase(this.tenantId, this.privateIdsDir);
      this.persistSync();
    }
  }

  public async close(): Promise<void> {
    // No external socket to close
  }

  public getDriver(): 'mongodb' | 'json' {
    return 'json';
  }

  public async ping(): Promise<boolean> {
    return Boolean(this.db);
  }

  private normalizeLoadedDb(loaded: Partial<ReloopDatabase>): ReloopDatabase {
    const fallback = buildSeedDatabase(this.tenantId, this.privateIdsDir);
    const t = loaded.institute?.id || this.tenantId;
    const tag = <T extends { tenantId?: string }>(arr: T[] | undefined): Array<T & { tenantId: string }> =>
      Array.isArray(arr) ? arr.map((item) => ({ ...item, tenantId: item.tenantId || t })) : [];

    return {
      institute: loaded.institute || fallback.institute,
      adminCredentialHash: loaded.adminCredentialHash ?? null,
      users: tag(loaded.users),
      verifications: tag(loaded.verifications),
      categories: tag(loaded.categories),
      listings: tag(loaded.listings),
      favorites: tag(loaded.favorites),
      requests: tag(loaded.requests),
      handovers: tag(loaded.handovers),
      reviews: tag(loaded.reviews),
      reports: tag(loaded.reports),
      notifications: tag(loaded.notifications),
      auditLogs: tag(loaded.auditLogs),
      analyticsEvents: tag(loaded.analyticsEvents),
      outbox: tag(loaded.outbox),
      revokedTokens: Array.isArray(loaded.revokedTokens) ? loaded.revokedTokens : [],
      idempotencyRecords: Array.isArray(loaded.idempotencyRecords) ? loaded.idempotencyRecords : [],
    };
  }

  private persistSync(): void {
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dbPath);
  }

  private async withLock<T>(fn: (db: ReloopDatabase) => T, persist = true): Promise<T> {
    const run = this.lockChain.then(() => {
      const result = fn(this.db);
      if (persist) {
        this.persistSync();
      }
      return result;
    });
    this.lockChain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  public async getTenantConfig(tenantId: string): Promise<TenantConfigRecord> {
    const base =
      this.db.institute.id === tenantId
        ? this.db.institute
        : { ...DEFAULT_INSTITUTE_CONFIG, id: tenantId };
    return {
      ...base,
      adminCredentialHash: this.db.adminCredentialHash,
    };
  }

  public async setAdminCredentialHashIfUnset(_tenantId: string, hash: string): Promise<boolean> {
    return this.withLock((db) => {
      if (db.adminCredentialHash) return false;
      db.adminCredentialHash = hash;
      return true;
    });
  }

  public async isTokenRevoked(sid: string): Promise<boolean> {
    const now = Date.now();
    return (this.db.revokedTokens || []).some(
      (r) => r.sid === sid && Date.parse(r.expiresAt) > now
    );
  }

  public async revokeToken(sid: string, tenantId: string, expiresAt: Date): Promise<void> {
    await this.withLock((db) => {
      const now = Date.now();
      db.revokedTokens = (db.revokedTokens || []).filter((r) => Date.parse(r.expiresAt) > now);
      if (!db.revokedTokens.some((r) => r.sid === sid)) {
        db.revokedTokens.push({ sid, tenantId, expiresAt: expiresAt.toISOString() });
      }
    });
  }

  public async getIdempotencyRecord(
    tenantId: string,
    actorId: string,
    method: string,
    reqPath: string,
    key: string
  ): Promise<{ statusCode: number; responseBody: unknown } | null> {
    const now = Date.now();
    const rec = (this.db.idempotencyRecords || []).find(
      (r) =>
        r.tenantId === tenantId &&
        r.actorId === actorId &&
        r.method === method &&
        r.path === reqPath &&
        r.key === key &&
        Date.parse(r.expiresAt) > now
    );
    return rec ? { statusCode: rec.statusCode, responseBody: rec.responseBody } : null;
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
    await this.withLock((db) => {
      const now = Date.now();
      db.idempotencyRecords = (db.idempotencyRecords || []).filter(
        (r) => Date.parse(r.expiresAt) > now
      );
      const exists = db.idempotencyRecords.some(
        (r) =>
          r.tenantId === record.tenantId &&
          r.actorId === record.actorId &&
          r.method === record.method &&
          r.path === record.path &&
          r.key === record.key
      );
      if (!exists) {
        db.idempotencyRecords.push({
          ...record,
          expiresAt: record.expiresAt.toISOString(),
        });
      }
    });
  }

  public async findUserById(tenantId: string, userId: string): Promise<StoredUser | null> {
    return this.db.users.find((u) => u.tenantId === tenantId && u.id === userId) || null;
  }

  public async findUserByEmail(tenantId: string, email: string): Promise<StoredUser | null> {
    const normalized = email.toLowerCase();
    return (
      this.db.users.find((u) => u.tenantId === tenantId && u.email.toLowerCase() === normalized) ||
      null
    );
  }

  public async findUserByEnrolment(
    tenantId: string,
    enrolmentNumber: string
  ): Promise<StoredUser | null> {
    const normalized = enrolmentNumber.toUpperCase();
    return (
      this.db.users.find(
        (u) => u.tenantId === tenantId && u.enrolmentNumber.toUpperCase() === normalized
      ) || null
    );
  }

  public async listDemoStudents(tenantId: string): Promise<StoredUser[]> {
    return this.db.users.filter((u) => u.tenantId === tenantId && u.isDemo && u.role === 'student');
  }

  public async listUsers(tenantId: string): Promise<StoredUser[]> {
    return this.db.users.filter((u) => u.tenantId === tenantId);
  }

  public async createUser(tenantId: string, user: StoredUser): Promise<StoredUser> {
    return this.withLock((db) => {
      if (
        db.users.some(
          (u) => u.tenantId === tenantId && u.email.toLowerCase() === user.email.toLowerCase()
        )
      ) {
        throw new ConflictError('An account with this email already exists.');
      }
      if (
        db.users.some(
          (u) =>
            u.tenantId === tenantId &&
            u.enrolmentNumber.toUpperCase() === user.enrolmentNumber.toUpperCase()
        )
      ) {
        throw new ConflictError('This enrolment number is already registered.');
      }
      const created = { ...user, tenantId };
      db.users.push(created);
      return created;
    });
  }

  public async updateUser(
    tenantId: string,
    userId: string,
    patch: Partial<StoredUser>
  ): Promise<StoredUser | null> {
    return this.withLock((db) => {
      const user = db.users.find((u) => u.tenantId === tenantId && u.id === userId);
      if (!user) return null;
      Object.assign(user, patch, { tenantId });
      return { ...user };
    });
  }

  private computeUserStatsFromDb(tenantId: string, userId: string): UserStats {
    const completedHandoversCount = this.db.handovers.filter(
      (h) =>
        h.tenantId === tenantId &&
        h.status === 'Completed' &&
        (h.buyerId === userId || h.sellerId === userId)
    ).length;
    const userReviews = this.db.reviews.filter(
      (r) => r.tenantId === tenantId && !r.isHidden && r.targetUserId === userId
    );
    const averageRating =
      userReviews.length > 0
        ? Number((userReviews.reduce((acc, r) => acc + r.rating, 0) / userReviews.length).toFixed(1))
        : 5.0;
    return {
      completedHandoversCount,
      averageRating,
      reviewsCount: userReviews.length,
    };
  }

  public async getUserStats(tenantId: string, userId: string): Promise<UserStats> {
    return this.computeUserStatsFromDb(tenantId, userId);
  }

  public async getUserStatsMap(
    tenantId: string,
    userIds: string[]
  ): Promise<Map<string, UserStats>> {
    const map = new Map<string, UserStats>();
    for (const uid of userIds) {
      map.set(uid, this.computeUserStatsFromDb(tenantId, uid));
    }
    return map;
  }

  public async listVerificationsByUser(
    tenantId: string,
    userId: string
  ): Promise<StoredVerification[]> {
    return this.db.verifications
      .filter((v) => v.tenantId === tenantId && v.userId === userId)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }

  public async listVerifications(tenantId: string): Promise<StoredVerification[]> {
    return this.db.verifications.filter((v) => v.tenantId === tenantId);
  }

  public async findVerificationById(
    tenantId: string,
    verId: string
  ): Promise<StoredVerification | null> {
    return this.db.verifications.find((v) => v.tenantId === tenantId && v.id === verId) || null;
  }

  public async createVerificationAndMarkPending(
    tenantId: string,
    submission: StoredVerification,
    userPatch: { enrolmentNumber: string; programBatch: string }
  ): Promise<{ user: StoredUser; submission: StoredVerification }> {
    return this.withLock((db) => {
      const user = db.users.find((u) => u.tenantId === tenantId && u.id === submission.userId);
      if (!user) throw new NotFoundError('Student account not found.');
      user.enrolmentNumber = userPatch.enrolmentNumber;
      user.programBatch = userPatch.programBatch;
      user.verificationStatus = 'Pending';
      const created = { ...submission, tenantId };
      db.verifications.unshift(created);
      return { user: { ...user }, submission: created };
    });
  }

  public async decideVerification(
    tenantId: string,
    verId: string,
    decision: 'Verified' | 'Rejected',
    reviewedBy: string,
    reason: string | null,
    reviewedAt: string
  ): Promise<{ verification: StoredVerification; user: StoredUser; previousStatus: string } | null> {
    return this.withLock((db) => {
      const ver = db.verifications.find((v) => v.tenantId === tenantId && v.id === verId);
      if (!ver) return null;
      const user = db.users.find((u) => u.tenantId === tenantId && u.id === ver.userId);
      if (!user) return null;

      const previousStatus = ver.status;
      ver.status = decision;
      ver.reviewedAt = reviewedAt;
      ver.reviewedBy = reviewedBy;
      ver.rejectionReason = decision === 'Rejected' ? reason : null;
      user.verificationStatus = decision;

      return { verification: { ...ver }, user: { ...user }, previousStatus };
    });
  }

  public async listCategories(tenantId: string, activeOnly = false): Promise<Category[]> {
    return this.db.categories.filter(
      (c) => c.tenantId === tenantId && (!activeOnly || c.isActive)
    );
  }

  public async findCategoryById(tenantId: string, catId: string): Promise<Category | null> {
    return this.db.categories.find((c) => c.tenantId === tenantId && c.id === catId) || null;
  }

  public async findCategoryByNameOrSlug(
    tenantId: string,
    name: string,
    slug: string
  ): Promise<Category | null> {
    const lowerName = name.toLowerCase();
    return (
      this.db.categories.find(
        (c) => c.tenantId === tenantId && (c.name.toLowerCase() === lowerName || c.slug === slug)
      ) || null
    );
  }

  public async createCategory(tenantId: string, cat: Category): Promise<Category> {
    return this.withLock((db) => {
      const exists = db.categories.some(
        (c) =>
          c.tenantId === tenantId &&
          (c.name.toLowerCase() === cat.name.toLowerCase() || c.slug === cat.slug)
      );
      if (exists) throw new ConflictError('Category already exists.');
      const created = { ...cat, tenantId };
      db.categories.push(created);
      return created;
    });
  }

  public async updateCategory(
    tenantId: string,
    catId: string,
    patch: Partial<Category>
  ): Promise<Category | null> {
    return this.withLock((db) => {
      const cat = db.categories.find((c) => c.tenantId === tenantId && c.id === catId);
      if (!cat) return null;
      Object.assign(cat, patch, { tenantId });
      return { ...cat };
    });
  }

  public async countListings(tenantId: string): Promise<number> {
    return this.db.listings.filter((l) => l.tenantId === tenantId).length;
  }

  public async findListingById(tenantId: string, listingId: string): Promise<Listing | null> {
    return this.db.listings.find((l) => l.tenantId === tenantId && l.id === listingId) || null;
  }

  public async listListingsByOwner(tenantId: string, ownerId: string): Promise<Listing[]> {
    return this.db.listings.filter((l) => l.tenantId === tenantId && l.ownerId === ownerId);
  }

  public async listAllListings(tenantId: string): Promise<Listing[]> {
    return this.db.listings.filter((l) => l.tenantId === tenantId);
  }

  public async queryApprovedOpenListings(
    tenantId: string,
    query: ListingDiscoveryQuery
  ): Promise<ListingDiscoveryResult> {
    const scopedListings = this.db.listings.filter((l) => l.tenantId === tenantId);
    const approvedOpen = scopedListings.filter(
      (l) => l.moderationStatus === 'Approved' && l.availability === 'Open'
    );

    const q = query.q.toLowerCase();
    const filtered = approvedOpen.filter((l) => {
      if (q) {
        const hay =
          `${l.title} ${l.description} ${l.category} ${l.ownerName} ${l.handoverSpot} ${l.bundleItems.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (query.category !== 'all' && l.category !== query.category) return false;
      if (query.type === 'Bundle') {
        if (l.format !== 'bundle') return false;
      } else if (query.type !== 'all' && l.type !== query.type) {
        return false;
      }
      if (query.condition !== 'all' && l.condition !== query.condition) return false;
      if (query.clearanceOnly && !l.isClearance) return false;
      if (query.minPrice !== null && l.priceInr < query.minPrice) return false;
      if (query.maxPrice !== null && l.priceInr > query.maxPrice) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (query.sort === 'price-asc') return a.priceInr - b.priceInr || a.id.localeCompare(b.id);
      if (query.sort === 'price-desc') return b.priceInr - a.priceInr || a.id.localeCompare(b.id);
      return (
        (b.approvedAt || b.createdAt).localeCompare(a.approvedAt || a.createdAt) ||
        a.id.localeCompare(b.id)
      );
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const safePage = Math.min(query.page, totalPages);
    const start = (safePage - 1) * query.limit;
    const items = filtered.slice(start, start + query.limit);

    const clearanceSpotlights = approvedOpen.filter((l) => l.isClearance).slice(0, 3);
    const verifiedPeersCount = this.db.users.filter(
      (u) => u.tenantId === tenantId && u.verificationStatus === 'Verified' && !u.isBlocked
    ).length;

    return {
      items,
      total,
      page: safePage,
      limit: query.limit,
      totalPages,
      clearanceSpotlights,
      stats: {
        approvedCount: approvedOpen.length,
        clearanceCount: approvedOpen.filter((l) => l.isClearance).length,
        verifiedPeersCount,
      },
    };
  }

  public async createListing(tenantId: string, listing: Listing): Promise<Listing> {
    return this.withLock((db) => {
      const created = { ...listing, tenantId };
      db.listings.unshift(created);
      return created;
    });
  }

  public async updateListing(
    tenantId: string,
    listingId: string,
    patch: Partial<Listing>
  ): Promise<Listing | null> {
    return this.withLock((db) => {
      const listing = db.listings.find((l) => l.tenantId === tenantId && l.id === listingId);
      if (!listing) return null;
      Object.assign(listing, patch, { tenantId });
      return { ...listing };
    });
  }

  public async listFavoriteListingIdsByUser(tenantId: string, userId: string): Promise<string[]> {
    return this.db.favorites
      .filter((f) => f.tenantId === tenantId && f.userId === userId)
      .map((f) => f.listingId);
  }

  public async listFavoriteListingsByUser(tenantId: string, userId: string): Promise<Listing[]> {
    const favSet = new Set(await this.listFavoriteListingIdsByUser(tenantId, userId));
    return this.db.listings.filter(
      (l) => l.tenantId === tenantId && favSet.has(l.id) && l.moderationStatus === 'Approved'
    );
  }

  public async isFavorited(tenantId: string, userId: string, listingId: string): Promise<boolean> {
    return this.db.favorites.some(
      (f) => f.tenantId === tenantId && f.userId === userId && f.listingId === listingId
    );
  }

  public async addFavorite(tenantId: string, fav: StoredFavorite): Promise<void> {
    await this.withLock((db) => {
      const exists = db.favorites.some(
        (f) => f.tenantId === tenantId && f.userId === fav.userId && f.listingId === fav.listingId
      );
      if (!exists) {
        db.favorites.push({ ...fav, tenantId });
      }
    });
  }

  public async removeFavorite(tenantId: string, userId: string, listingId: string): Promise<void> {
    await this.withLock((db) => {
      db.favorites = db.favorites.filter(
        (f) => !(f.tenantId === tenantId && f.userId === userId && f.listingId === listingId)
      );
    });
  }

  public async findRequestById(tenantId: string, requestId: string): Promise<ListingRequest | null> {
    return this.db.requests.find((r) => r.tenantId === tenantId && r.id === requestId) || null;
  }

  public async findActiveRequestForListingByUser(
    tenantId: string,
    listingId: string,
    requesterId: string
  ): Promise<ListingRequest | null> {
    return (
      this.db.requests.find(
        (r) =>
          r.tenantId === tenantId &&
          r.listingId === listingId &&
          r.requesterId === requesterId &&
          (r.status === 'Pending' || r.status === 'Accepted')
      ) || null
    );
  }

  public async listRequestsByRequester(
    tenantId: string,
    requesterId: string
  ): Promise<ListingRequest[]> {
    return this.db.requests.filter((r) => r.tenantId === tenantId && r.requesterId === requesterId);
  }

  public async listRequestsBySeller(tenantId: string, sellerId: string): Promise<ListingRequest[]> {
    return this.db.requests.filter((r) => r.tenantId === tenantId && r.sellerId === sellerId);
  }

  public async listAllRequests(tenantId: string): Promise<ListingRequest[]> {
    return this.db.requests.filter((r) => r.tenantId === tenantId);
  }

  public async createRequest(tenantId: string, request: ListingRequest): Promise<ListingRequest> {
    return this.withLock((db) => {
      const dup = db.requests.find(
        (r) =>
          r.tenantId === tenantId &&
          r.listingId === request.listingId &&
          r.requesterId === request.requesterId &&
          (r.status === 'Pending' || r.status === 'Accepted')
      );
      if (dup) {
        throw new ConflictError('You already have an active request for this listing.', {
          request: dup,
        });
      }
      const created = { ...request, tenantId };
      db.requests.unshift(created);
      return created;
    });
  }

  public async cancelPendingRequest(
    tenantId: string,
    requestId: string,
    requesterId: string,
    nowIso: string
  ): Promise<ListingRequest | null> {
    return this.withLock((db) => {
      const request = db.requests.find((r) => r.tenantId === tenantId && r.id === requestId);
      if (!request) return null;
      if (request.requesterId !== requesterId) {
        throw new ForbiddenError('Only the requester can cancel this request.');
      }
      if (request.status !== 'Pending') {
        throw new ConflictError(`Cannot cancel a request that is already ${request.status}.`);
      }
      request.status = 'Cancelled';
      request.updatedAt = nowIso;
      return { ...request };
    });
  }

  public async rejectPendingRequest(
    tenantId: string,
    requestId: string,
    sellerId: string,
    reason: string,
    nowIso: string
  ): Promise<ListingRequest | null> {
    return this.withLock((db) => {
      const request = db.requests.find((r) => r.tenantId === tenantId && r.id === requestId);
      if (!request) return null;
      if (request.sellerId !== sellerId) {
        throw new ForbiddenError('Only the listing owner can reject requests.');
      }
      if (request.status !== 'Pending') {
        throw new ConflictError(`Cannot reject a request in ${request.status} state.`);
      }
      request.status = 'Rejected';
      request.decisionReason = reason;
      request.updatedAt = nowIso;
      return { ...request };
    });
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
    return this.withLock((db) => {
      const request = db.requests.find((r) => r.tenantId === tenantId && r.id === requestId);
      if (!request) throw new NotFoundError('Request not found.');
      if (request.sellerId !== sellerId) {
        throw new ForbiddenError('Only the listing owner can accept a buyer.');
      }
      if (request.status !== 'Pending') {
        throw new ConflictError(`This request is already ${request.status} and cannot be accepted.`);
      }

      const listing = db.listings.find((l) => l.tenantId === tenantId && l.id === request.listingId);
      if (!listing) throw new NotFoundError('Associated listing not found.');
      if (
        listing.moderationStatus !== 'Approved' ||
        listing.availability !== 'Open' ||
        listing.acceptedRequestId !== null
      ) {
        throw new ConflictError('Another buyer has already been accepted for this listing.');
      }

      request.status = 'Accepted';
      request.updatedAt = nowIso;

      listing.availability = 'Committed';
      listing.acceptedRequestId = request.id;
      listing.updatedAt = nowIso;

      const closedCompetitors: ListingRequest[] = [];
      for (const comp of db.requests) {
        if (
          comp.tenantId === tenantId &&
          comp.listingId === listing.id &&
          comp.id !== request.id &&
          comp.status === 'Pending'
        ) {
          comp.status = 'Closed';
          comp.decisionReason = 'Seller accepted another buyer.';
          comp.updatedAt = nowIso;
          closedCompetitors.push({ ...comp });
        }
      }

      const hoCount = db.handovers.filter((h) => h.tenantId === tenantId).length;
      const hoCode = `HO-2026-${String(90 + hoCount).padStart(3, '0')}`;
      const handover = { ...createHandover({ request, listing, hoCode }), tenantId };
      db.handovers.unshift(handover);

      return {
        request: { ...request },
        listing: { ...listing },
        handover,
        closedCompetitors,
      };
    });
  }

  public async findHandoverById(tenantId: string, handoverId: string): Promise<Handover | null> {
    return this.db.handovers.find((h) => h.tenantId === tenantId && h.id === handoverId) || null;
  }

  public async listHandoversForUser(tenantId: string, userId: string): Promise<Handover[]> {
    return this.db.handovers.filter(
      (h) => h.tenantId === tenantId && (h.buyerId === userId || h.sellerId === userId)
    );
  }

  public async listAllHandovers(tenantId: string): Promise<Handover[]> {
    return this.db.handovers.filter((h) => h.tenantId === tenantId);
  }

  public async updateHandoverPlan(
    tenantId: string,
    handoverId: string,
    patch: Partial<Handover>
  ): Promise<Handover | null> {
    return this.withLock((db) => {
      const ho = db.handovers.find((h) => h.tenantId === tenantId && h.id === handoverId);
      if (!ho) return null;
      Object.assign(ho, patch, { tenantId });
      return { ...ho };
    });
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
    return this.withLock((db) => {
      const ho = db.handovers.find((h) => h.tenantId === tenantId && h.id === handoverId);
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
      if (isBuyer && !ho.buyerConfirmedAt) {
        ho.buyerConfirmedAt = nowIso;
        newlyConfirmedParty = 'buyer';
      }
      if (isSeller && !ho.sellerConfirmedAt) {
        ho.sellerConfirmedAt = nowIso;
        newlyConfirmedParty = 'seller';
      }

      let becameCompleted = false;
      if (ho.buyerConfirmedAt && ho.sellerConfirmedAt) {
        if (ho.status !== 'Completed') {
          becameCompleted = true;
        }
        ho.status = 'Completed';
        ho.completedAt = ho.completedAt || nowIso;
        const listing = db.listings.find((l) => l.tenantId === tenantId && l.id === ho.listingId);
        if (listing) {
          listing.availability = 'Completed';
          listing.updatedAt = nowIso;
        }
      } else if (ho.buyerConfirmedAt) {
        ho.status = 'AwaitingSeller';
      } else if (ho.sellerConfirmedAt) {
        ho.status = 'AwaitingBuyer';
      }

      if (newlyConfirmedParty || becameCompleted) {
        ho.updatedAt = nowIso;
      }

      return {
        handover: { ...ho },
        previousStatus,
        newlyConfirmedParty,
        becameCompleted,
      };
    });
  }

  public async recordHandoverOutcomeAtomic(
    tenantId: string,
    handoverId: string,
    outcome: 'Cancelled' | 'Failed' | 'NoShow',
    reason: string,
    nowIso: string
  ): Promise<{ handover: Handover; previousStatus: HandoverStatus }> {
    return this.withLock((db) => {
      const ho = db.handovers.find((h) => h.tenantId === tenantId && h.id === handoverId);
      if (!ho) throw new NotFoundError('Handover not found.');
      if (ho.status === 'Completed') {
        throw new ConflictError('Completed handovers cannot be cancelled.');
      }
      const previousStatus = ho.status;
      ho.status = outcome;
      ho.outcomeReason = reason;
      ho.updatedAt = nowIso;

      const listing = db.listings.find((l) => l.tenantId === tenantId && l.id === ho.listingId);
      if (listing && listing.availability === 'Committed') {
        listing.availability = 'Closed';
        listing.updatedAt = nowIso;
      }
      return { handover: { ...ho }, previousStatus };
    });
  }

  public async adminForceHandoverAtomic(
    tenantId: string,
    handoverId: string,
    action: 'force_complete' | 'reopen_listing',
    reason: string,
    nowIso: string
  ): Promise<{ handover: Handover; previousStatus: HandoverStatus }> {
    return this.withLock((db) => {
      const ho = db.handovers.find((h) => h.tenantId === tenantId && h.id === handoverId);
      if (!ho) throw new NotFoundError('Handover not found.');

      const previousStatus = ho.status;
      if (action === 'force_complete') {
        ho.status = 'Completed';
        ho.completedAt = ho.completedAt || nowIso;
        ho.buyerConfirmedAt = ho.buyerConfirmedAt || nowIso;
        ho.sellerConfirmedAt = ho.sellerConfirmedAt || nowIso;
        ho.adminForceReason = reason;
        const listing = db.listings.find((l) => l.tenantId === tenantId && l.id === ho.listingId);
        if (listing) {
          listing.availability = 'Completed';
          listing.updatedAt = nowIso;
        }
      } else {
        ho.status = 'Cancelled';
        ho.outcomeReason = `Admin reopened listing: ${reason}`;
        ho.adminForceReason = reason;
        const listing = db.listings.find((l) => l.tenantId === tenantId && l.id === ho.listingId);
        if (listing) {
          listing.availability = 'Open';
          listing.acceptedRequestId = null;
          listing.updatedAt = nowIso;
        }
        const reqObj = db.requests.find((r) => r.tenantId === tenantId && r.id === ho.requestId);
        if (reqObj) {
          reqObj.status = 'Cancelled';
          reqObj.updatedAt = nowIso;
        }
      }
      ho.updatedAt = nowIso;
      return { handover: { ...ho }, previousStatus };
    });
  }

  public async findReviewById(tenantId: string, reviewId: string): Promise<Review | null> {
    return this.db.reviews.find((r) => r.tenantId === tenantId && r.id === reviewId) || null;
  }

  public async findReviewByHandoverAndReviewer(
    tenantId: string,
    handoverId: string,
    reviewerId: string
  ): Promise<Review | null> {
    return (
      this.db.reviews.find(
        (r) => r.tenantId === tenantId && r.handoverId === handoverId && r.reviewerId === reviewerId
      ) || null
    );
  }

  public async listReviewsForUser(tenantId: string, userId: string): Promise<Review[]> {
    return this.db.reviews.filter(
      (r) =>
        r.tenantId === tenantId &&
        !r.isHidden &&
        (r.targetUserId === userId || r.reviewerId === userId)
    );
  }

  public async listReviewsByReviewer(tenantId: string, reviewerId: string): Promise<Review[]> {
    return this.db.reviews.filter((r) => r.tenantId === tenantId && r.reviewerId === reviewerId);
  }

  public async listVisibleReviewsForTarget(
    tenantId: string,
    targetUserId: string
  ): Promise<Review[]> {
    return this.db.reviews.filter(
      (r) => r.tenantId === tenantId && !r.isHidden && r.targetUserId === targetUserId
    );
  }

  public async listAllReviews(tenantId: string): Promise<Review[]> {
    return this.db.reviews.filter((r) => r.tenantId === tenantId);
  }

  public async createReview(tenantId: string, review: Review): Promise<Review> {
    return this.withLock((db) => {
      const dup = db.reviews.some(
        (r) =>
          r.tenantId === tenantId &&
          r.handoverId === review.handoverId &&
          r.reviewerId === review.reviewerId
      );
      if (dup) throw new ConflictError('You have already reviewed this handover.');
      const created = { ...review, tenantId };
      db.reviews.unshift(created);
      return created;
    });
  }

  public async updateReview(
    tenantId: string,
    reviewId: string,
    patch: Partial<Review>
  ): Promise<Review | null> {
    return this.withLock((db) => {
      const rev = db.reviews.find((r) => r.tenantId === tenantId && r.id === reviewId);
      if (!rev) return null;
      Object.assign(rev, patch, { tenantId });
      return { ...rev };
    });
  }

  public async findReportById(tenantId: string, reportId: string): Promise<Report | null> {
    return this.db.reports.find((r) => r.tenantId === tenantId && r.id === reportId) || null;
  }

  public async listAllReports(tenantId: string): Promise<Report[]> {
    return this.db.reports.filter((r) => r.tenantId === tenantId);
  }

  public async createReport(tenantId: string, report: Report): Promise<Report> {
    return this.withLock((db) => {
      const created = { ...report, tenantId };
      db.reports.unshift(created);
      return created;
    });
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
    return this.withLock((db) => {
      const report = db.reports.find((r) => r.tenantId === tenantId && r.id === reportId);
      if (!report) return null;
      const previousStatus = report.status;
      report.status = status;
      report.resolutionNote = resolutionNote;
      report.resolvedBy = resolvedBy;
      report.resolvedAt = nowIso;

      if (removeTargetListing && report.targetType === 'listing') {
        const listing = db.listings.find((l) => l.tenantId === tenantId && l.id === report.targetId);
        if (listing) {
          listing.moderationStatus = 'Removed';
          listing.moderationReason = `Removed via report ${report.id}: ${resolutionNote}`;
          listing.updatedAt = nowIso;
        }
      }
      return { report: { ...report }, previousStatus };
    });
  }

  public async listNotificationsByUser(
    tenantId: string,
    userId: string
  ): Promise<NotificationItem[]> {
    return this.db.notifications.filter((n) => n.tenantId === tenantId && n.userId === userId);
  }

  public async countUnreadNotifications(tenantId: string, userId: string): Promise<number> {
    return this.db.notifications.filter(
      (n) => n.tenantId === tenantId && n.userId === userId && !n.isRead
    ).length;
  }

  public async markAllNotificationsRead(tenantId: string, userId: string): Promise<void> {
    await this.withLock((db) => {
      for (const n of db.notifications) {
        if (n.tenantId === tenantId && n.userId === userId) {
          n.isRead = true;
        }
      }
    });
  }

  public async markNotificationRead(
    tenantId: string,
    userId: string,
    notificationId: string
  ): Promise<void> {
    await this.withLock((db) => {
      const n = db.notifications.find(
        (item) => item.tenantId === tenantId && item.id === notificationId && item.userId === userId
      );
      if (n) n.isRead = true;
    });
  }

  public async enqueueOutboxNotification(tenantId: string, event: OutboxEvent): Promise<void> {
    await this.withLock((db) => {
      const alreadyDelivered = db.notifications.some(
        (n) =>
          n.tenantId === tenantId &&
          n.userId === event.payload.userId &&
          n.eventKey === event.eventKey
      );
      const alreadyQueued = db.outbox.some(
        (o) =>
          o.tenantId === tenantId &&
          o.payload.userId === event.payload.userId &&
          o.eventKey === event.eventKey &&
          o.status !== 'DeadLetter'
      );
      if (alreadyDelivered || alreadyQueued) return;
      db.outbox.unshift({ ...event, tenantId });
    });
  }

  public async processOutboxBatch(tenantId?: string): Promise<number> {
    if (this.drainingOutbox) return 0;
    const hasPending = this.db.outbox.some(
      (o) => o.status === 'Pending' && (!tenantId || o.tenantId === tenantId)
    );
    if (!hasPending) return 0;

    this.drainingOutbox = true;
    try {
      return await this.withLock((db) => {
        let processed = 0;
        const nowIso = new Date().toISOString();
        for (const evt of db.outbox) {
          if (evt.status !== 'Pending') continue;
          if (tenantId && evt.tenantId !== tenantId) continue;
          try {
            if (evt.eventType === 'deliver_notification') {
              const exists = db.notifications.some(
                (n) =>
                  n.tenantId === evt.tenantId &&
                  n.userId === evt.payload.userId &&
                  n.eventKey === evt.eventKey
              );
              if (!exists) {
                db.notifications.unshift({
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
                });
              }
            }
            evt.status = 'Processed';
            evt.processedAt = nowIso;
            evt.attempts += 1;
            processed += 1;
          } catch (err) {
            evt.attempts += 1;
            evt.lastError = err instanceof Error ? err.message : 'Outbox delivery error';
            if (evt.attempts >= 3) {
              evt.status = 'DeadLetter';
            }
          }
        }
        if (db.outbox.length > 400) {
          const pendingOrDead = db.outbox.filter((o) => o.status !== 'Processed');
          const recentProcessed = db.outbox.filter((o) => o.status === 'Processed').slice(0, 300);
          db.outbox = [...pendingOrDead, ...recentProcessed];
        }
        return processed;
      });
    } finally {
      this.drainingOutbox = false;
    }
  }

  public async getOutboxCounts(tenantId: string): Promise<{ pending: number; deadLetter: number }> {
    const scoped = this.db.outbox.filter((o) => o.tenantId === tenantId);
    return {
      pending: scoped.filter((o) => o.status === 'Pending').length,
      deadLetter: scoped.filter((o) => o.status === 'DeadLetter').length,
    };
  }

  public async appendAuditLog(tenantId: string, entry: AuditLog): Promise<void> {
    await this.withLock((db) => {
      db.auditLogs.unshift({ ...entry, tenantId });
    });
  }

  public async listAuditLogs(tenantId: string, limit: number): Promise<AuditLog[]> {
    return this.db.auditLogs.filter((a) => a.tenantId === tenantId).slice(0, limit);
  }

  public async appendAnalyticsEvent(tenantId: string, event: AnalyticsEvent): Promise<void> {
    await this.withLock((db) => {
      db.analyticsEvents.unshift({ ...event, tenantId });
      if (db.analyticsEvents.length > 500) {
        db.analyticsEvents.length = 500;
      }
    });
  }
}
