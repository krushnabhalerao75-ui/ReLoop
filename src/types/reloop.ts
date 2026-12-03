export type UserRole = 'student' | 'admin';

export type VerificationStatus = 'Unsubmitted' | 'Pending' | 'Verified' | 'Rejected';

export type ListingType = 'Sell' | 'Donate' | 'Exchange';

export type ListingFormat = 'single' | 'bundle';

export type ListingCondition = 'Like New' | 'Good' | 'Fair';

export type ModerationStatus = 'Pending' | 'Approved' | 'Rejected' | 'Removed';

export type AvailabilityStatus = 'Open' | 'Committed' | 'Completed' | 'Closed';

export type RequestStatus = 'Pending' | 'Accepted' | 'Rejected' | 'Cancelled' | 'Closed';

export type HandoverStatus =
  | 'Planned'
  | 'AwaitingSeller'
  | 'AwaitingBuyer'
  | 'Completed'
  | 'Cancelled'
  | 'Failed'
  | 'NoShow';

export interface InstituteConfig {
  id: string;
  name: string;
  shortName: string;
  campusZones: string[];
}

export interface PublicUser {
  id: string;
  tenantId: string;
  fullName: string;
  enrolmentNumber: string;
  email: string;
  programBatch: string;
  role: UserRole;
  verificationStatus: VerificationStatus;
  isBlocked: boolean;
  blockReason: string | null;
  preferredSpot: string;
  bio: string;
  completedHandoversCount: number;
  averageRating: number;
  reviewsCount: number;
  isDemo: boolean;
  createdAt: string;
}

export interface VerificationSubmission {
  id: string;
  tenantId: string;
  userId: string;
  studentName: string;
  enrolmentNumber: string;
  programBatch: string;
  email: string;
  status: 'Pending' | 'Verified' | 'Rejected';
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
  hasIdImage: boolean;
  isDemo: boolean;
}

export interface Category {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  isActive: boolean;
  createdAt: string;
}

export interface Listing {
  id: string;
  tenantId: string;
  code: string;
  ownerId: string;
  ownerName: string;
  ownerBatch: string;
  ownerVerified: boolean;
  ownerRating: number;
  ownerCompletedCount: number;
  title: string;
  description: string;
  format: ListingFormat;
  type: ListingType;
  priceInr: number;
  swapFor: string | null;
  category: string;
  condition: ListingCondition;
  handoverSpot: string;
  images: string[];
  bundleItems: string[];
  isClearance: boolean;
  moderationStatus: ModerationStatus;
  moderationReason: string | null;
  moderatedBy: string | null;
  moderatedAt: string | null;
  availability: AvailabilityStatus;
  acceptedRequestId: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
}

export interface ListingRequest {
  id: string;
  tenantId: string;
  listingId: string;
  listingTitle: string;
  listingCode: string;
  listingType: ListingType;
  listingFormat: ListingFormat;
  listingPriceInr: number;
  listingImage: string;
  sellerId: string;
  sellerName: string;
  requesterId: string;
  requesterName: string;
  requesterBatch: string;
  requesterVerified: boolean;
  handoverSlot: string;
  swapOffer: string | null;
  note: string;
  status: RequestStatus;
  decisionReason: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Handover {
  id: string;
  tenantId: string;
  code: string;
  requestId: string;
  listingId: string;
  listingTitle: string;
  listingType: ListingType;
  listingPriceInr: number;
  listingImage: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  campusLocation: string;
  plannedWindow: string;
  notes: string;
  status: HandoverStatus;
  buyerConfirmedAt: string | null;
  sellerConfirmedAt: string | null;
  outcomeReason: string | null;
  adminForceReason: string | null;
  isDemo: boolean;
  createdAt: string;
  completedAt: string | null;
  updatedAt: string;
}

export interface Review {
  id: string;
  tenantId: string;
  handoverId: string;
  listingId: string;
  listingTitle: string;
  reviewerId: string;
  reviewerName: string;
  targetUserId: string;
  targetUserName: string;
  rating: number;
  comment: string;
  isHidden: boolean;
  moderationReason: string | null;
  moderatedBy: string | null;
  isDemo: boolean;
  createdAt: string;
}

export interface Report {
  id: string;
  tenantId: string;
  targetType: 'listing' | 'user' | 'review';
  targetId: string;
  targetLabel: string;
  reporterId: string;
  reporterName: string;
  reasonCategory: string;
  details: string;
  status: 'Open' | 'Resolved' | 'Dismissed';
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  isDemo: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  tenantId: string;
  userId: string;
  eventKey: string;
  type: 'verification' | 'moderation' | 'request' | 'handover' | 'review' | 'system';
  title: string;
  body: string;
  linkTab: string;
  linkId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  tenantId: string;
  requestId?: string | null;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  previousState: string | null;
  newState: string | null;
  reason: string | null;
  timestamp: string;
}

export interface AnalyticsEvent {
  id: string;
  tenantId: string;
  eventName: string;
  userId: string | null;
  properties: Record<string, string | number | boolean | null>;
  isDemo: boolean;
  timestamp: string;
}

export interface OutboxEvent {
  id: string;
  tenantId: string;
  eventType: 'deliver_notification';
  eventKey: string;
  payload: {
    userId: string;
    type: NotificationItem['type'];
    title: string;
    body: string;
    linkTab: string;
    linkId: string | null;
  };
  status: 'Pending' | 'Processed' | 'DeadLetter';
  attempts: number;
  lastError: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface AdminStats {
  tenantId: string;
  includeDemo: boolean;
  pendingVerifications: number;
  oldestVerificationHours: number | null;
  pendingListings: number;
  pendingSingleListings: number;
  pendingBundles: number;
  openReports: number;
  dualConfirmedHandovers: number;
  totalApprovedListings: number;
  totalVerifiedStudents: number;
  totalRequests: number;
  requestAcceptanceRate: number;
  dualConfirmationRate: number;
  clearanceApprovedCount: number;
  outboxPendingCount?: number;
  outboxDeadLetterCount?: number;
}
