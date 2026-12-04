import type {
  AnalyticsEvent,
  AuditLog,
  Category,
  Handover,
  HandoverStatus,
  InstituteConfig,
  Listing,
  ListingRequest,
  NotificationItem,
  OutboxEvent,
  Report,
  Review,
  UserRole,
  VerificationStatus,
  VerificationSubmission,
} from '../../src/types/reloop.ts';

export interface StoredUser {
  id: string;
  tenantId: string;
  fullName: string;
  enrolmentNumber: string;
  email: string;
  programBatch: string;
  role: UserRole;
  passwordHash: string;
  verificationStatus: VerificationStatus;
  isBlocked: boolean;
  blockReason: string | null;
  preferredSpot: string;
  bio: string;
  isDemo: boolean;
  createdAt: string;
}

export interface StoredVerification extends VerificationSubmission {
  idImageFilename: string | null;
}

export interface StoredFavorite {
  id: string;
  tenantId: string;
  userId: string;
  listingId: string;
  createdAt: string;
}

export interface TenantConfigRecord extends InstituteConfig {
  adminCredentialHash: string | null;
}

export interface UserStats {
  completedHandoversCount: number;
  averageRating: number;
  reviewsCount: number;
}

export interface ListingDiscoveryQuery {
  q: string;
  category: string;
  type: string;
  condition: string;
  clearanceOnly: boolean;
  sort: string;
  minPrice: number | null;
  maxPrice: number | null;
  page: number;
  limit: number;
}

export interface ListingDiscoveryResult {
  items: Listing[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  clearanceSpotlights: Listing[];
  stats: {
    approvedCount: number;
    clearanceCount: number;
    verifiedPeersCount: number;
  };
}

export interface ReloopDatabase {
  institute: InstituteConfig;
  adminCredentialHash: string | null;
  users: StoredUser[];
  verifications: StoredVerification[];
  categories: Category[];
  listings: Listing[];
  favorites: StoredFavorite[];
  requests: ListingRequest[];
  handovers: Handover[];
  reviews: Review[];
  reports: Report[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  analyticsEvents: AnalyticsEvent[];
  outbox: OutboxEvent[];
  revokedTokens?: Array<{ sid: string; tenantId: string; expiresAt: string }>;
  idempotencyRecords?: Array<{
    tenantId: string;
    actorId: string;
    method: string;
    path: string;
    key: string;
    statusCode: number;
    responseBody: unknown;
    expiresAt: string;
  }>;
}

export interface IReloopRepository {
  init(): Promise<void>;
  close(): Promise<void>;
  getDriver(): 'mongodb' | 'json';
  ping(): Promise<boolean>;

  getTenantConfig(tenantId: string): Promise<TenantConfigRecord>;
  setAdminCredentialHashIfUnset(tenantId: string, hash: string): Promise<boolean>;

  isTokenRevoked(sid: string): Promise<boolean>;
  revokeToken(sid: string, tenantId: string, expiresAt: Date): Promise<void>;

  getIdempotencyRecord(
    tenantId: string,
    actorId: string,
    method: string,
    path: string,
    key: string
  ): Promise<{ statusCode: number; responseBody: unknown } | null>;
  saveIdempotencyRecord(record: {
    tenantId: string;
    actorId: string;
    method: string;
    path: string;
    key: string;
    statusCode: number;
    responseBody: unknown;
    expiresAt: Date;
  }): Promise<void>;

  findUserById(tenantId: string, userId: string): Promise<StoredUser | null>;
  findUserByEmail(tenantId: string, email: string): Promise<StoredUser | null>;
  findUserByEnrolment(tenantId: string, enrolmentNumber: string): Promise<StoredUser | null>;
  listDemoStudents(tenantId: string): Promise<StoredUser[]>;
  listUsers(tenantId: string): Promise<StoredUser[]>;
  createUser(tenantId: string, user: StoredUser): Promise<StoredUser>;
  updateUser(tenantId: string, userId: string, patch: Partial<StoredUser>): Promise<StoredUser | null>;
  getUserStats(tenantId: string, userId: string): Promise<UserStats>;
  getUserStatsMap(tenantId: string, userIds: string[]): Promise<Map<string, UserStats>>;

  listVerificationsByUser(tenantId: string, userId: string): Promise<StoredVerification[]>;
  listVerifications(tenantId: string): Promise<StoredVerification[]>;
  findVerificationById(tenantId: string, verId: string): Promise<StoredVerification | null>;
  createVerificationAndMarkPending(
    tenantId: string,
    submission: StoredVerification,
    userPatch: { enrolmentNumber: string; programBatch: string }
  ): Promise<{ user: StoredUser; submission: StoredVerification }>;
  decideVerification(
    tenantId: string,
    verId: string,
    decision: 'Verified' | 'Rejected',
    reviewedBy: string,
    reason: string | null,
    reviewedAt: string
  ): Promise<{ verification: StoredVerification; user: StoredUser; previousStatus: string } | null>;

  listCategories(tenantId: string, activeOnly?: boolean): Promise<Category[]>;
  findCategoryById(tenantId: string, catId: string): Promise<Category | null>;
  findCategoryByNameOrSlug(tenantId: string, name: string, slug: string): Promise<Category | null>;
  createCategory(tenantId: string, cat: Category): Promise<Category>;
  updateCategory(tenantId: string, catId: string, patch: Partial<Category>): Promise<Category | null>;

