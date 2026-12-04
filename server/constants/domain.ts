import type {
  HandoverStatus,
  InstituteConfig,
  ListingCondition,
  ListingFormat,
  ListingType,
  ModerationStatus,
} from '../../src/types/reloop.ts';

export const DEFAULT_PILOT_TENANT_ID = 'met-iom';

export const DEFAULT_INSTITUTE_CONFIG: InstituteConfig = {
  id: DEFAULT_PILOT_TENANT_ID,
  name: 'MET Institute of Management',
  shortName: 'MET IOM',
  campusZones: ['MET Canteen', 'Library Foyer', 'Hostel Block B', 'Main Atrium', 'Admin Porch'],
};

export const LISTING_TYPES: readonly ListingType[] = ['Sell', 'Donate', 'Exchange'];
export const LISTING_FORMATS: readonly ListingFormat[] = ['single', 'bundle'];
export const LISTING_CONDITIONS: readonly ListingCondition[] = ['Like New', 'Good', 'Fair'];
export const MODERATION_DECISIONS: readonly Exclude<ModerationStatus, 'Pending'>[] = [
  'Approved',
  'Rejected',
  'Removed',
];
export const HANDOVER_OUTCOMES: readonly Extract<HandoverStatus, 'Cancelled' | 'Failed' | 'NoShow'>[] = [
  'Cancelled',
  'Failed',
  'NoShow',
];
export const CLOSED_HANDOVER_STATUSES: ReadonlySet<HandoverStatus> = new Set([
  'Completed',
  'Cancelled',
  'Failed',
  'NoShow',
]);

export const BUNDLE_MIN_ITEMS = 2;
export const BUNDLE_MAX_ITEMS = 20;
export const MAX_LISTING_IMAGES = 5;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_SELL_PRICE_INR = 100_000;
export const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
export const EVIDENCE_TTL_MS = 1000 * 120; // 120 seconds
export const IDEMPOTENCY_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
