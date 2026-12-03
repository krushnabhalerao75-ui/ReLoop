import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AnalyticsEvent,
  AuditLog,
  Category,
  Handover,
  InstituteConfig,
  Listing,
  ListingRequest,
  NotificationItem,
  OutboxEvent,
  PublicUser,
  Report,
  Review,
  UserRole,
  VerificationStatus,
  VerificationSubmission,
} from '../src/types/reloop.ts';
import { DEFAULT_PILOT_TENANT_ID, ensureDirExists, hashPassword } from './security.ts';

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
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_PATH = path.resolve(DATA_DIR, 'reloop-db.json');
export const PRIVATE_IDS_DIR = path.resolve(DATA_DIR, 'private-ids');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

// Hotlinked high-resolution photography from the approved design screens
const IMG_TEXTBOOK_BUNDLE =
  'https://lh3.googleusercontent.com/aida/ALJJyrDWj5KYFAdyHoDaens8HARUBVBHHae_FS0TyjI6M4qKGk--NIvL3ngm_NOfBOJCt8Td8w_UNCZ_ZiKtW1juXLn8x4ygSlAa_hd05no67-Cafd-hZuU5q1wyMD7sUchtw3DQ6v3t5ZI5Tv6WY4299JiJRNs_c0RloN1ZcUuSercEM-eGFNBN6w91D3PRj4RABYvr_47G63cNb8FrvGizJ-cFGv9xdwrM1qAl2uhlVVjjaI4MTLEtFVIAxfi5j1n4Zw';
const IMG_DESK_LAMP =
  'https://lh3.googleusercontent.com/aida/ALJJyrAbqoqE5QjhOnJ9qlEj1n_YnjCKQD8yzCVz3-74QjMCc13aPb1pPelf3WVU4eyXssj1VY_ikIMY1YBnkCct_rFA4qeeojY0jgewsHEtmwudgoEfPbDw3KgRvdg7Pe-hndBb2-N3VSVtOnec7Hjp2PJJEgX4tOcXDITpBUyY34YZOQmQz62-dp2w5q7RQmZgOThX6N_PnLMsQheKARLztT9_ikLBUNUOrbxfnXTP9poaurUIFMVd-42AuQ';
const IMG_LAPTOP_STAND =
  'https://lh3.googleusercontent.com/aida/ALJJyrBoDw4oA_9hXoIj_xZCkE7yOJ8UtTHphASgR6kfpO1dQon59I2DhV-BBLJRgHkJSA4xsnGnujqrLweoeIkBhCEMmE2HGM8XWTD8GXlIvxECTmopQltMLy7u5D5ZPKeMpf4QioZnKem0QeQe_cYNOu1BCfDHWkrft0WEiLsxm0k4sCfRjAUIOrwHPNhsetGICRYK2G4tN7mqIh8i1tbank1nHJyGMAzYaXPccouGBDHMN1Xl6pUMcmsLDYGTjg';
const IMG_CALCULATOR =
  'https://lh3.googleusercontent.com/aida/ALJJyrBXW43YZOTPABvZNKPivAzBjGZuRZBDTAJj1ZvjWuu11X4CQn147Ru_6vM9np1UI3FzQEKRoLSgE9A95Nxk8Jk327vG51kibYKm-VyzdEBqqRCVOXhj_9195yy17_NNtqQGJtGOsmEB3RGv6DSgfLgmKKPFYil4sTCMDRdrKfBavuz6wwRS5jl8lKsVPEZM8MuuLkpAIRM3SxcATM7ZX1DX_4wNuKTRNL7vkzoQLY3PbjBD-EhvU64Etf4';
const IMG_KETTLE =
  'https://lh3.googleusercontent.com/aida/ALJJyrAT59pt2_PueTNFNj3todZ8e5Aw0JX00lsVCljLvUWgUKxqmpbUXdQ6s1Ek0kQoR-KgUNPEvu3dakEgVkx6z2onSdvhIcrYaul-_zz3UNfyu-O36CS20D1KLIrJzWYNlvbLtKUg5iFI2uq_tdzfVf11ugj1pkqjR5XEFksjYjM7qGG9Npnr7qOXLXsf2E7giXxJwN8DlTB7S-hW0Gmu9rH6rokfwKZUhKaoXV3kvE-bzoivs6g';
const IMG_WHITEBOARD =
  'https://lh3.googleusercontent.com/aida/ALJJyrAoAuII1EHo-M_tITkCdKA2IKjfvdT2AEvzGdgSVl7M4zHnnW82HkJi2k-cOPa74LIfpUSlSC2qpeQOeWjInP_Kw4kKDreDkaZOskZgavU7EjzNkK4x1rkd4_416X9aRM8cF9Sw2VWkc4Qs5Ru5vAHQcegNkHKW6OK4KssKOjLqOdlwhuD5z2fb74IHnJBuRrFmAufXy7AKiD7hjje3PjljWK7yNEa2uzNK8ROlyhab_F69LvXKXvx_H2A';
const IMG_BACKPACK =
  'https://lh3.googleusercontent.com/aida/ALJJyrAx49Q87dXZC5xZvIisqnJD1CdDh81ZJpA-wPk-IPybAdO4pNnxAtJQfr_ClhYPH51v04MWAGu9-efF8ez2oh0xEs5KQFDTjoeB74IbdxQ0o8yVTHb4NJovtqyt_7P7i9AjZXSAvProZxhkPsvCWD0VVkrq3dNoZ_j-cqBTkz0SPdjcbgZVfDd51BaPEHkymwbjvz1n790CMLKdYmIbj2l74vwFF-hkL7b1iq4mfv_Gd-K5ZVTToyYr';