  countListings(tenantId: string): Promise<number>;
  findListingById(tenantId: string, listingId: string): Promise<Listing | null>;
  listListingsByOwner(tenantId: string, ownerId: string): Promise<Listing[]>;
  listAllListings(tenantId: string): Promise<Listing[]>;
  queryApprovedOpenListings(tenantId: string, query: ListingDiscoveryQuery): Promise<ListingDiscoveryResult>;
  createListing(tenantId: string, listing: Listing): Promise<Listing>;
  updateListing(tenantId: string, listingId: string, patch: Partial<Listing>): Promise<Listing | null>;

  listFavoriteListingIdsByUser(tenantId: string, userId: string): Promise<string[]>;
  listFavoriteListingsByUser(tenantId: string, userId: string): Promise<Listing[]>;
  isFavorited(tenantId: string, userId: string, listingId: string): Promise<boolean>;
  addFavorite(tenantId: string, fav: StoredFavorite): Promise<void>;
  removeFavorite(tenantId: string, userId: string, listingId: string): Promise<void>;

  findRequestById(tenantId: string, requestId: string): Promise<ListingRequest | null>;
  findActiveRequestForListingByUser(
    tenantId: string,
    listingId: string,
    requesterId: string
  ): Promise<ListingRequest | null>;
  listRequestsByRequester(tenantId: string, requesterId: string): Promise<ListingRequest[]>;
  listRequestsBySeller(tenantId: string, sellerId: string): Promise<ListingRequest[]>;
  listAllRequests(tenantId: string): Promise<ListingRequest[]>;
  createRequest(tenantId: string, request: ListingRequest): Promise<ListingRequest>;
  cancelPendingRequest(
    tenantId: string,
    requestId: string,
    requesterId: string,
    nowIso: string
  ): Promise<ListingRequest | null>;
  rejectPendingRequest(
    tenantId: string,
    requestId: string,
    sellerId: string,
    reason: string,
    nowIso: string
  ): Promise<ListingRequest | null>;
  acceptRequestAtomic(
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
  }>;

  findHandoverById(tenantId: string, handoverId: string): Promise<Handover | null>;
  listHandoversForUser(tenantId: string, userId: string): Promise<Handover[]>;
  listAllHandovers(tenantId: string): Promise<Handover[]>;
  updateHandoverPlan(
    tenantId: string,
    handoverId: string,
    patch: Partial<Handover>
  ): Promise<Handover | null>;
  confirmHandoverAtomic(
    tenantId: string,
    handoverId: string,
    actorId: string,
    nowIso: string
  ): Promise<{
    handover: Handover;
    previousStatus: HandoverStatus;
    newlyConfirmedParty: 'buyer' | 'seller' | null;
    becameCompleted: boolean;
  }>;
  recordHandoverOutcomeAtomic(
    tenantId: string,
    handoverId: string,
    outcome: 'Cancelled' | 'Failed' | 'NoShow',
    reason: string,
    nowIso: string
  ): Promise<{ handover: Handover; previousStatus: HandoverStatus }>;
  adminForceHandoverAtomic(
    tenantId: string,
    handoverId: string,
    action: 'force_complete' | 'reopen_listing',
    reason: string,
    nowIso: string
  ): Promise<{ handover: Handover; previousStatus: HandoverStatus }>;

  findReviewById(tenantId: string, reviewId: string): Promise<Review | null>;
  findReviewByHandoverAndReviewer(
    tenantId: string,
    handoverId: string,
    reviewerId: string
  ): Promise<Review | null>;
  listReviewsForUser(tenantId: string, userId: string): Promise<Review[]>;
  listReviewsByReviewer(tenantId: string, reviewerId: string): Promise<Review[]>;
  listVisibleReviewsForTarget(tenantId: string, targetUserId: string): Promise<Review[]>;
  listAllReviews(tenantId: string): Promise<Review[]>;
  createReview(tenantId: string, review: Review): Promise<Review>;
  updateReview(tenantId: string, reviewId: string, patch: Partial<Review>): Promise<Review | null>;

  findReportById(tenantId: string, reportId: string): Promise<Report | null>;
  listAllReports(tenantId: string): Promise<Report[]>;
  createReport(tenantId: string, report: Report): Promise<Report>;
  resolveReportAndOptionalListing(
    tenantId: string,
    reportId: string,
    status: 'Resolved' | 'Dismissed',
    resolutionNote: string,
    resolvedBy: string,
    removeTargetListing: boolean,
    nowIso: string
  ): Promise<{ report: Report; previousStatus: string } | null>;

  listNotificationsByUser(tenantId: string, userId: string): Promise<NotificationItem[]>;
  countUnreadNotifications(tenantId: string, userId: string): Promise<number>;
  markAllNotificationsRead(tenantId: string, userId: string): Promise<void>;
  markNotificationRead(tenantId: string, userId: string, notificationId: string): Promise<void>;

  enqueueOutboxNotification(tenantId: string, event: OutboxEvent): Promise<void>;
  processOutboxBatch(tenantId?: string): Promise<number>;
  getOutboxCounts(tenantId: string): Promise<{ pending: number; deadLetter: number }>;

  appendAuditLog(tenantId: string, entry: AuditLog): Promise<void>;
  listAuditLogs(tenantId: string, limit: number): Promise<AuditLog[]>;

  appendAnalyticsEvent(tenantId: string, event: AnalyticsEvent): Promise<void>;
}
