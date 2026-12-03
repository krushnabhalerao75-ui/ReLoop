export type AppView =
  | 'browse'
  | 'detail'
  | 'requests'
  | 'post'
  | 'dashboard'
  | 'auth'
  | 'admin';

export type ListingFormat = 'single' | 'bundle';
export type TransactionType = 'Sell' | 'Donate' | 'Exchange';
export type ListingCategory =
  | 'Textbooks & Notes'
  | 'Electronics'
  | 'Hostel & Dorm'
  | 'Study Gear';
export type ListingCondition = 'Like New' | 'Good' | 'Fair';
export type HandoverSpot =
  | 'MET Canteen'
  | 'Library Foyer'
  | 'Hostel Block B'
  | 'Hostel Gate'
  | 'Admin Porch'
  | 'Main Atrium';

export type ModerationStatus = 'Approved' | 'Pending Review' | 'Rejected';
export type VerificationStatus = 'Verified' | 'Pending' | 'Rejected' | 'Unverified';

export interface Listing {
  id: string;
  code: string;
  title: string;
  shortTitle: string;
  format: ListingFormat;
  type: TransactionType;
  category: ListingCategory;
  condition: ListingCondition;
  handoverSpot: HandoverSpot;
  price: number; // 0 for Donate/Exchange
  swapFor?: string;
  bundleItems?: string[];
  description: string;
  imageUrl: string;
  imageAlt: string;
  sellerId: string;
  sellerName: string;
  sellerShortName: string;
  sellerInitials: string;
  sellerBatch: string;
  sellerCompletedHandovers: number;
  sellerRating: number;
  sellerReviewsCount: number;
  isClearance: boolean;
  status: ModerationStatus;
  rejectionReason?: string;
  postedAgo: string;
  createdAt: number;
  availability: 'Open' | 'Reserved' | 'Completed';
}

export interface PurchaseRequest {
  id: string;
  listingId: string;
  listingCode: string;
  listingTitle: string;
  listingType: TransactionType;
  listingPrice: number;
  swapOffer?: string;
  direction: 'sent' | 'received';
  requesterName: string;
  requesterVerified: boolean;
  sellerName: string;
  handoverWindow: string;
  note: string;
  timeAgo: string;
  status: 'Pending' | 'Accepted' | 'Rejected' | 'Cancelled' | 'Closed';
}

export interface Handover {
  id: string;
  code: string;
  listingId: string;
  listingTitle: string;
  listingImage: string;
  sellerName: string;
  sellerShortName: string;
  buyerName: string;
  agreedTerms: string;
  location: string;
  plannedWindow: string;
  sellerConfirmed: boolean;
  sellerConfirmedAt?: string;
  buyerConfirmed: boolean;
  buyerConfirmedAt?: string;
  status: 'Active' | 'Completed' | 'Cancelled';
  cancelReason?: string;
  reviewSubmitted?: {
    rating: number;
    comment: string;
    submittedAt: string;
  };
}

export interface StudentRecord {
  id: string;
  name: string;
  enrolmentNumber: string;
  email: string;
  programBatch: string;
  verificationStatus: VerificationStatus;
  submittedAgo: string;
  idImageUploaded: boolean;
  rejectionReason?: string;
  defaultSpot: HandoverSpot;
}

export interface ModerationReport {
  id: string;
  listingId: string;
  listingTitle: string;
  reporterName: string;
  reason: string;
  details: string;
  reportedAgo: string;
  status: 'Open' | 'Resolved' | 'Dismissed';
}

export interface AppNotification {
  id: string;
  messageHtml: string;
  actor: string;
  summary: string;
  timeAgo: string;
  unread: boolean;
  targetView: AppView;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  operator: string;
  action: string;
  target: string;
  outcome: string;
}