const IMG_HEADPHONES =
  'https://lh3.googleusercontent.com/aida/ALJJyrD5xWxBjp0xmnBKr03tBqEYB1ZwYf3TbkgkB19zUPtUgJ2JmG7iCketoyKPWB7lanQWDXWFktswY-yChSCss6tUEsZJNPJDYKJrhaCfzpDNEH5XYHRz2vRkGZqEFrs4YPNvMp_hcoAPqFR8-Buj0iUfmVygJXvZzBHyJ6Iknx3FV_zLGsVCa_UNCZR17pbwb5ZI4ISmaEOxft0y5zlRaCVE525n6qIuZ-JeetYNyvJVz3sWpe3BN4UnT94';

// Create a minimal valid 1x1 teal-tinted PNG for demo private ID placeholders if needed,
// or a clean 320x180 uncompressed PNG generated purely in Node bytes
function createDemoIdCardPng(labelSeed: number): Buffer {
  // Minimal valid 2x2 PNG with CRC32 so magic-byte & image display checks pass cleanly
  // Actually let's build a real 240x140 RGB PNG using zlib.deflateSync!
  // Keeping it self-contained in Node built-ins (no external image libs needed).
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAMgAAABwCAIAAADj93nZAAAACXBIWXMAAAsTAAALEwEAmpwYAAAA' +
      'QElEQVR4nO3BMQEAAADCoPVPbQ0PoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
      'AAAA4GkGKgABfL8z9AAAAABJRU5ErkJggg==',
    'base64'
  );
}

