import type {
  AdminStats,
  AuditLog,
  Category,
  Handover,
  InstituteConfig,
  Listing,
  ListingRequest,
  NotificationItem,
  PublicUser,
  Report,
  Review,
} from '../types/reloop';

// Session Bearer token held strictly in memory (never localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export class ApiError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;
  constructor(message: string, status: number, fieldErrors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      throw new ApiError(`Request failed (${res.status})`, res.status);
    }
    return undefined as T;
  }

  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      (typeof data.error === 'string' && data.error) || `Request failed (${res.status})`,
      res.status,
      data.fieldErrors as Record<string, string> | undefined
    );
  }
  return data as T;
}

export async function fetchAuthorizedBlobUrl(url: string): Promise<string> {
  const headers = new Headers();
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new ApiError('Unable to load protected image.', res.status);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function fileToBase64DataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file.'));
      }
    };
    reader.onerror = () => reject(new Error('File read failed.'));
    reader.readAsDataURL(file);
  });
}

export interface ConfigResponse {
  institute: InstituteConfig;
  categories: Category[];
  adminClaimed: boolean;
  hasEnvAdminPasscode: boolean;
}

export interface AuthMeResponse {
  authenticated: boolean;
  role: 'public' | 'student' | 'admin';
  user: PublicUser | { id: string; fullName: string; role: 'admin' } | null;
  unreadNotifications: number;
}

export interface DemoAccountSummary {
  id: string;
  fullName: string;
  email: string;
  enrolmentNumber: string;
  programBatch: string;
  verificationStatus: string;
  isBlocked: boolean;
}

export interface BrowseResponse {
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

export interface ListingDetailResponse {
  listing: Listing;
  seller: {
    id: string;
    fullName: string;
    programBatch: string;
    verificationStatus: string;
    completedHandoversCount: number;
    averageRating: number;
    reviewsCount: number;
  } | null;
  activeRequest: ListingRequest | null;
  isFavorited: boolean;
}

export interface DashboardResponse {
  user: PublicUser;
  myListings: Listing[];
  favorites: Listing[];
  sentRequests: ListingRequest[];
  receivedRequests: ListingRequest[];
  handovers: Handover[];
  notifications: NotificationItem[];
  reviews: Review[];
  myReviewsGivenIds: string[];
}

export interface AdminOverviewResponse {
  stats: AdminStats;
  verifications: Array<{
    id: string;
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
  }>;
  listings: Listing[];
  students: PublicUser[];
  reports: Report[];
  handovers: Handover[];
  reviews: Review[];
  categories: Category[];
  auditLogs: AuditLog[];
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  const mins = Math.max(0, Math.floor(diffMs / 60_000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatCampusTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