function seedInitialDatabase(): ReloopDatabase {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();
  const daysAgo = (d: number) => new Date(now - d * 86400_000).toISOString();

  ensureDirExists(PRIVATE_IDS_DIR);
  ensureDirExists(UPLOADS_DIR);

  const demoIdFile1 = 'demo_id_tanvi.png';
  const demoIdFile2 = 'demo_id_omkar.png';
  const demoIdFile3 = 'demo_id_riya.png';
  const demoPng = createDemoIdCardPng(1);
  fs.writeFileSync(path.join(PRIVATE_IDS_DIR, demoIdFile1), demoPng);
  fs.writeFileSync(path.join(PRIVATE_IDS_DIR, demoIdFile2), demoPng);
  fs.writeFileSync(path.join(PRIVATE_IDS_DIR, demoIdFile3), demoPng);

  // Demo accounts use a non-login placeholder hash and are authenticated strictly via /api/auth/demo-login
  // when isDemo === true (never used for real user or admin accounts).
  const demoLockedHash = hashPassword(crypto.randomBytes(24).toString('hex'));

  const t = DEFAULT_PILOT_TENANT_ID;
  const users = ([
    {
      id: 'usr-priya',
      tenantId: t,
      fullName: 'Priya Deshmukh',
      enrolmentNumber: 'MET-2025-MBA-0104',
      email: 'priya.deshmukh@met.edu',
      programBatch: 'MBA Batch 2025–2027',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Verified',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'MET Canteen',
      bio: 'Second-year MBA Finance student passing on calculators and core textbooks.',
      isDemo: true,
      createdAt: daysAgo(40),
    },
    {
      id: 'usr-aarav',
      fullName: 'Aarav Kulkarni',
      enrolmentNumber: 'MET-2024-MBA-0088',
      email: 'aarav.kulkarni@met.edu',
      programBatch: 'MBA Batch 2024–2026',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Verified',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'Library Foyer',
      bio: 'Graduating MBA Marketing student clearing semester bundles and dorm gear.',
      isDemo: true,
      createdAt: daysAgo(55),
    },
    {
      id: 'usr-karan',
      fullName: 'Karan Verma',
      enrolmentNumber: 'MET-2025-MMS-0412',
      email: 'karan.verma@met.edu',
      programBatch: 'MMS Batch 2025–2027',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Verified',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'Hostel Block B',
      bio: 'Hostel resident sharing appliances and study accessories.',
      isDemo: true,
      createdAt: daysAgo(30),
    },
    {
      id: 'usr-sneha',
      fullName: 'Sneha Patil',
      enrolmentNumber: 'MET-2024-MMS-0032',
      email: 'sneha.patil@met.edu',
      programBatch: 'MMS Batch 2024–2026',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Verified',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'Hostel Block B',
      bio: 'Passing-out student donating clean desk essentials to incoming juniors.',
      isDemo: true,
      createdAt: daysAgo(45),
    },
    {
      id: 'usr-rohan',
      fullName: 'Rohan Deshpande',
      enrolmentNumber: 'MET-2025-MBA-0219',
      email: 'rohan.d@met.edu',
      programBatch: 'MBA Batch 2025–2027',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Verified',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'MET Canteen',
      bio: 'Looking to swap ergonomics gear and quantitative study guides.',
      isDemo: true,
      createdAt: daysAgo(25),
    },
    {
      id: 'usr-neha',
      fullName: 'Neha Joshi',
      enrolmentNumber: 'MET-2026-MBA-0301',
      email: 'neha.joshi@met.edu',
      programBatch: 'MBA Batch 2026–2028',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Verified',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'Main Atrium',
      bio: 'Incoming first-year MBA student setting up hostel and exam essentials.',
      isDemo: true,
      createdAt: daysAgo(15),
    },
    {
      id: 'usr-siddharth',
      fullName: 'Siddharth Rao',
      enrolmentNumber: 'MET-2026-MMS-0145',
      email: 'siddharth.rao@met.edu',
      programBatch: 'MMS Batch 2026–2028',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Verified',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'MET Canteen',
      bio: 'First-year MMS student.',
      isDemo: true,
      createdAt: daysAgo(12),
    },
    {
      id: 'usr-meera',
      fullName: 'Meera Sawant',
      enrolmentNumber: 'MET-2025-MBA-0177',
      email: 'meera.sawant@met.edu',
      programBatch: 'MBA Batch 2025–2027',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Verified',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'Main Atrium',
      bio: 'Design & operations fellow.',
      isDemo: true,
      createdAt: daysAgo(18),
    },
    {
      id: 'usr-vikram',
      fullName: 'Vikram Nair',
      enrolmentNumber: 'MET-2024-MBA-0091',
      email: 'vikram.nair@met.edu',
      programBatch: 'MBA Batch 2024–2026',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Verified',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'Main Atrium',
      bio: 'Graduating student.',
      isDemo: true,
      createdAt: daysAgo(35),
    },
    {
      id: 'usr-ananya',
      fullName: 'Ananya Roy',
      enrolmentNumber: 'MET-2025-MMS-0205',
      email: 'ananya.roy@met.edu',
      programBatch: 'MMS Batch 2025–2027',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Verified',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'Library Foyer',
      bio: 'Audio & study equipment.',
      isDemo: true,
      createdAt: daysAgo(20),
    },
    {
      id: 'usr-tanvi',
      fullName: 'Tanvi Deshpande',
      enrolmentNumber: 'MET-2026-MMS-0118',
      email: 'tanvi.deshpande@met.edu',
      programBatch: 'MMS Batch 2026–2028',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Pending',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'MET Canteen',
      bio: 'Awaiting admin ID card approval.',
      isDemo: true,
      createdAt: hoursAgo(3),
    },
    {
      id: 'usr-omkar',
      fullName: 'Omkar Sawant',
      enrolmentNumber: 'MET-2026-MBA-0412',
      email: 'omkar.sawant@met.edu',
      programBatch: 'MBA Batch 2026–2028',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Pending',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'Library Foyer',
      bio: 'Submitted ID evidence for review.',
      isDemo: true,
      createdAt: hoursAgo(6),
    },
    {
      id: 'usr-riya',
      fullName: 'Riya Sharma',
      enrolmentNumber: 'MET-2026-MBA-0214',
      email: 'riya.sharma@met.edu',
      programBatch: 'MBA Batch 2026–2028',
      role: 'student',
      passwordHash: demoLockedHash,
      verificationStatus: 'Rejected',
      isBlocked: false,
      blockReason: null,
      preferredSpot: 'MET Canteen',
      bio: 'Resubmitting clearer MET IOM ID card photo.',
      isDemo: true,
      createdAt: daysAgo(1),
    },
  ] as Omit<StoredUser, 'tenantId'>[]).map((u) => ({ ...u, tenantId: t }));

  const verifications = ([
    {
      id: 'ver-1',
      tenantId: t,
      userId: 'usr-tanvi',
      studentName: 'Tanvi Deshpande',
      enrolmentNumber: 'MET-2026-MMS-0118',
      programBatch: 'MMS Batch 2026–2028',
      email: 'tanvi.deshpande@met.edu',
      status: 'Pending',
      submittedAt: hoursAgo(3),
      reviewedAt: null,
      reviewedBy: null,
      rejectionReason: null,
      hasIdImage: true,
      idImageFilename: demoIdFile1,
      isDemo: true,
    },
    {
      id: 'ver-2',
      userId: 'usr-omkar',
      studentName: 'Omkar Sawant',
      enrolmentNumber: 'MET-2026-MBA-0412',
      programBatch: 'MBA Batch 2026–2028',
      email: 'omkar.sawant@met.edu',
      status: 'Pending',
      submittedAt: hoursAgo(6),
      reviewedAt: null,
      reviewedBy: null,
      rejectionReason: null,
      hasIdImage: true,
      idImageFilename: demoIdFile2,
      isDemo: true,
    },
    {
      id: 'ver-3',
      userId: 'usr-riya',
      studentName: 'Riya Sharma',
      enrolmentNumber: 'MET-2026-MBA-0214',
      programBatch: 'MBA Batch 2026–2028',
      email: 'riya.sharma@met.edu',
      status: 'Rejected',
      submittedAt: daysAgo(1),
      reviewedAt: hoursAgo(12),
      reviewedBy: 'Admin Operator',
      rejectionReason:
        'ID card photo is cropped at the bottom; enrolment number MET-2026-MBA-0214 is not legible.',
      hasIdImage: true,
      idImageFilename: demoIdFile3,
      isDemo: true,
    },
  ] as Omit<StoredVerification, 'tenantId'>[]).map((v) => ({ ...v, tenantId: t }));

  const categories = ([
    { id: 'cat-1', name: 'Textbooks & Notes', slug: 'textbooks-notes', isActive: true, createdAt: daysAgo(60) },
    { id: 'cat-2', name: 'Electronics', slug: 'electronics', isActive: true, createdAt: daysAgo(60) },
    { id: 'cat-3', name: 'Hostel & Dorm', slug: 'hostel-dorm', isActive: true, createdAt: daysAgo(60) },
    { id: 'cat-4', name: 'Study Gear', slug: 'study-gear', isActive: true, createdAt: daysAgo(60) },
  ] as Omit<Category, 'tenantId'>[]).map((c) => ({ ...c, tenantId: t }));

  const listings = ([
    {
      id: 'lst-1',
      tenantId: t,
      code: 'RL-2026-0148',
      ownerId: 'usr-priya',
      ownerName: 'Priya Deshmukh',
      ownerBatch: 'MBA Batch 2025–2027',
      ownerVerified: true,
      ownerRating: 4.9,
      ownerCompletedCount: 4,
      title: 'Casio fx-991EX ClassWiz Calculator',
      description:
        'Used for two semesters of Financial Management and Quantitative Techniques. Includes original slide-on protective case, crisp solar + battery display, and zero scratches on keys. Available for weekday handover between 1:00 PM and 5:00 PM near the MET Canteen.',
      format: 'single',
      type: 'Sell',
      priceInr: 650,
      swapFor: null,
      category: 'Electronics',
      condition: 'Like New',
      handoverSpot: 'MET Canteen',
      images: [IMG_CALCULATOR],
      bundleItems: [],
      isClearance: false,
      moderationStatus: 'Approved',
      moderationReason: 'Clear item photos and accurate campus handover details.',
      moderatedBy: 'Admin Operator',
      moderatedAt: daysAgo(2),
      availability: 'Open',
      acceptedRequestId: null,
      isDemo: true,
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
      approvedAt: daysAgo(2),
    },
    {
      id: 'lst-2',
      code: 'RL-2026-0149',
      ownerId: 'usr-aarav',
      ownerName: 'Aarav Kulkarni',
      ownerBatch: 'MBA Batch 2024–2026',
      ownerVerified: true,
      ownerRating: 5.0,
      ownerCompletedCount: 6,
      title: 'MBA Sem 1 Bundle',
      description:
        'Complete set of 4 core Semester 1 MBA reference textbooks with clean highlighted margins and solved case handouts. Ideal for incoming 2026 batch.',
      format: 'bundle',
      type: 'Sell',
      priceInr: 1200,
      swapFor: null,
      category: 'Textbooks & Notes',
      condition: 'Good',
      handoverSpot: 'Library Foyer',
      images: [IMG_TEXTBOOK_BUNDLE],
      bundleItems: [
        'Kotler & Keller — Marketing Management (16th Ed.)',
        'Financial Accounting Vol. 1 — Narayanaswamy',
        'Organizational Behavior — Robbins & Judge',
        'Quantitative Methods & Business Statistics Workbook',
      ],
      isClearance: true,
      moderationStatus: 'Approved',
      moderationReason: 'Bundle count (4 items) verified and approved.',
      moderatedBy: 'Admin Operator',
      moderatedAt: daysAgo(3),
      availability: 'Committed',
      acceptedRequestId: 'req-accepted-1',
      isDemo: true,
      createdAt: daysAgo(3),
      updatedAt: hoursAgo(2),
      approvedAt: daysAgo(3),
    },
    {
      id: 'lst-3',
      code: 'RL-2026-0150',
      ownerId: 'usr-sneha',
      ownerName: 'Sneha Patil',
      ownerBatch: 'MMS Batch 2024–2026',
      ownerVerified: true,
      ownerRating: 4.8,
      ownerCompletedCount: 5,
      title: 'LED Desk Lamp',
      description:
        'Matte white adjustable USB/AC LED study lamp with 3 brightness levels. Works cleanly with zero flicker. Passing on as part of Graduation Clearance.',
      format: 'single',
      type: 'Donate',
      priceInr: 0,
      swapFor: null,
      category: 'Hostel & Dorm',
      condition: 'Like New',
      handoverSpot: 'Hostel Block B',
      images: [IMG_DESK_LAMP],
      bundleItems: [],
      isClearance: true,
      moderationStatus: 'Approved',
      moderationReason: 'Approved donation listing.',
      moderatedBy: 'Admin Operator',
      moderatedAt: daysAgo(1),
      availability: 'Open',
      acceptedRequestId: null,
      isDemo: true,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
      approvedAt: daysAgo(1),
    },
    {
      id: 'lst-4',
      code: 'RL-2026-0151',
      ownerId: 'usr-karan',
      ownerName: 'Karan Verma',
      ownerBatch: 'MMS Batch 2025–2027',
      ownerVerified: true,
      ownerRating: 4.7,
      ownerCompletedCount: 4,
      title: '1.5L Electric Kettle',
      description:
        'Stainless steel 1.5L electric kettle with auto shut-off and clean heating plate. Used lightly in Hostel Block B for one semester.',
      format: 'single',
      type: 'Sell',
      priceInr: 450,
      swapFor: null,
      category: 'Hostel & Dorm',
      condition: 'Good',
      handoverSpot: 'Hostel Block B',
      images: [IMG_KETTLE],
      bundleItems: [],
      isClearance: false,
      moderationStatus: 'Approved',
      moderationReason: 'Approved.',
      moderatedBy: 'Admin Operator',
      moderatedAt: daysAgo(1),
      availability: 'Open',
      acceptedRequestId: null,
      isDemo: true,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
      approvedAt: daysAgo(1),
    },
    {
      id: 'lst-5',
      code: 'RL-2026-0152',
      ownerId: 'usr-rohan',
      ownerName: 'Rohan Deshpande',
      ownerBatch: 'MBA Batch 2025–2027',
      ownerVerified: true,
      ownerRating: 4.9,
      ownerCompletedCount: 3,
      title: 'Foldable Aluminum Laptop Stand',
      description:
        '6-angle ergonomic aluminum laptop riser with anti-slip silicone pads and carry pouch. Looking to exchange for a desk lamp or quantitative finance textbook.',
      format: 'single',
      type: 'Exchange',
      priceInr: 0,
      swapFor: 'LED Study Lamp or Quantitative Finance Book',
      category: 'Study Gear',
      condition: 'Like New',
      handoverSpot: 'MET Canteen',
      images: [IMG_LAPTOP_STAND],
      bundleItems: [],
      isClearance: true,
      moderationStatus: 'Approved',
      moderationReason: 'Approved exchange offer.',
      moderatedBy: 'Admin Operator',
      moderatedAt: daysAgo(2),
      availability: 'Open',
      acceptedRequestId: null,
      isDemo: true,
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
      approvedAt: daysAgo(2),
    },
    {
      id: 'lst-6',
      code: 'RL-2026-0153',
      ownerId: 'usr-meera',
      ownerName: 'Meera Sawant',
      ownerBatch: 'MBA Batch 2025–2027',
      ownerVerified: true,
      ownerRating: 4.8,
      ownerCompletedCount: 2,
      title: 'Dry-Erase Study Board',
      description:
        'Magnetic 2x1.5 ft aluminum-frame whiteboard for dorm desk planning. Includes two dry-erase markers and magnetic duster.',
      format: 'single',
      type: 'Sell',
      priceInr: 320,
      swapFor: null,
      category: 'Study Gear',
      condition: 'Good',
      handoverSpot: 'Main Atrium',
      images: [IMG_WHITEBOARD],
      bundleItems: [],
      isClearance: false,
      moderationStatus: 'Pending',
      moderationReason: null,
      moderatedBy: null,
      moderatedAt: null,
      availability: 'Open',
      acceptedRequestId: null,
      isDemo: true,
      createdAt: hoursAgo(4),
      updatedAt: hoursAgo(4),
      approvedAt: null,
    },
    {
      id: 'lst-7',
      code: 'RL-2026-0154',
      ownerId: 'usr-vikram',
      ownerName: 'Vikram Nair',
      ownerBatch: 'MBA Batch 2024–2026',
      ownerVerified: true,
      ownerRating: 5.0,
      ownerCompletedCount: 5,
      title: '15.6-inch Laptop Backpack',
      description:
        'Minimalist water-resistant padded backpack with dedicated 15.6-inch laptop sleeve and folder compartment. Clean zippers and stitching.',
      format: 'single',
      type: 'Sell',
      priceInr: 850,
      swapFor: null,
      category: 'Study Gear',
      condition: 'Like New',
      handoverSpot: 'Main Atrium',
      images: [IMG_BACKPACK],
      bundleItems: [],
      isClearance: true,
      moderationStatus: 'Pending',
      moderationReason: null,
      moderatedBy: null,
      moderatedAt: null,
      availability: 'Open',
      acceptedRequestId: null,
      isDemo: true,
      createdAt: hoursAgo(5),
      updatedAt: hoursAgo(5),
      approvedAt: null,
    },
    {
      id: 'lst-8',
      code: 'RL-2026-0155',
      ownerId: 'usr-ananya',
      ownerName: 'Ananya Roy',
      ownerBatch: 'MMS Batch 2025–2027',
      ownerVerified: true,
      ownerRating: 4.6,
      ownerCompletedCount: 3,
      title: 'Wireless Study Headphones',
      description:
        'Over-ear Bluetooth headphones with 25-hour battery life and AUX cable included. Minor cosmetic wear on ear cushions, crisp sound for library study.',
      format: 'single',
      type: 'Sell',
      priceInr: 950,
      swapFor: null,
      category: 'Electronics',
      condition: 'Fair',
      handoverSpot: 'Library Foyer',
      images: [IMG_HEADPHONES],
      bundleItems: [],
      isClearance: false,
      moderationStatus: 'Approved',
      moderationReason: 'Approved.',
      moderatedBy: 'Admin Operator',
      moderatedAt: daysAgo(4),
      availability: 'Open',
      acceptedRequestId: null,
      isDemo: true,
      createdAt: daysAgo(4),
      updatedAt: daysAgo(4),
      approvedAt: daysAgo(4),
    },
    {
      id: 'lst-9',
      code: 'RL-2026-0156',
      ownerId: 'usr-vikram',
      ownerName: 'Vikram Nair',
      ownerBatch: 'MBA Batch 2024–2026',
      ownerVerified: true,
      ownerRating: 5.0,
      ownerCompletedCount: 5,
      title: 'Graduation Desk Starter Bundle',
      description:
        'All-in-one passing-out bundle combining my padded backpack, whiteboard, and two quantitative reference guides for an incoming junior.',
      format: 'bundle',
      type: 'Sell',
      priceInr: 1100,
      swapFor: null,
      category: 'Study Gear',
      condition: 'Like New',
      handoverSpot: 'Main Atrium',
      images: [IMG_BACKPACK, IMG_WHITEBOARD],
      bundleItems: [
        '15.6-inch Water-Resistant Laptop Backpack',
        'Magnetic Dry-Erase Study Board + 2 Markers',
        'Business Research Methods Pocket Guide',
      ],
      isClearance: true,
      moderationStatus: 'Approved',
      moderationReason: 'Bundle (3 items) verified.',
      moderatedBy: 'Admin Operator',
      moderatedAt: daysAgo(1),
      availability: 'Open',
      acceptedRequestId: null,
      isDemo: true,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
      approvedAt: daysAgo(1),
    },
    {
      id: 'lst-10',
      code: 'RL-2026-0157',
      ownerId: 'usr-karan',
      ownerName: 'Karan Verma',
      ownerBatch: 'MMS Batch 2025–2027',
      ownerVerified: true,
      ownerRating: 4.7,
      ownerCompletedCount: 4,
      title: 'Wireless Study Headphones (Spare)',
      description:
        'Extra pair of over-ear Bluetooth study headphones from hostel desk clean-up. Includes USB-C charging cable.',
      format: 'single',
      type: 'Sell',
      priceInr: 900,
      swapFor: null,
      category: 'Electronics',
      condition: 'Good',
      handoverSpot: 'Library Foyer',
      images: [IMG_HEADPHONES],
      bundleItems: [],
      isClearance: false,
      moderationStatus: 'Pending',
      moderationReason: null,
      moderatedBy: null,
      moderatedAt: null,
      availability: 'Open',
      acceptedRequestId: null,
      isDemo: true,
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2),
      approvedAt: null,
    },
  ] as Omit<Listing, 'tenantId'>[]).map((l) => ({ ...l, tenantId: t }));

  const requests = ([
    {
      id: 'req-accepted-1',
      tenantId: t,
      listingId: 'lst-2',
      listingTitle: 'MBA Sem 1 Bundle',
      listingCode: 'RL-2026-0149',
      listingType: 'Sell',
      listingFormat: 'bundle',
      listingPriceInr: 1200,
      listingImage: IMG_TEXTBOOK_BUNDLE,
      sellerId: 'usr-aarav',
      sellerName: 'Aarav Kulkarni',
      requesterId: 'usr-karan',
      requesterName: 'Karan Verma',
      requesterBatch: 'MMS Batch 2025–2027',
      requesterVerified: true,
      handoverSlot: 'Today · 4:30 PM (Library Foyer)',
      swapOffer: null,
      note: 'Picking up for my incoming junior cousin at MET IOM.',
      status: 'Accepted',
      decisionReason: 'Earliest pickup slot at Library Foyer.',
      isDemo: true,
      createdAt: hoursAgo(8),
      updatedAt: hoursAgo(2),
    },
    {
      id: 'req-2',
      listingId: 'lst-4',
      listingTitle: '1.5L Electric Kettle',
      listingCode: 'RL-2026-0151',
      listingType: 'Sell',
      listingFormat: 'single',
      listingPriceInr: 450,
      listingImage: IMG_KETTLE,
      sellerId: 'usr-karan',
      sellerName: 'Karan Verma',
      requesterId: 'usr-neha',
      requesterName: 'Neha Joshi',
      requesterBatch: 'MBA Batch 2026–2028',
      requesterVerified: true,
      handoverSlot: 'Today · 5:30 PM (Hostel Block B)',
      swapOffer: null,
      note: 'Can pick up near Hostel Gate today at 5:30 PM.',
      status: 'Pending',
      decisionReason: null,
      isDemo: true,
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2),
    },
    {
      id: 'req-3',
      listingId: 'lst-4',
      listingTitle: '1.5L Electric Kettle',
      listingCode: 'RL-2026-0151',
      listingType: 'Sell',
      listingFormat: 'single',
      listingPriceInr: 450,
      listingImage: IMG_KETTLE,
      sellerId: 'usr-karan',
      sellerName: 'Karan Verma',
      requesterId: 'usr-siddharth',
      requesterName: 'Siddharth Rao',
      requesterBatch: 'MMS Batch 2026–2028',
      requesterVerified: true,
      handoverSlot: 'Tomorrow · 1:15 PM (MET Canteen)',
      swapOffer: null,
      note: 'Available tomorrow afternoon at MET Canteen.',
      status: 'Pending',
      decisionReason: null,
      isDemo: true,
      createdAt: hoursAgo(5),
      updatedAt: hoursAgo(5),
    },
    {
      id: 'req-4',
      listingId: 'lst-1',
      listingTitle: 'Casio fx-991EX ClassWiz Calculator',
      listingCode: 'RL-2026-0148',
      listingType: 'Sell',
      listingFormat: 'single',
      listingPriceInr: 650,
      listingImage: IMG_CALCULATOR,
      sellerId: 'usr-priya',
      sellerName: 'Priya Deshmukh',
      requesterId: 'usr-karan',
      requesterName: 'Karan Verma',
      requesterBatch: 'MMS Batch 2025–2027',
      requesterVerified: true,
      handoverSlot: 'Tomorrow · 4:30 PM (MET Canteen)',
      swapOffer: null,
      note: 'Need for Financial Modeling elective next week.',
      status: 'Pending',
      decisionReason: null,
      isDemo: true,
      createdAt: hoursAgo(3),
      updatedAt: hoursAgo(3),
    },
    {
      id: 'req-5',
      listingId: 'lst-3',
      listingTitle: 'LED Desk Lamp',
      listingCode: 'RL-2026-0150',
      listingType: 'Donate',
      listingFormat: 'single',
      listingPriceInr: 0,
      listingImage: IMG_DESK_LAMP,
      sellerId: 'usr-sneha',
      sellerName: 'Sneha Patil',
      requesterId: 'usr-karan',
      requesterName: 'Karan Verma',
      requesterBatch: 'MMS Batch 2025–2027',
      requesterVerified: true,
      handoverSlot: 'Friday · 11:00 AM (Hostel Block B)',
      swapOffer: null,
      note: 'Would be super helpful for late-night case prep in Block B.',
      status: 'Pending',
      decisionReason: null,
      isDemo: true,
      createdAt: hoursAgo(4),
      updatedAt: hoursAgo(4),
    },
  ] as Omit<ListingRequest, 'tenantId'>[]).map((r) => ({ ...r, tenantId: t }));

  const handovers = ([
    {
      id: 'ho-1',
      tenantId: t,
      code: 'HO-2026-089',
      requestId: 'req-accepted-1',
      listingId: 'lst-2',
      listingTitle: 'MBA Sem 1 Bundle',
      listingType: 'Sell',
      listingPriceInr: 1200,
      listingImage: IMG_TEXTBOOK_BUNDLE,
      buyerId: 'usr-karan',
      buyerName: 'Karan Verma',
      sellerId: 'usr-aarav',
      sellerName: 'Aarav Kulkarni',
      campusLocation: 'Library Foyer',
      plannedWindow: 'Today, 4:30 PM',
      notes: 'Meet near the main circulation desk at MET Library Foyer.',
      status: 'AwaitingBuyer',
      buyerConfirmedAt: null,
      sellerConfirmedAt: hoursAgo(0.2),
      outcomeReason: null,
      adminForceReason: null,
      isDemo: true,
      createdAt: hoursAgo(2),
      completedAt: null,
      updatedAt: hoursAgo(0.2),
    },
    {
      id: 'ho-past-1',
      code: 'HO-2026-074',
      requestId: 'req-past-1',
      listingId: 'lst-1',
      listingTitle: 'Quantitative Methods Workbook',
      listingType: 'Sell',
      listingPriceInr: 250,
      listingImage: IMG_TEXTBOOK_BUNDLE,
      buyerId: 'usr-neha',
      buyerName: 'Neha Joshi',
      sellerId: 'usr-priya',
      sellerName: 'Priya Deshmukh',
      campusLocation: 'MET Canteen',
      plannedWindow: 'Last Week, 2:00 PM',
      notes: 'Clean handover at Canteen table 4.',
      status: 'Completed',
      buyerConfirmedAt: daysAgo(5),
      sellerConfirmedAt: daysAgo(5),
      outcomeReason: null,
      adminForceReason: null,
      isDemo: true,
      createdAt: daysAgo(6),
      completedAt: daysAgo(5),
      updatedAt: daysAgo(5),
    },
  ] as Omit<Handover, 'tenantId'>[]).map((h) => ({ ...h, tenantId: t }));

  const reviews = ([
    {
      id: 'rev-1',
      handoverId: 'ho-past-1',
      listingId: 'lst-1',
      listingTitle: 'Quantitative Methods Workbook',
      reviewerId: 'usr-neha',
      reviewerName: 'Neha Joshi',
      targetUserId: 'usr-priya',
      targetUserName: 'Priya Deshmukh',
      rating: 5,
      comment: 'Priya brought the workbook right on time at MET Canteen. Condition was spotless.',
      isHidden: false,
      moderationReason: null,
      moderatedBy: null,
      isDemo: true,
      createdAt: daysAgo(5),
    },
  ] as Omit<Review, 'tenantId'>[]).map((r) => ({ ...r, tenantId: t }));

  const reports = ([
    {
      id: 'rep-1',
      targetType: 'listing',
      targetId: 'lst-8',
      targetLabel: 'Wireless Study Headphones (RL-2026-0155)',
      reporterId: 'usr-siddharth',
      reporterName: 'Siddharth Rao',
      reasonCategory: 'Condition Clarification',
      details: 'Please verify whether the Bluetooth battery holds charge for at least 3 hours.',
      status: 'Open',
      resolutionNote: null,
      resolvedBy: null,
      resolvedAt: null,
      isDemo: true,
      createdAt: hoursAgo(7),
    },
  ] as Omit<Report, 'tenantId'>[]).map((r) => ({ ...r, tenantId: t }));

  const notifications = ([
    {
      id: 'not-1',
      userId: 'usr-karan',
      eventKey: 'ho-seller-confirm:ho-1',
      type: 'handover',
      title: 'Seller confirmed handover',
      body: 'Aarav Kulkarni confirmed handover for MBA Sem 1 Bundle. Your confirmation is required to complete.',
      linkTab: 'my-requests',
      linkId: 'ho-1',
      isRead: false,
      createdAt: hoursAgo(0.2),
    },
    {
      id: 'not-2',
      userId: 'usr-karan',
      eventKey: 'req-created:req-2',
      type: 'request',
      title: 'New buyer request received',
      body: 'Neha Joshi requested your 1.5L Electric Kettle.',
      linkTab: 'my-requests',
      linkId: 'req-2',
      isRead: false,
      createdAt: hoursAgo(2),
    },
    {
      id: 'not-3',
      userId: 'usr-karan',
      eventKey: 'lst-approved:lst-4',
      type: 'moderation',
      title: 'Listing approved',
      body: 'Your listing 1.5L Electric Kettle was approved by Admin and is now live in Browse.',
      linkTab: 'dashboard',
      linkId: 'lst-4',
      isRead: true,
      createdAt: daysAgo(1),
    },
  ] as Omit<NotificationItem, 'tenantId'>[]).map((n) => ({ ...n, tenantId: t }));

  const auditLogs = ([
    {
      id: 'aud-1',
      actorId: 'admin',
      actorName: 'Admin Operator',
      actorRole: 'admin',
      action: 'VERIFICATION_REJECTED',
      targetType: 'verification',
      targetId: 'ver-3',
      previousState: 'Pending',
      newState: 'Rejected',
      reason: 'ID card photo cropped at bottom; enrolment number not legible.',
      timestamp: hoursAgo(12),
    },
    {
      id: 'aud-2',
      actorId: 'usr-aarav',
      actorName: 'Aarav Kulkarni',
      actorRole: 'student',
      action: 'REQUEST_ACCEPTED',
      targetType: 'request',
      targetId: 'req-accepted-1',
      previousState: 'Pending',
      newState: 'Accepted',
      reason: 'Single accepted buyer for MBA Sem 1 Bundle',
      timestamp: hoursAgo(2),
    },
    {
      id: 'aud-3',
      actorId: 'admin',
      actorName: 'Admin Operator',
      actorRole: 'admin',
      action: 'LISTING_APPROVED',
      targetType: 'listing',
      targetId: 'lst-1',
      previousState: 'Pending',
      newState: 'Approved',
      reason: 'Clear item photos and accurate campus handover details.',
      timestamp: daysAgo(2),
    },
  ] as Omit<AuditLog, 'tenantId'>[]).map((a) => ({ ...a, tenantId: t }));

  return {
    institute: {
      id: t,
      name: 'MET Institute of Management',
      shortName: 'MET IOM',
      campusZones: ['MET Canteen', 'Library Foyer', 'Hostel Block B', 'Main Atrium', 'Admin Porch'],
    },
    adminCredentialHash: null,
    users,
    verifications,
    categories,
    listings,
    favorites: [
      { id: 'fav-1', tenantId: t, userId: 'usr-karan', listingId: 'lst-1', createdAt: hoursAgo(10) },
      { id: 'fav-2', tenantId: t, userId: 'usr-karan', listingId: 'lst-2', createdAt: hoursAgo(9) },
    ],
    requests,
    handovers,
    reviews,
    reports,
    notifications,
    auditLogs,
    analyticsEvents: [],
    outbox: [],
  };
}

export interface TenantScopedView {
  tenantId: string;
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
}

class StoreManager {
  private db: ReloopDatabase;
  private lockChain: Promise<void> = Promise.resolve();
  private outboxTimer: ReturnType<typeof setInterval> | null = null;
  private drainingOutbox = false;

  constructor() {
    ensureDirExists(DATA_DIR);
    ensureDirExists(PRIVATE_IDS_DIR);
    ensureDirExists(UPLOADS_DIR);
    if (fs.existsSync(DB_PATH)) {
      try {
        const raw = fs.readFileSync(DB_PATH, 'utf8');
        this.db = this.normalizeLoadedDb(JSON.parse(raw) as Partial<ReloopDatabase>);
      } catch {
        this.db = seedInitialDatabase();
        this.persistSync();
      }
    } else {
      this.db = seedInitialDatabase();
      this.persistSync();
    }

    // Lightweight background outbox + reconciliation worker (Page 1 & Page 2 architecture)
    this.outboxTimer = setInterval(() => {
      void this.processOutboxBatch();
    }, 15_000);
    if (typeof this.outboxTimer.unref === 'function') {
      this.outboxTimer.unref();
    }
  }

  private normalizeLoadedDb(loaded: Partial<ReloopDatabase>): ReloopDatabase {
    const fallback = seedInitialDatabase();
    const t = loaded.institute?.id || DEFAULT_PILOT_TENANT_ID;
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
    };
  }

  private persistSync(): void {
    const tmpPath = `${DB_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_PATH);
  }

  public getSnapshot(): ReloopDatabase {
    return this.db;
  }

  public forTenant(db: ReloopDatabase, tenantId: string): TenantScopedView {
    return {
      tenantId,
      users: db.users.filter((u) => u.tenantId === tenantId),
      verifications: db.verifications.filter((v) => v.tenantId === tenantId),
      categories: db.categories.filter((c) => c.tenantId === tenantId),
      listings: db.listings.filter((l) => l.tenantId === tenantId),
      favorites: db.favorites.filter((f) => f.tenantId === tenantId),
      requests: db.requests.filter((r) => r.tenantId === tenantId),
      handovers: db.handovers.filter((h) => h.tenantId === tenantId),
      reviews: db.reviews.filter((r) => r.tenantId === tenantId),
      reports: db.reports.filter((r) => r.tenantId === tenantId),
      notifications: db.notifications.filter((n) => n.tenantId === tenantId),
      auditLogs: db.auditLogs.filter((a) => a.tenantId === tenantId),
      analyticsEvents: db.analyticsEvents.filter((e) => e.tenantId === tenantId),
      outbox: db.outbox.filter((o) => o.tenantId === tenantId),
    };
  }

  public async mutate<T>(fn: (db: ReloopDatabase) => T): Promise<T> {
    const run = this.lockChain.then(() => {
      const result = fn(this.db);
      this.persistSync();
      return result;
    });
    this.lockChain = run.then(
      () => undefined,
      () => undefined
    );
    const out = await run;
    if (this.db.outbox.some((o) => o.status === 'Pending')) {
      setImmediate(() => {
        void this.processOutboxBatch();
      });
    }
    return out;
  }

  public async processOutboxBatch(): Promise<number> {
    if (this.drainingOutbox) return 0;
    if (!this.db.outbox.some((o) => o.status === 'Pending')) return 0;
    this.drainingOutbox = true;
    try {
      return await this.mutate((db) => {
        let processed = 0;
        const nowIso = new Date().toISOString();
        for (const evt of db.outbox) {
          if (evt.status !== 'Pending') continue;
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
        // Keep bounded outbox history (latest 400 processed events)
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

  public toPublicUser(user: StoredUser): PublicUser {
    const completedHandoversCount = this.db.handovers.filter(
      (h) =>
        h.tenantId === user.tenantId &&
        h.status === 'Completed' &&
        (h.buyerId === user.id || h.sellerId === user.id)
    ).length;
    const userReviews = this.db.reviews.filter(
      (r) => r.tenantId === user.tenantId && !r.isHidden && r.targetUserId === user.id
    );
    const averageRating =
      userReviews.length > 0
        ? Number((userReviews.reduce((acc, r) => acc + r.rating, 0) / userReviews.length).toFixed(1))
        : 5.0;

    return {
      id: user.id,
      tenantId: user.tenantId,
      fullName: user.fullName,
      enrolmentNumber: user.enrolmentNumber,
      email: user.email,
      programBatch: user.programBatch,
      role: user.role,
      verificationStatus: user.verificationStatus,
      isBlocked: user.isBlocked,
      blockReason: user.blockReason,
      preferredSpot: user.preferredSpot,
      bio: user.bio,
      completedHandoversCount,
      averageRating,
      reviewsCount: userReviews.length,
      isDemo: user.isDemo,
      createdAt: user.createdAt,
    };
  }

  public addNotification(
    db: ReloopDatabase,
    input: {
      tenantId?: string;
      userId: string;
      eventKey: string;
      type: NotificationItem['type'];
      title: string;
      body: string;
      linkTab: string;
      linkId?: string | null;
    }
  ): void {
    const tenantId = input.tenantId || db.institute.id || DEFAULT_PILOT_TENANT_ID;
    // Idempotent duplicate suppression across both delivered notifications & pending outbox (FR-NOT-03 + Outbox pattern)
    const alreadyDelivered = db.notifications.some(
      (n) => n.tenantId === tenantId && n.userId === input.userId && n.eventKey === input.eventKey
    );
    const alreadyQueued = db.outbox.some(
      (o) =>
        o.tenantId === tenantId &&
        o.payload.userId === input.userId &&
        o.eventKey === input.eventKey &&
        o.status !== 'DeadLetter'
    );
    if (alreadyDelivered || alreadyQueued) return;

    db.outbox.unshift({
      id: `out-${crypto.randomUUID().slice(0, 8)}`,
      tenantId,
      eventType: 'deliver_notification',
      eventKey: input.eventKey,
      payload: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        linkTab: input.linkTab,
        linkId: input.linkId ?? null,
      },
      status: 'Pending',
      attempts: 0,
      lastError: null,
      createdAt: new Date().toISOString(),
      processedAt: null,
    });
  }

  public addAudit(
    db: ReloopDatabase,
    input: {
      tenantId?: string;
      requestId?: string | null;
      actorId: string;
      actorName: string;
      actorRole: string;
      action: string;
      targetType: string;
      targetId: string;
      previousState?: string | null;
      newState?: string | null;
      reason?: string | null;
    }
  ): void {
    const tenantId = input.tenantId || db.institute.id || DEFAULT_PILOT_TENANT_ID;
    db.auditLogs.unshift({
      id: `aud-${crypto.randomUUID().slice(0, 8)}`,
      tenantId,
      requestId: input.requestId ?? null,
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      previousState: input.previousState ?? null,
      newState: input.newState ?? null,
      reason: input.reason ?? null,
      timestamp: new Date().toISOString(),
    });
  }

  public trackEvent(
    db: ReloopDatabase,
    eventName: string,
    userId: string | null,
    properties: Record<string, string | number | boolean | null>,
    isDemo = false,
    tenantId = db.institute.id || DEFAULT_PILOT_TENANT_ID
  ): void {
    db.analyticsEvents.unshift({
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      tenantId,
      eventName,
      userId,
      properties,
      isDemo,
      timestamp: new Date().toISOString(),
    });
    if (db.analyticsEvents.length > 500) {
      db.analyticsEvents.length = 500;
    }
  }
}

export const store = new StoreManager();
