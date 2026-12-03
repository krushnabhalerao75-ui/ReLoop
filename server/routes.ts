import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import type {
  AdminStats,
  HandoverStatus,
  ListingCondition,
  ListingFormat,
  ListingType,
} from '../src/types/reloop.ts';
import {
  extractBearerToken,
  getTrustedTenantId,
  hashPassword,
  isValidHttpOrLocalImageUrl,
  parseValidatedBase64Image,
  rateLimitMiddleware,
  revokeSessionToken,
  safeResolveInside,
  sanitizeString,
  signEvidenceAccessToken,
  signSessionToken,
  verifyEvidenceAccessToken,
  verifyPassword,
  verifySessionToken,
} from './security.ts';
import type { RequestContextFields } from './security.ts';
import { PRIVATE_IDS_DIR, UPLOADS_DIR, store } from './store.ts';
import type { StoredUser } from './store.ts';

interface AuthedRequest extends Request, RequestContextFields {
  auth?: {
    uid: string;
    role: 'student' | 'admin';
    tenantId: string;
    user?: StoredUser;
  };
}

function getReqTenantId(req: Request & RequestContextFields): string {
  // Server-resolved authoritative tenant context; ignores client headers/body/query
  return req.tenantId || getTrustedTenantId();
}

function getAuthContext(req: AuthedRequest): AuthedRequest['auth'] | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const tenantId = getReqTenantId(req);
  const payload = verifySessionToken(token, tenantId);
  if (!payload) return null;

  if (payload.role === 'admin' && payload.uid === 'admin') {
    return { uid: 'admin', role: 'admin', tenantId };
  }

  const db = store.getSnapshot();
  const user = db.users.find((u) => u.id === payload.uid && u.tenantId === tenantId);
  if (!user) return null;
  return { uid: user.id, role: user.role, tenantId, user };
}

function requireAuth(req: AuthedRequest, res: Response): AuthedRequest['auth'] | null {
  const auth = getAuthContext(req);
  if (!auth) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return null;
  }
  req.auth = auth;
  return auth;
}

function requireVerifiedStudent(req: AuthedRequest, res: Response): StoredUser | null {
  const auth = requireAuth(req, res);
  if (!auth) return null;
  if (auth.role !== 'student' || !auth.user) {
    res.status(403).json({ error: 'Student account required for this action.' });
    return null;
  }
  if (auth.user.isBlocked) {
    res.status(403).json({
      error: `Account is blocked: ${auth.user.blockReason || 'Contact MET IOM administration.'}`,
    });
    return null;
  }
  if (auth.user.verificationStatus !== 'Verified') {
    res.status(403).json({
      error: `Account verification status is ${auth.user.verificationStatus}. Only Verified students can perform this action.`,
    });
    return null;
  }
  return auth.user;
}

function requireAdmin(req: AuthedRequest, res: Response): AuthedRequest['auth'] | null {
  const auth = requireAuth(req, res);
  if (!auth) return null;
  if (auth.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return null;
  }
  return auth;
}

function sha256Equal(a: string, b: string): boolean {
  const da = crypto.createHash('sha256').update(a).digest();
  const db = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(da, db);
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Health & Config
  router.get('/health', (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const db = store.getSnapshot();
    const scopedOutbox = store.forTenant(db, tenantId).outbox;
    res.json({
      status: 'ok',
      tenantId,
      outboxPending: scopedOutbox.filter((o) => o.status === 'Pending').length,
      outboxDeadLetter: scopedOutbox.filter((o) => o.status === 'DeadLetter').length,
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/config', (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const db = store.getSnapshot();
    const t = store.forTenant(db, tenantId);
    res.json({
      institute: db.institute,
      tenantId,
      categories: t.categories.filter((c) => c.isActive),
      adminClaimed: Boolean(db.adminCredentialHash),
      hasEnvAdminPasscode: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim()),
    });
  });

  // Demo persona list (public summary only, never passwords or private IDs)
  router.get('/auth/demo-accounts', (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const t = store.forTenant(store.getSnapshot(), tenantId);
    const demoStudents = t.users
      .filter((u) => u.isDemo && u.role === 'student')
      .map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        enrolmentNumber: u.enrolmentNumber,
        programBatch: u.programBatch,
        verificationStatus: u.verificationStatus,
        isBlocked: u.isBlocked,
      }));
    res.json({ accounts: demoStudents });
  });

  // Auth: Register student
  router.post('/auth/register', rateLimitMiddleware(25), async (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const fullName = sanitizeString(req.body?.fullName, 80);
    const enrolmentNumber = sanitizeString(req.body?.enrolmentNumber, 40).toUpperCase();
    const email = sanitizeString(req.body?.email, 120).toLowerCase();
    const programBatch = sanitizeString(req.body?.programBatch, 60) || 'MBA Batch 2026–2028';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const fieldErrors: Record<string, string> = {};
    if (fullName.length < 2) fieldErrors.fullName = 'Full name must be at least 2 characters.';
    if (!/^[A-Z0-9-]{6,32}$/.test(enrolmentNumber)) {
      fieldErrors.enrolmentNumber = 'Enter a valid MET IOM enrolment number (e.g. MET-2026-MBA-0214).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      fieldErrors.email = 'Enter a valid college email address.';
    }
    if (password.length < 8) {
      fieldErrors.password = 'Password must be at least 8 characters.';
    }

    if (Object.keys(fieldErrors).length > 0) {
      res.status(400).json({ error: 'Please fix the highlighted fields.', fieldErrors });
      return;
    }

    try {
      const result = await store.mutate((db) => {
        const t = store.forTenant(db, tenantId);
        if (t.users.some((u) => u.email.toLowerCase() === email)) {
          return { conflict: 'An account with this email already exists.' as const };
        }
        if (t.users.some((u) => u.enrolmentNumber.toUpperCase() === enrolmentNumber)) {
          return { conflict: 'This enrolment number is already registered.' as const };
        }

        const newUser: StoredUser = {
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          tenantId,
          fullName,
          enrolmentNumber,
          email,
          programBatch,
          role: 'student',
          passwordHash: hashPassword(password),
          verificationStatus: 'Unsubmitted',
          isBlocked: false,
          blockReason: null,
          preferredSpot: db.institute.campusZones[0] || 'MET Canteen',
          bio: '',
          isDemo: false,
          createdAt: new Date().toISOString(),
        };

        db.users.push(newUser);
        store.addAudit(db, {
          tenantId,
          requestId: req.requestId,
          actorId: newUser.id,
          actorName: newUser.fullName,
          actorRole: 'student',
          action: 'STUDENT_REGISTERED',
          targetType: 'user',
          targetId: newUser.id,
          newState: 'Unsubmitted',
        });
        store.trackEvent(
          db,
          'registration_completed',
          newUser.id,
          { institute_id: db.institute.id },
          false,
          tenantId
        );
        return { user: newUser };
      });

      if ('conflict' in result) {
        res.status(409).json({ error: result.conflict });
        return;
      }

      const token = signSessionToken(result.user.id, 'student', tenantId);
      res.status(201).json({
        token,
        user: store.toPublicUser(result.user),
      });
    } catch {
      res.status(500).json({ error: 'Registration failed. Please try again.' });
    }
  });

  // Auth: Login student
  router.post('/auth/login', rateLimitMiddleware(30), async (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const email = sanitizeString(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const t = store.forTenant(store.getSnapshot(), tenantId);
    const user = t.users.find((u) => u.email.toLowerCase() === email && u.role === 'student');
    if (!user || user.isDemo || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid college email or password.' });
      return;
    }

    const token = signSessionToken(user.id, 'student', tenantId);
    await store.mutate((d) => {
      store.addAudit(d, {
        tenantId,
        requestId: req.requestId,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: 'student',
        action: 'AUTH_LOGIN',
        targetType: 'user',
        targetId: user.id,
      });
    });

    res.json({ token, user: store.toPublicUser(user) });
  });

  // Auth: Pilot Demo Student Sign-In (strictly limited to seeded isDemo student accounts)
  router.post('/auth/demo-login', rateLimitMiddleware(40), (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const userId = sanitizeString(req.body?.userId, 50);
    const t = store.forTenant(store.getSnapshot(), tenantId);
    const user = t.users.find((u) => u.id === userId && u.isDemo && u.role === 'student');
    if (!user) {
      res.status(404).json({ error: 'Demo student profile not found.' });
      return;
    }
    const token = signSessionToken(user.id, 'student', tenantId);
    res.json({ token, user: store.toPublicUser(user) });
  });

  // Auth: Admin status, first-run claim, and login
  router.get('/auth/admin/status', (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const db = store.getSnapshot();
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
    res.json({
      tenantId,
      hasEnvPasscode,
      adminClaimed: Boolean(db.adminCredentialHash),
      needsClaim: !hasEnvPasscode && !db.adminCredentialHash,
    });
  });

  router.post('/auth/admin/claim', rateLimitMiddleware(15), async (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8) {
      res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
      return;
    }
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass) {
      res.status(403).json({ error: 'Admin passcode is managed via environment configuration.' });
      return;
    }

    const result = await store.mutate((db) => {
      if (db.adminCredentialHash) {
        return { alreadyClaimed: true as const };
      }
      db.adminCredentialHash = hashPassword(password);
      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: 'admin',
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: 'ADMIN_CREDENTIAL_CLAIMED',
        targetType: 'system',
        targetId: 'admin',
        reason: 'First-run administrator password configured.',
      });
      return { alreadyClaimed: false as const };
    });

    if (result.alreadyClaimed) {
      res.status(409).json({ error: 'Admin access has already been claimed. Please sign in.' });
      return;
    }

    const token = signSessionToken('admin', 'admin', tenantId);
    res.status(201).json({
      token,
      admin: { id: 'admin', fullName: 'MET IOM Admin Operator', role: 'admin', tenantId },
    });
  });

  router.post('/auth/admin/login', rateLimitMiddleware(20), async (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Admin password is required.' });
      return;
    }

    const db = store.getSnapshot();
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    let valid = false;

    if (envPass) {
      valid = sha256Equal(password, envPass);
    } else if (db.adminCredentialHash) {
      valid = verifyPassword(password, db.adminCredentialHash);
    } else {
      res.status(409).json({ error: 'Admin access is not set up yet. Claim admin password first.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Incorrect administrator passcode.' });
      return;
    }

    const token = signSessionToken('admin', 'admin', tenantId);
    await store.mutate((d) => {
      store.addAudit(d, {
        tenantId,
        requestId: req.requestId,
        actorId: 'admin',
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: 'ADMIN_LOGIN',
        targetType: 'system',
        targetId: 'admin',
      });
    });

    res.json({
      token,
      admin: { id: 'admin', fullName: 'MET IOM Admin Operator', role: 'admin', tenantId },
    });
  });

  router.post('/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      revokeSessionToken(token);
    }
    res.json({ ok: true });
  });

  router.get('/auth/me', async (req: AuthedRequest, res) => {
    const auth = getAuthContext(req);
    if (!auth) {
      res.json({ authenticated: false, role: 'public', user: null, unreadNotifications: 0 });
      return;
    }
    await store.processOutboxBatch();
    if (auth.role === 'admin') {
      res.json({
        authenticated: true,
        role: 'admin',
        user: { id: 'admin', fullName: 'MET IOM Admin Operator', role: 'admin', tenantId: auth.tenantId },
        unreadNotifications: 0,
      });
      return;
    }
    const t = store.forTenant(store.getSnapshot(), auth.tenantId);
    const freshUser = t.users.find((u) => u.id === auth.uid) || auth.user!;
    const unreadNotifications = t.notifications.filter(
      (n) => n.userId === auth.uid && !n.isRead
    ).length;
    res.json({
      authenticated: true,
      role: 'student',
      user: store.toPublicUser(freshUser),
      unreadNotifications,
    });
  });

  // Verification submission & private evidence
  router.get('/verification/status', (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth || auth.role !== 'student' || !auth.user) {
      if (auth) res.status(403).json({ error: 'Student account required.' });
      return;
    }
    const t = store.forTenant(store.getSnapshot(), auth.tenantId);
    const submissions = t.verifications
      .filter((v) => v.userId === auth.uid)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    const latest = submissions[0] || null;
    res.json({
      verificationStatus: auth.user.verificationStatus,
      isBlocked: auth.user.isBlocked,
      blockReason: auth.user.blockReason,
      latestSubmission: latest
        ? {
            id: latest.id,
            tenantId: latest.tenantId,
            enrolmentNumber: latest.enrolmentNumber,
            programBatch: latest.programBatch,
            status: latest.status,
            submittedAt: latest.submittedAt,
            reviewedAt: latest.reviewedAt,
            rejectionReason: latest.rejectionReason,
            hasIdImage: latest.hasIdImage,
          }
        : null,
    });
  });

  router.post('/verification/submit', rateLimitMiddleware(15), async (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    if (auth.role !== 'student' || !auth.user) {
      res.status(403).json({ error: 'Student account required.' });
      return;
    }
    if (auth.user.isBlocked) {
      res.status(403).json({ error: 'Blocked accounts cannot submit verification.' });
      return;
    }
    if (auth.user.verificationStatus === 'Verified') {
      res.status(400).json({ error: 'Your student account is already Verified.' });
      return;
    }

    const enrolmentNumber =
      sanitizeString(req.body?.enrolmentNumber, 40).toUpperCase() || auth.user.enrolmentNumber;
    const programBatch = sanitizeString(req.body?.programBatch, 60) || auth.user.programBatch;
    const idCardDataUrl = typeof req.body?.idCardImage === 'string' ? req.body.idCardImage : '';

    if (!/^[A-Z0-9-]{6,32}$/.test(enrolmentNumber)) {
      res.status(400).json({ error: 'Valid enrolment number is required.' });
      return;
    }

    const parsedImage = parseValidatedBase64Image(idCardDataUrl, 5 * 1024 * 1024);
    if (!parsedImage) {
      res.status(400).json({
        error: 'Please upload a valid college ID card image (JPG, PNG, or WEBP under 5 MB).',
      });
      return;
    }

    const filename = `id_${auth.user.id}_${Date.now()}.${parsedImage.ext}`;
    const targetPath = safeResolveInside(PRIVATE_IDS_DIR, filename);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid upload filename.' });
      return;
    }
    fs.writeFileSync(targetPath, parsedImage.buffer);

    const result = await store.mutate((db) => {
      const user = db.users.find((u) => u.id === auth.uid && u.tenantId === auth.tenantId)!;
      user.enrolmentNumber = enrolmentNumber;
      user.programBatch = programBatch;
      user.verificationStatus = 'Pending';

      const submission = {
        id: `ver-${crypto.randomUUID().slice(0, 8)}`,
        tenantId: auth.tenantId,
        userId: user.id,
        studentName: user.fullName,
        enrolmentNumber,
        programBatch,
        email: user.email,
        status: 'Pending' as const,
        submittedAt: new Date().toISOString(),
        reviewedAt: null,
        reviewedBy: null,
        rejectionReason: null,
        hasIdImage: true,
        idImageFilename: filename,
        isDemo: user.isDemo,
      };
      db.verifications.unshift(submission);
      store.addAudit(db, {
        tenantId: auth.tenantId,
        requestId: req.requestId,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: 'student',
        action: 'VERIFICATION_SUBMITTED',
        targetType: 'verification',
        targetId: submission.id,
        newState: 'Pending',
      });
      store.trackEvent(
        db,
        'verification_submitted',
        user.id,
        { submission_id: submission.id },
        user.isDemo,
        auth.tenantId
      );
      return { user: store.toPublicUser(user), submission };
    });

    res.status(201).json({
      user: result.user,
      submission: {
        id: result.submission.id,
        tenantId: result.submission.tenantId,
        status: result.submission.status,
        submittedAt: result.submission.submittedAt,
        hasIdImage: result.submission.hasIdImage,
      },
    });
  });

  router.get('/verification/my-evidence', (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth || auth.role !== 'student') {
      if (auth) res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const t = store.forTenant(store.getSnapshot(), auth.tenantId);
    const latest = t.verifications.find((v) => v.userId === auth.uid && v.idImageFilename);
    if (!latest || !latest.idImageFilename) {
      res.status(404).json({ error: 'No verification ID image found.' });
      return;
    }
    const filePath = safeResolveInside(PRIVATE_IDS_DIR, latest.idImageFilename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'ID image file not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(filePath);
  });

  // Profile update (restricted fields cannot be self-edited)
  router.patch('/profile', async (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth || auth.role !== 'student' || !auth.user) {
      if (auth) res.status(403).json({ error: 'Student account required.' });
      return;
    }
    const preferredSpot = sanitizeString(req.body?.preferredSpot, 60);
    const bio = sanitizeString(req.body?.bio, 240);

    const updated = await store.mutate((db) => {
      const user = db.users.find((u) => u.id === auth.uid && u.tenantId === auth.tenantId)!;
      if (preferredSpot && db.institute.campusZones.includes(preferredSpot)) {
        user.preferredSpot = preferredSpot;
      }
      if (typeof req.body?.bio === 'string') {
        user.bio = bio;
      }
      return store.toPublicUser(user);
    });

    res.json({ user: updated });
  });

  // Public Seller Profile (no private enrolment/email/ID exposed)
  router.get('/sellers/:id', (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const t = store.forTenant(store.getSnapshot(), tenantId);
    const user = t.users.find((u) => u.id === req.params.id && u.role === 'student');
    if (!user) {
      res.status(404).json({ error: 'Seller not found.' });
      return;
    }
    const pub = store.toPublicUser(user);
    const activeListings = t.listings.filter(
      (l) => l.ownerId === user.id && l.moderationStatus === 'Approved' && l.availability === 'Open'
    );
    const reviews = t.reviews.filter((r) => !r.isHidden && r.targetUserId === user.id);

    res.json({
      seller: {
        id: pub.id,
        fullName: pub.fullName,
        programBatch: pub.programBatch,
        verificationStatus: pub.verificationStatus,
        preferredSpot: pub.preferredSpot,
        bio: pub.bio,
        completedHandoversCount: pub.completedHandoversCount,
        averageRating: pub.averageRating,
        reviewsCount: pub.reviewsCount,
      },
      activeListings,
      reviews,
    });
  });

  // Safe listing image upload & serving
  router.post('/uploads/listing-image', rateLimitMiddleware(20), (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const imageDataUrl = typeof req.body?.image === 'string' ? req.body.image : '';
    const parsed = parseValidatedBase64Image(imageDataUrl, 5 * 1024 * 1024);
    if (!parsed) {
      res.status(400).json({ error: 'Invalid image file. Upload JPG, PNG, or WEBP under 5 MB.' });
      return;
    }

    const filename = `lst_${student.id}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${parsed.ext}`;
    const targetPath = safeResolveInside(UPLOADS_DIR, filename);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    fs.writeFileSync(targetPath, parsed.buffer);
    res.status(201).json({ url: `/api/uploads/${filename}` });
  });

  router.get('/uploads/:filename', (req, res) => {
    const filePath = safeResolveInside(UPLOADS_DIR, req.params.filename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.sendFile(filePath);
  });

  // Discovery & Browse (strictly Approved only, tenant-scoped)
  router.get('/listings', (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const t = store.forTenant(store.getSnapshot(), tenantId);
    const q = sanitizeString(req.query.q, 100).toLowerCase();
    const category = sanitizeString(req.query.category, 60) || 'all';
    const type = sanitizeString(req.query.type, 30) || 'all';
    const condition = sanitizeString(req.query.condition, 30) || 'all';
    const clearanceOnly = req.query.clearance === 'true';
    const sort = sanitizeString(req.query.sort, 30) || 'newest';
    const minPrice = req.query.minPrice !== undefined ? Number(req.query.minPrice) : null;
    const maxPrice = req.query.maxPrice !== undefined ? Number(req.query.maxPrice) : null;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(24, Math.max(1, Number(req.query.limit) || 8));

    if ((minPrice !== null && Number.isNaN(minPrice)) || (maxPrice !== null && Number.isNaN(maxPrice))) {
      res.status(400).json({ error: 'Invalid price filter range.' });
      return;
    }
    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      res.status(400).json({ error: 'Minimum price cannot exceed maximum price.' });
      return;
    }

    // Strict moderation gate: only Approved and Open within active tenant
    const approvedOpen = t.listings.filter(
      (l) => l.moderationStatus === 'Approved' && l.availability === 'Open'
    );

    const filtered = approvedOpen.filter((l) => {
      if (q) {
        const hay = `${l.title} ${l.description} ${l.category} ${l.ownerName} ${l.handoverSpot} ${l.bundleItems.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (category !== 'all' && l.category !== category) return false;
      if (type === 'Bundle') {
        if (l.format !== 'bundle') return false;
      } else if (type !== 'all' && l.type !== type) {
        return false;
      }
      if (condition !== 'all' && l.condition !== condition) return false;
      if (clearanceOnly && !l.isClearance) return false;
      if (minPrice !== null && l.priceInr < minPrice) return false;
      if (maxPrice !== null && l.priceInr > maxPrice) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === 'price-asc') return a.priceInr - b.priceInr || a.id.localeCompare(b.id);
      if (sort === 'price-desc') return b.priceInr - a.priceInr || a.id.localeCompare(b.id);
      return (b.approvedAt || b.createdAt).localeCompare(a.approvedAt || a.createdAt) || a.id.localeCompare(b.id);
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    const items = filtered.slice(start, start + limit);

    const clearanceSpotlights = t.listings
      .filter((l) => l.moderationStatus === 'Approved' && l.isClearance && l.availability === 'Open')
      .slice(0, 3);

    const stats = {
      approvedCount: approvedOpen.length,
      clearanceCount: t.listings.filter(
        (l) => l.moderationStatus === 'Approved' && l.isClearance && l.availability === 'Open'
      ).length,
      verifiedPeersCount: t.users.filter((u) => u.verificationStatus === 'Verified' && !u.isBlocked).length,
    };

    res.json({
      items,
      total,
      page: safePage,
      limit,
      totalPages,
      clearanceSpotlights,
      stats,
    });
  });

  router.get('/listings/:id', (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const t = store.forTenant(store.getSnapshot(), tenantId);
    const listing = t.listings.find((l) => l.id === req.params.id);
    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }

    const auth = getAuthContext(req);
    const isOwner = auth?.uid === listing.ownerId;
    const isAdmin = auth?.role === 'admin';

    // Non-approved listings are invisible to everyone except owner and admin
    if (listing.moderationStatus !== 'Approved' && !isOwner && !isAdmin) {
      res.status(404).json({ error: 'Listing is not publicly available.' });
      return;
    }

    const owner = t.users.find((u) => u.id === listing.ownerId);
    const ownerPub = owner ? store.toPublicUser(owner) : null;
    const activeRequest = auth
      ? t.requests.find(
          (r) =>
            r.listingId === listing.id &&
            r.requesterId === auth.uid &&
            (r.status === 'Pending' || r.status === 'Accepted')
        ) || null
      : null;
    const isFavorited = auth
      ? t.favorites.some((f) => f.userId === auth.uid && f.listingId === listing.id)
      : false;

    res.json({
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
    });
  });

  // Create Listing or Bundle (Verified student only -> Pending Moderation)
  router.post('/listings', rateLimitMiddleware(20), async (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const format: ListingFormat = req.body?.format === 'bundle' ? 'bundle' : 'single';
    const type = req.body?.type as ListingType;
    const title = sanitizeString(req.body?.title, 100);
    const description = sanitizeString(req.body?.description, 1200);
    const category = sanitizeString(req.body?.category, 60);
    const condition = req.body?.condition as ListingCondition;
    const handoverSpot = sanitizeString(req.body?.handoverSpot, 60);
    const isClearance = Boolean(req.body?.isClearance);
    const priceInr = type === 'Sell' ? Number(req.body?.priceInr) : 0;
    const swapFor = type === 'Exchange' ? sanitizeString(req.body?.swapFor, 160) : null;

    if (!['Sell', 'Donate', 'Exchange'].includes(type)) {
      res.status(400).json({ error: 'Invalid listing type. Choose Sell, Donate, or Exchange.' });
      return;
    }
    if (title.length < 3) {
      res.status(400).json({ error: 'Title must be at least 3 characters.' });
      return;
    }
    if (description.length < 10) {
      res.status(400).json({ error: 'Please add a helpful description (at least 10 characters).' });
      return;
    }
    if (!['Like New', 'Good', 'Fair'].includes(condition)) {
      res.status(400).json({ error: 'Select a valid item condition.' });
      return;
    }
    if (type === 'Sell' && (Number.isNaN(priceInr) || priceInr <= 0 || priceInr > 100000)) {
      res.status(400).json({ error: 'Sell listings require a valid INR price greater than ₹0.' });
      return;
    }
    if (type === 'Exchange' && (!swapFor || swapFor.length < 2)) {
      res.status(400).json({ error: 'Exchange listings must specify what you want to swap for.' });
      return;
    }

    let bundleItems: string[] = [];
    if (format === 'bundle') {
      const rawItems = Array.isArray(req.body?.bundleItems) ? req.body.bundleItems : [];
      bundleItems = rawItems
        .map((it: unknown) => sanitizeString(it, 120))
        .filter((it: string) => it.length > 0);
      if (bundleItems.length < 2 || bundleItems.length > 20) {
        res.status(400).json({ error: 'Bundles must contain between 2 and 20 items.' });
        return;
      }
    }

    const rawImages = Array.isArray(req.body?.images) ? req.body.images : [];
    const images = rawImages.filter(isValidHttpOrLocalImageUrl).slice(0, 5);
    if (images.length === 0) {
      res.status(400).json({ error: 'At least one valid item photo is required.' });
      return;
    }

    const tenantId = student.tenantId;
    const created = await store.mutate((db) => {
      const t = store.forTenant(db, tenantId);
      const validCat = t.categories.find((c) => c.name === category && c.isActive);
      const finalCategory = validCat ? validCat.name : t.categories[0]?.name || 'Study Gear';
      const finalSpot = db.institute.campusZones.includes(handoverSpot)
        ? handoverSpot
        : db.institute.campusZones[0];
      const pubOwner = store.toPublicUser(student);
      const nowIso = new Date().toISOString();
      const seq = 158 + t.listings.length;

      const listing = {
        id: `lst-${crypto.randomUUID().slice(0, 8)}`,
        tenantId,
        code: `RL-2026-0${seq}`,
        ownerId: student.id,
        ownerName: student.fullName,
        ownerBatch: student.programBatch,
        ownerVerified: true,
        ownerRating: pubOwner.averageRating,
        ownerCompletedCount: pubOwner.completedHandoversCount,
        title,
        description,
        format,
        type,
        priceInr: type === 'Sell' ? Math.round(priceInr) : 0,
        swapFor,
        category: finalCategory,
        condition,
        handoverSpot: finalSpot,
        images,
        bundleItems,
        isClearance,
        moderationStatus: 'Pending' as const,
        moderationReason: null,
        moderatedBy: null,
        moderatedAt: null,
        availability: 'Open' as const,
        acceptedRequestId: null,
        isDemo: student.isDemo,
        createdAt: nowIso,
        updatedAt: nowIso,
        approvedAt: null,
      };

      db.listings.unshift(listing);
      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: student.id,
        actorName: student.fullName,
        actorRole: 'student',
        action: format === 'bundle' ? 'BUNDLE_SUBMITTED' : 'LISTING_SUBMITTED',
        targetType: 'listing',
        targetId: listing.id,
        newState: 'Pending',
      });
      store.trackEvent(
        db,
        'listing_submitted',
        student.id,
        { listing_id: listing.id, type, format, category: finalCategory },
        student.isDemo,
        tenantId
      );
      return listing;
    });

    res.status(201).json({ listing: created });
  });

  // Edit / Resubmit Listing (returns Approved/Rejected to Pending Moderation)
  router.patch('/listings/:id', async (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const tenantId = student.tenantId;
    const result = await store.mutate((db) => {
      const listing = db.listings.find((l) => l.id === req.params.id && l.tenantId === tenantId);
      if (!listing) return { status: 404, error: 'Listing not found.' } as const;
      if (listing.ownerId !== student.id) {
        return { status: 403, error: 'Only the listing owner can edit this listing.' } as const;
      }
      if (listing.availability === 'Committed' || listing.availability === 'Completed') {
        return { status: 409, error: 'Committed or completed listings cannot be edited.' } as const;
      }

      const prevModeration = listing.moderationStatus;
      if (typeof req.body?.title === 'string' && req.body.title.trim().length >= 3) {
        listing.title = sanitizeString(req.body.title, 100);
      }
      if (typeof req.body?.description === 'string' && req.body.description.trim().length >= 10) {
        listing.description = sanitizeString(req.body.description, 1200);
      }
      if (typeof req.body?.priceInr === 'number' && listing.type === 'Sell' && req.body.priceInr > 0) {
        listing.priceInr = Math.round(req.body.priceInr);
      }
      if (typeof req.body?.handoverSpot === 'string' && db.institute.campusZones.includes(req.body.handoverSpot)) {
        listing.handoverSpot = req.body.handoverSpot;
      }
      if (typeof req.body?.isClearance === 'boolean') {
        listing.isClearance = req.body.isClearance;
      }

      listing.moderationStatus = 'Pending';
      listing.moderationReason = null;
      listing.updatedAt = new Date().toISOString();

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: student.id,
        actorName: student.fullName,
        actorRole: 'student',
        action: 'LISTING_EDITED_RESUBMITTED',
        targetType: 'listing',
        targetId: listing.id,
        previousState: prevModeration,
        newState: 'Pending',
        reason: 'Owner updated listing details; returned to moderation queue.',
      });

      return { status: 200, listing } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ listing: result.listing });
  });

  // Favorites
  router.get('/favorites', (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth || auth.role !== 'student') {
      if (auth) res.status(403).json({ error: 'Student account required.' });
      return;
    }
    const t = store.forTenant(store.getSnapshot(), auth.tenantId);
    const favIds = t.favorites.filter((f) => f.userId === auth.uid).map((f) => f.listingId);
    const items = t.listings.filter(
      (l) => favIds.includes(l.id) && l.moderationStatus === 'Approved'
    );
    res.json({ favoriteIds: favIds, items });
  });

  router.post('/favorites/:listingId', async (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth || auth.role !== 'student') {
      if (auth) res.status(403).json({ error: 'Student account required.' });
      return;
    }
    const listingId = req.params.listingId;
    const tenantId = auth.tenantId;
    const result = await store.mutate((db) => {
      const t = store.forTenant(db, tenantId);
      const listing = t.listings.find((l) => l.id === listingId && l.moderationStatus === 'Approved');
      if (!listing) return { error: 'Listing not found.' } as const;
      const exists = t.favorites.some((f) => f.userId === auth.uid && f.listingId === listingId);
      if (!exists) {
        db.favorites.push({
          id: `fav-${crypto.randomUUID().slice(0, 8)}`,
          tenantId,
          userId: auth.uid,
          listingId,
          createdAt: new Date().toISOString(),
        });
      }
      return { ok: true } as const;
    });
    if ('error' in result) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json({ favorited: true });
  });

  router.delete('/favorites/:listingId', async (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth || auth.role !== 'student') {
      if (auth) res.status(403).json({ error: 'Student account required.' });
      return;
    }
    const tenantId = auth.tenantId;
    await store.mutate((db) => {
      db.favorites = db.favorites.filter(
        (f) => !(f.tenantId === tenantId && f.userId === auth.uid && f.listingId === req.params.listingId)
      );
    });
    res.json({ favorited: false });
  });

  // Requests: Submit, Cancel, Reject, Atomic Accept (One-buyer rule)
  router.post('/requests', rateLimitMiddleware(25), async (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const tenantId = student.tenantId;
    const listingId = sanitizeString(req.body?.listingId, 50);
    const handoverSlot = sanitizeString(req.body?.handoverSlot, 100);
    const swapOffer = sanitizeString(req.body?.swapOffer, 160);
    const note = sanitizeString(req.body?.note, 400);

    if (!listingId || !handoverSlot) {
      res.status(400).json({ error: 'Listing and preferred handover window are required.' });
      return;
    }

    const result = await store.mutate((db) => {
      const t = store.forTenant(db, tenantId);
      const listing = t.listings.find((l) => l.id === listingId);
      if (!listing || listing.moderationStatus !== 'Approved') {
        return { status: 404, error: 'Listing is not available for requests.' } as const;
      }
      if (listing.ownerId === student.id) {
        return { status: 400, error: 'You cannot submit a request on your own listing.' } as const;
      }
      if (listing.availability !== 'Open') {
        return {
          status: 409,
          error: `This listing is currently ${listing.availability} and cannot accept new requests.`,
        } as const;
      }
      if (listing.type === 'Exchange' && swapOffer.length < 2) {
        return { status: 400, error: 'Please specify the item you are offering to swap.' } as const;
      }

      const duplicate = t.requests.find(
        (r) =>
          r.listingId === listing.id &&
          r.requesterId === student.id &&
          (r.status === 'Pending' || r.status === 'Accepted')
      );
      if (duplicate) {
        return {
          status: 409,
          error: 'You already have an active request for this listing.',
          request: duplicate,
        } as const;
      }

      const nowIso = new Date().toISOString();
      const request = {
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
        handoverSlot,
        swapOffer: listing.type === 'Exchange' ? swapOffer : null,
        note,
        status: 'Pending' as const,
        decisionReason: null,
        isDemo: student.isDemo,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      db.requests.unshift(request);
      store.addNotification(db, {
        tenantId,
        userId: listing.ownerId,
        eventKey: `req-created:${request.id}`,
        type: 'request',
        title: 'New request received',
        body: `${student.fullName} requested your ${listing.title}.`,
        linkTab: 'my-requests',
        linkId: request.id,
      });
      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: student.id,
        actorName: student.fullName,
        actorRole: 'student',
        action: 'REQUEST_SUBMITTED',
        targetType: 'request',
        targetId: request.id,
        newState: 'Pending',
      });
      store.trackEvent(
        db,
        'request_submitted',
        student.id,
        { request_id: request.id, target_id: listing.id, listing_type: listing.type },
        student.isDemo,
        tenantId
      );

      return { status: 201, request } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error, request: 'request' in result ? result.request : undefined });
      return;
    }
    res.status(201).json({ request: result.request });
  });

  router.post('/requests/:id/cancel', async (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const tenantId = student.tenantId;
    const result = await store.mutate((db) => {
      const request = db.requests.find((r) => r.id === req.params.id && r.tenantId === tenantId);
      if (!request) return { status: 404, error: 'Request not found.' } as const;
      if (request.requesterId !== student.id) {
        return { status: 403, error: 'Only the requester can cancel this request.' } as const;
      }
      if (request.status !== 'Pending') {
        return {
          status: 409,
          error: `Cannot cancel a request that is already ${request.status}.`,
        } as const;
      }

      const prev = request.status;
      request.status = 'Cancelled';
      request.updatedAt = new Date().toISOString();

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: student.id,
        actorName: student.fullName,
        actorRole: 'student',
        action: 'REQUEST_CANCELLED',
        targetType: 'request',
        targetId: request.id,
        previousState: prev,
        newState: 'Cancelled',
      });
      return { status: 200, request } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ request: result.request });
  });

  router.post('/requests/:id/reject', async (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const tenantId = student.tenantId;
    const reason = sanitizeString(req.body?.reason, 200) || 'Declined by seller';
    const result = await store.mutate((db) => {
      const request = db.requests.find((r) => r.id === req.params.id && r.tenantId === tenantId);
      if (!request) return { status: 404, error: 'Request not found.' } as const;
      if (request.sellerId !== student.id) {
        return { status: 403, error: 'Only the listing owner can reject requests.' } as const;
      }
      if (request.status !== 'Pending') {
        return {
          status: 409,
          error: `Cannot reject a request in ${request.status} state.`,
        } as const;
      }

      request.status = 'Rejected';
      request.decisionReason = reason;
      request.updatedAt = new Date().toISOString();

      store.addNotification(db, {
        tenantId,
        userId: request.requesterId,
        eventKey: `req-rejected:${request.id}`,
        type: 'request',
        title: 'Request declined',
        body: `Your request for ${request.listingTitle} was declined by ${student.fullName}.`,
        linkTab: 'my-requests',
        linkId: request.id,
      });
      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: student.id,
        actorName: student.fullName,
        actorRole: 'student',
        action: 'REQUEST_REJECTED',
        targetType: 'request',
        targetId: request.id,
        previousState: 'Pending',
        newState: 'Rejected',
        reason,
      });
      return { status: 200, request } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ request: result.request });
  });

  // ATOMIC ONE-BUYER ACCEPTANCE (FR-LIST-07, FR-REQ-05, NFR-REL-01)
  router.post('/requests/:id/accept', async (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const tenantId = student.tenantId;
    const result = await store.mutate((db) => {
      const t = store.forTenant(db, tenantId);
      const request = t.requests.find((r) => r.id === req.params.id);
      if (!request) return { status: 404, error: 'Request not found.' } as const;
      if (request.sellerId !== student.id) {
        return { status: 403, error: 'Only the listing owner can accept a buyer.' } as const;
      }
      if (request.status !== 'Pending') {
        return {
          status: 409,
          error: `This request is already ${request.status} and cannot be accepted.`,
        } as const;
      }

      const listing = t.listings.find((l) => l.id === request.listingId);
      if (!listing) return { status: 404, error: 'Associated listing not found.' } as const;
      if (listing.availability !== 'Open' || listing.acceptedRequestId !== null) {
        return {
          status: 409,
          error: 'Another buyer has already been accepted for this listing.',
        } as const;
      }

      const nowIso = new Date().toISOString();
      request.status = 'Accepted';
      request.updatedAt = nowIso;

      listing.availability = 'Committed';
      listing.acceptedRequestId = request.id;
      listing.updatedAt = nowIso;

      // Close all competing Pending requests on the same listing atomically
      const competing = t.requests.filter(
        (r) => r.listingId === listing.id && r.id !== request.id && r.status === 'Pending'
      );
      for (const comp of competing) {
        comp.status = 'Closed';
        comp.decisionReason = 'Seller accepted another buyer.';
        comp.updatedAt = nowIso;
        store.addNotification(db, {
          tenantId,
          userId: comp.requesterId,
          eventKey: `req-closed:${comp.id}`,
          type: 'request',
          title: 'Listing committed to another student',
          body: `${listing.title} was accepted with another buyer, so your request was closed.`,
          linkTab: 'my-requests',
          linkId: comp.id,
        });
      }

      const hoNum = 90 + t.handovers.length;
      const handover = {
        id: `ho-${crypto.randomUUID().slice(0, 8)}`,
        tenantId,
        code: `HO-2026-0${hoNum}`,
        requestId: request.id,
        listingId: listing.id,
        listingTitle: listing.title,
        listingType: listing.type,
        listingPriceInr: listing.priceInr,
        listingImage: listing.images[0] || '',
        buyerId: request.requesterId,
        buyerName: request.requesterName,
        sellerId: listing.ownerId,
        sellerName: listing.ownerName,
        campusLocation: listing.handoverSpot,
        plannedWindow: request.handoverSlot,
        notes: request.note || '',
        status: 'Planned' as const,
        buyerConfirmedAt: null,
        sellerConfirmedAt: null,
        outcomeReason: null,
        adminForceReason: null,
        isDemo: listing.isDemo || request.isDemo,
        createdAt: nowIso,
        completedAt: null,
        updatedAt: nowIso,
      };
      db.handovers.unshift(handover);

      store.addNotification(db, {
        tenantId,
        userId: request.requesterId,
        eventKey: `req-accepted:${request.id}`,
        type: 'handover',
        title: 'Request accepted — Plan campus handover',
        body: `${student.fullName} accepted your request for ${listing.title}. Coordinate pickup at ${handover.campusLocation}.`,
        linkTab: 'my-requests',
        linkId: handover.id,
      });

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: student.id,
        actorName: student.fullName,
        actorRole: 'student',
        action: 'REQUEST_ACCEPTED',
        targetType: 'request',
        targetId: request.id,
        previousState: 'Pending',
        newState: 'Accepted',
        reason: `Accepted buyer ${request.requesterName}; closed ${competing.length} competing requests.`,
      });

      store.trackEvent(
        db,
        'request_accepted',
        student.id,
        { request_id: request.id, target_id: listing.id },
        listing.isDemo,
        tenantId
      );

      return { status: 200, request, handover, closedCount: competing.length } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      request: result.request,
      handover: result.handover,
      closedCount: result.closedCount,
    });
  });

  // Handovers: Update plan, Dual Confirm, Outcome (Cancel/Fail/NoShow)
  router.patch('/handovers/:id', async (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const tenantId = student.tenantId;
    const result = await store.mutate((db) => {
      const ho = db.handovers.find((h) => h.id === req.params.id && h.tenantId === tenantId);
      if (!ho) return { status: 404, error: 'Handover not found.' } as const;
      if (ho.buyerId !== student.id && ho.sellerId !== student.id) {
        return { status: 403, error: 'Only accepted handover participants can update details.' } as const;
      }
      if (['Completed', 'Cancelled', 'Failed', 'NoShow'].includes(ho.status)) {
        return { status: 409, error: 'Closed handovers cannot be modified.' } as const;
      }

      if (typeof req.body?.campusLocation === 'string' && db.institute.campusZones.includes(req.body.campusLocation)) {
        ho.campusLocation = req.body.campusLocation;
      }
      if (typeof req.body?.plannedWindow === 'string' && req.body.plannedWindow.trim().length > 0) {
        ho.plannedWindow = sanitizeString(req.body.plannedWindow, 100);
      }
      if (typeof req.body?.notes === 'string') {
        ho.notes = sanitizeString(req.body.notes, 400);
      }
      ho.updatedAt = new Date().toISOString();
      return { status: 200, handover: ho } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ handover: result.handover });
  });

  router.post('/handovers/:id/confirm', async (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const tenantId = student.tenantId;
    const result = await store.mutate((db) => {
      const ho = db.handovers.find((h) => h.id === req.params.id && h.tenantId === tenantId);
      if (!ho) return { status: 404, error: 'Handover not found.' } as const;

      const isBuyer = ho.buyerId === student.id;
      const isSeller = ho.sellerId === student.id;
      if (!isBuyer && !isSeller) {
        return { status: 403, error: 'Only the accepted buyer or seller can confirm this handover.' } as const;
      }
      if (['Cancelled', 'Failed', 'NoShow'].includes(ho.status)) {
        return { status: 409, error: `Handover was marked ${ho.status} and cannot be confirmed.` } as const;
      }

      const nowIso = new Date().toISOString();
      const prevStatus = ho.status;

      if (isBuyer && !ho.buyerConfirmedAt) {
        ho.buyerConfirmedAt = nowIso;
      }
      if (isSeller && !ho.sellerConfirmedAt) {
        ho.sellerConfirmedAt = nowIso;
      }

      if (ho.buyerConfirmedAt && ho.sellerConfirmedAt) {
        ho.status = 'Completed';
        ho.completedAt = ho.completedAt || nowIso;
        const listing = db.listings.find((l) => l.id === ho.listingId && l.tenantId === tenantId);
        if (listing) {
          listing.availability = 'Completed';
          listing.updatedAt = nowIso;
        }
        store.addNotification(db, {
          tenantId,
          userId: ho.buyerId,
          eventKey: `ho-completed:${ho.id}`,
          type: 'handover',
          title: 'Handover dual-confirmed',
          body: `Both parties confirmed ${ho.listingTitle}. You can now submit a review.`,
          linkTab: 'my-requests',
          linkId: ho.id,
        });
        store.addNotification(db, {
          tenantId,
          userId: ho.sellerId,
          eventKey: `ho-completed:${ho.id}`,
          type: 'handover',
          title: 'Handover dual-confirmed',
          body: `Both parties confirmed ${ho.listingTitle}. You can now submit a review.`,
          linkTab: 'my-requests',
          linkId: ho.id,
        });
        store.trackEvent(db, 'handover_completed', student.id, { handover_id: ho.id }, ho.isDemo, tenantId);
      } else if (ho.buyerConfirmedAt) {
        ho.status = 'AwaitingSeller';
        store.addNotification(db, {
          tenantId,
          userId: ho.sellerId,
          eventKey: `ho-buyer-confirm:${ho.id}`,
          type: 'handover',
          title: 'Buyer confirmed handover',
          body: `${ho.buyerName} confirmed handover for ${ho.listingTitle}. Please confirm to complete.`,
          linkTab: 'my-requests',
          linkId: ho.id,
        });
      } else if (ho.sellerConfirmedAt) {
        ho.status = 'AwaitingBuyer';
        store.addNotification(db, {
          tenantId,
          userId: ho.buyerId,
          eventKey: `ho-seller-confirm:${ho.id}`,
          type: 'handover',
          title: 'Seller confirmed handover',
          body: `${ho.sellerName} confirmed handover for ${ho.listingTitle}. Please confirm to complete.`,
          linkTab: 'my-requests',
          linkId: ho.id,
        });
      }

      ho.updatedAt = nowIso;

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: student.id,
        actorName: student.fullName,
        actorRole: 'student',
        action: 'HANDOVER_PARTY_CONFIRMED',
        targetType: 'handover',
        targetId: ho.id,
        previousState: prevStatus,
        newState: ho.status,
      });
      store.trackEvent(
        db,
        'handover_confirmed_by_party',
        student.id,
        { handover_id: ho.id, party_role: isBuyer ? 'buyer' : 'seller' },
        ho.isDemo,
        tenantId
      );

      return { status: 200, handover: ho } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ handover: result.handover });
  });

  router.post('/handovers/:id/outcome', async (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const tenantId = student.tenantId;
    const outcome = req.body?.outcome as HandoverStatus;
    const reason = sanitizeString(req.body?.reason, 300);

    if (!['Cancelled', 'Failed', 'NoShow'].includes(outcome)) {
      res.status(400).json({ error: 'Invalid handover outcome.' });
      return;
    }
    if (reason.length < 4) {
      res.status(400).json({ error: 'Please provide a brief reason (at least 4 characters).' });
      return;
    }

    const result = await store.mutate((db) => {
      const ho = db.handovers.find((h) => h.id === req.params.id && h.tenantId === tenantId);
      if (!ho) return { status: 404, error: 'Handover not found.' } as const;
      if (ho.buyerId !== student.id && ho.sellerId !== student.id) {
        return { status: 403, error: 'Only handover participants can report an outcome.' } as const;
      }
      if (ho.status === 'Completed') {
        return { status: 409, error: 'Completed handovers cannot be cancelled.' } as const;
      }

      const prev = ho.status;
      ho.status = outcome;
      ho.outcomeReason = reason;
      ho.updatedAt = new Date().toISOString();

      const listing = db.listings.find((l) => l.id === ho.listingId && l.tenantId === tenantId);
      if (listing && listing.availability === 'Committed') {
        listing.availability = 'Closed';
        listing.updatedAt = ho.updatedAt;
      }

      const otherUserId = ho.buyerId === student.id ? ho.sellerId : ho.buyerId;
      store.addNotification(db, {
        tenantId,
        userId: otherUserId,
        eventKey: `ho-outcome:${ho.id}:${outcome}`,
        type: 'handover',
        title: `Handover marked ${outcome}`,
        body: `${student.fullName} marked handover for ${ho.listingTitle} as ${outcome}: ${reason}`,
        linkTab: 'my-requests',
        linkId: ho.id,
      });

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: student.id,
        actorName: student.fullName,
        actorRole: 'student',
        action: `HANDOVER_${outcome.toUpperCase()}`,
        targetType: 'handover',
        targetId: ho.id,
        previousState: prev,
        newState: outcome,
        reason,
      });

      return { status: 200, handover: ho } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ handover: result.handover });
  });

  // Reviews (strictly gated by dual-confirmed completion)
  router.post('/reviews', async (req: AuthedRequest, res) => {
    const student = requireVerifiedStudent(req, res);
    if (!student) return;

    const handoverId = sanitizeString(req.body?.handoverId, 50);
    const rating = Number(req.body?.rating);
    const comment = sanitizeString(req.body?.comment, 500);

    if (!handoverId || Number.isNaN(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Valid handover and rating (1–5) are required.' });
      return;
    }
    if (comment.length < 3) {
      res.status(400).json({ error: 'Please include a short review note.' });
      return;
    }

    const tenantId = student.tenantId;
    const result = await store.mutate((db) => {
      const ho = db.handovers.find((h) => h.id === handoverId && h.tenantId === tenantId);
      if (!ho) return { status: 404, error: 'Handover not found.' } as const;
      if (ho.buyerId !== student.id && ho.sellerId !== student.id) {
        return { status: 403, error: 'Only handover participants can submit a review.' } as const;
      }
      if (ho.status !== 'Completed') {
        return {
          status: 403,
          error: 'Reviews unlock only after both buyer and seller confirm handover completion.',
        } as const;
      }

      const duplicate = db.reviews.some(
        (r) => r.tenantId === tenantId && r.handoverId === ho.id && r.reviewerId === student.id
      );
      if (duplicate) {
        return { status: 409, error: 'You have already reviewed this handover.' } as const;
      }

      const isBuyer = ho.buyerId === student.id;
      const targetUserId = isBuyer ? ho.sellerId : ho.buyerId;
      const targetUserName = isBuyer ? ho.sellerName : ho.buyerName;

      const review = {
        id: `rev-${crypto.randomUUID().slice(0, 8)}`,
        tenantId,
        handoverId: ho.id,
        listingId: ho.listingId,
        listingTitle: ho.listingTitle,
        reviewerId: student.id,
        reviewerName: student.fullName,
        targetUserId,
        targetUserName,
        rating: Math.round(rating),
        comment,
        isHidden: false,
        moderationReason: null,
        moderatedBy: null,
        isDemo: ho.isDemo,
        createdAt: new Date().toISOString(),
      };

      db.reviews.unshift(review);
      store.addNotification(db, {
        tenantId,
        userId: targetUserId,
        eventKey: `rev-created:${review.id}`,
        type: 'review',
        title: 'New handover review',
        body: `${student.fullName} left a ${review.rating}★ review for ${ho.listingTitle}.`,
        linkTab: 'dashboard',
        linkId: review.id,
      });
      store.trackEvent(
        db,
        'review_submitted',
        student.id,
        { review_id: review.id, handover_id: ho.id },
        ho.isDemo,
        tenantId
      );

      return { status: 201, review } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ review: result.review });
  });

  // Student Dashboard & Notifications
  router.get('/dashboard', async (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth || auth.role !== 'student' || !auth.user) {
      if (auth) res.status(403).json({ error: 'Student account required.' });
      return;
    }

    await store.processOutboxBatch();
    const t = store.forTenant(store.getSnapshot(), auth.tenantId);
    const uid = auth.uid;
    const myListings = t.listings.filter((l) => l.ownerId === uid);
    const favIds = new Set(t.favorites.filter((f) => f.userId === uid).map((f) => f.listingId));
    const favorites = t.listings.filter(
      (l) => favIds.has(l.id) && l.moderationStatus === 'Approved'
    );
    const sentRequests = t.requests.filter((r) => r.requesterId === uid);
    const receivedRequests = t.requests.filter((r) => r.sellerId === uid);
    const handovers = t.handovers.filter((h) => h.buyerId === uid || h.sellerId === uid);
    const notifications = t.notifications.filter((n) => n.userId === uid);
    const reviews = t.reviews.filter(
      (r) => !r.isHidden && (r.targetUserId === uid || r.reviewerId === uid)
    );
    const myReviewsGivenIds = t.reviews
      .filter((r) => r.reviewerId === uid)
      .map((r) => r.handoverId);

    res.json({
      user: store.toPublicUser(auth.user),
      myListings,
      favorites,
      sentRequests,
      receivedRequests,
      handovers,
      notifications,
      reviews,
      myReviewsGivenIds,
    });
  });

  router.post('/notifications/read-all', async (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth || auth.role !== 'student') {
      if (auth) res.status(403).json({ error: 'Student account required.' });
      return;
    }
    await store.processOutboxBatch();
    await store.mutate((db) => {
      for (const n of db.notifications) {
        if (n.tenantId === auth.tenantId && n.userId === auth.uid) n.isRead = true;
      }
    });
    res.json({ ok: true });
  });

  router.post('/notifications/:id/read', async (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth || auth.role !== 'student') {
      if (auth) res.status(403).json({ error: 'Student account required.' });
      return;
    }
    await store.processOutboxBatch();
    await store.mutate((db) => {
      const n = db.notifications.find(
        (item) => item.tenantId === auth.tenantId && item.id === req.params.id && item.userId === auth.uid
      );
      if (n) n.isRead = true;
    });
    res.json({ ok: true });
  });

  // Reports (Content/Conduct)
  router.post('/reports', rateLimitMiddleware(15), async (req: AuthedRequest, res) => {
    const auth = requireAuth(req, res);
    if (!auth || auth.role !== 'student' || !auth.user) {
      if (auth) res.status(403).json({ error: 'Signed-in student required to report.' });
      return;
    }
    if (auth.user.isBlocked) {
      res.status(403).json({ error: 'Blocked accounts cannot submit reports.' });
      return;
    }

    const targetType = req.body?.targetType as 'listing' | 'user' | 'review';
    const targetId = sanitizeString(req.body?.targetId, 50);
    const reasonCategory = sanitizeString(req.body?.reasonCategory, 80);
    const details = sanitizeString(req.body?.details, 500);

    if (!['listing', 'user', 'review'].includes(targetType) || !targetId || reasonCategory.length < 2) {
      res.status(400).json({ error: 'Target and reason category are required.' });
      return;
    }

    const tenantId = auth.tenantId;
    const created = await store.mutate((db) => {
      const t = store.forTenant(db, tenantId);
      let targetLabel = targetId;
      if (targetType === 'listing') {
        const l = t.listings.find((item) => item.id === targetId);
        if (l) targetLabel = `${l.title} (${l.code})`;
      } else if (targetType === 'user') {
        const u = t.users.find((item) => item.id === targetId);
        if (u) targetLabel = u.fullName;
      }

      const report = {
        id: `rep-${crypto.randomUUID().slice(0, 8)}`,
        tenantId,
        targetType,
        targetId,
        targetLabel,
        reporterId: auth.uid,
        reporterName: auth.user!.fullName,
        reasonCategory,
        details,
        status: 'Open' as const,
        resolutionNote: null,
        resolvedBy: null,
        resolvedAt: null,
        isDemo: auth.user!.isDemo,
        createdAt: new Date().toISOString(),
      };
      db.reports.unshift(report);
      store.trackEvent(
        db,
        'report_submitted',
        auth.uid,
        { report_id: report.id, target_type: targetType, category: reasonCategory },
        auth.user!.isDemo,
        tenantId
      );
      return report;
    });

    res.status(201).json({ report: created });
  });

  // ============================================================================
  // ADMIN CONSOLE ROUTES (strictly Admin role + tenant-scoped server-side)
  // ============================================================================

  router.get('/admin/overview', async (req: AuthedRequest, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    await store.processOutboxBatch();
    const includeDemo = req.query.includeDemo !== 'false';
    const tenantId = admin.tenantId;
    const t = store.forTenant(store.getSnapshot(), tenantId);

    const scopedVerifications = includeDemo
      ? t.verifications
      : t.verifications.filter((v) => !v.isDemo);
    const scopedListings = includeDemo ? t.listings : t.listings.filter((l) => !l.isDemo);
    const scopedUsers = includeDemo ? t.users : t.users.filter((u) => !u.isDemo);
    const scopedReports = includeDemo ? t.reports : t.reports.filter((r) => !r.isDemo);
    const scopedHandovers = includeDemo ? t.handovers : t.handovers.filter((h) => !h.isDemo);
    const scopedRequests = includeDemo ? t.requests : t.requests.filter((r) => !r.isDemo);

    const pendingVers = scopedVerifications.filter((v) => v.status === 'Pending');
    const oldestVer = pendingVers.reduce<number | null>((oldest, v) => {
      const ageHrs = Math.max(0, Math.round((Date.now() - Date.parse(v.submittedAt)) / 3600_000));
      return oldest === null ? ageHrs : Math.max(oldest, ageHrs);
    }, null);

    const pendingListings = scopedListings.filter((l) => l.moderationStatus === 'Pending');
    const acceptedReqs = scopedRequests.filter((r) => r.status === 'Accepted').length;
    const eligibleHandovers = scopedHandovers.filter(
      (h) => !['Cancelled', 'Failed', 'NoShow'].includes(h.status)
    );
    const dualConfirmed = scopedHandovers.filter((h) => h.status === 'Completed').length;

    const stats: AdminStats = {
      tenantId,
      includeDemo,
      pendingVerifications: pendingVers.length,
      oldestVerificationHours: oldestVer,
      pendingListings: pendingListings.length,
      pendingSingleListings: pendingListings.filter((l) => l.format === 'single').length,
      pendingBundles: pendingListings.filter((l) => l.format === 'bundle').length,
      openReports: scopedReports.filter((r) => r.status === 'Open').length,
      dualConfirmedHandovers: dualConfirmed,
      totalApprovedListings: scopedListings.filter(
        (l) => l.moderationStatus === 'Approved' && l.availability === 'Open'
      ).length,
      totalVerifiedStudents: scopedUsers.filter(
        (u) => u.verificationStatus === 'Verified' && !u.isBlocked
      ).length,
      totalRequests: scopedRequests.length,
      requestAcceptanceRate:
        scopedRequests.length > 0 ? Math.round((acceptedReqs / scopedRequests.length) * 100) : 0,
      dualConfirmationRate:
        eligibleHandovers.length > 0
          ? Math.round((dualConfirmed / eligibleHandovers.length) * 100)
          : 0,
      clearanceApprovedCount: scopedListings.filter(
        (l) => l.moderationStatus === 'Approved' && l.isClearance && l.availability === 'Open'
      ).length,
      outboxPendingCount: t.outbox.filter((o) => o.status === 'Pending').length,
      outboxDeadLetterCount: t.outbox.filter((o) => o.status === 'DeadLetter').length,
    };

    res.json({
      stats,
      verifications: t.verifications.map(({ idImageFilename: _omit, ...rest }) => rest),
      listings: t.listings,
      students: t.users.map((u) => store.toPublicUser(u)),
      reports: t.reports,
      handovers: t.handovers,
      reviews: t.reviews,
      categories: t.categories,
      auditLogs: t.auditLogs.slice(0, 100),
    });
  });

  // Issue short-lived (120s) signed access link for private ID evidence (Admin only, audited)
  router.post('/admin/verifications/:id/evidence-link', async (req: AuthedRequest, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    const t = store.forTenant(store.getSnapshot(), admin.tenantId);
    const ver = t.verifications.find((v) => v.id === req.params.id);
    if (!ver || !ver.idImageFilename) {
      res.status(404).json({ error: 'ID evidence not found.' });
      return;
    }

    const signed = signEvidenceAccessToken(ver.id, admin.uid, admin.tenantId);
    await store.mutate((d) => {
      store.addAudit(d, {
        tenantId: admin.tenantId,
        requestId: req.requestId,
        actorId: admin.uid,
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: 'ISSUED_ID_EVIDENCE_LINK',
        targetType: 'verification',
        targetId: ver.id,
        reason: `Short-lived signed evidence access link generated for ${ver.studentName}`,
      });
    });

    res.json({
      url: `/api/admin/verifications/${ver.id}/evidence?sig=${encodeURIComponent(signed.token)}`,
      expiresAt: signed.expiresAt,
    });
  });

  // Private ID Evidence Inspection (Admin Bearer auth OR short-lived ?sig= token, audited)
  router.get('/admin/verifications/:id/evidence', async (req: AuthedRequest, res) => {
    const tenantId = getReqTenantId(req);
    const sigToken = typeof req.query.sig === 'string' ? req.query.sig : '';
    let actorId = '';

    if (sigToken) {
      const verified = verifyEvidenceAccessToken(sigToken, req.params.id, tenantId);
      if (!verified) {
        res.status(401).json({ error: 'Invalid or expired evidence access signature.' });
        return;
      }
      actorId = verified.actorId;
    } else {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      actorId = admin.uid;
    }

    const t = store.forTenant(store.getSnapshot(), tenantId);
    const ver = t.verifications.find((v) => v.id === req.params.id);
    if (!ver || !ver.idImageFilename) {
      res.status(404).json({ error: 'ID evidence not found.' });
      return;
    }

    const filePath = safeResolveInside(PRIVATE_IDS_DIR, ver.idImageFilename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Private ID file missing.' });
      return;
    }

    await store.mutate((d) => {
      store.addAudit(d, {
        tenantId,
        requestId: req.requestId,
        actorId,
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: 'VIEWED_ID_EVIDENCE',
        targetType: 'verification',
        targetId: ver.id,
        reason: `Admin inspected private ID image for ${ver.studentName}`,
      });
    });

    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(filePath);
  });

  // Admin: Approve or Reject Student Verification
  router.post('/admin/verifications/:id/decision', async (req: AuthedRequest, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    const decision = req.body?.decision as 'Verified' | 'Rejected';
    const reason = sanitizeString(req.body?.reason, 300);

    if (!['Verified', 'Rejected'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be Verified or Rejected.' });
      return;
    }
    if (decision === 'Rejected' && reason.length < 4) {
      res.status(400).json({ error: 'Rejection requires a clear reason for the student.' });
      return;
    }

    const tenantId = admin.tenantId;
    const result = await store.mutate((db) => {
      const ver = db.verifications.find((v) => v.id === req.params.id && v.tenantId === tenantId);
      if (!ver) return { status: 404, error: 'Verification submission not found.' } as const;
      const user = db.users.find((u) => u.id === ver.userId && u.tenantId === tenantId);
      if (!user) return { status: 404, error: 'Student account not found.' } as const;

      const prev = ver.status;
      const nowIso = new Date().toISOString();
      ver.status = decision;
      ver.reviewedAt = nowIso;
      ver.reviewedBy = 'Admin Operator';
      ver.rejectionReason = decision === 'Rejected' ? reason : null;

      user.verificationStatus = decision;

      store.addNotification(db, {
        tenantId,
        userId: user.id,
        eventKey: `ver-decision:${ver.id}:${decision}`,
        type: 'verification',
        title: decision === 'Verified' ? 'Student ID Verified' : 'Verification Rejected',
        body:
          decision === 'Verified'
            ? user.isBlocked
              ? 'Your student ID was verified, but your account remains blocked.'
              : 'Your MET IOM ID was verified. You can now post listings and submit requests.'
            : `Your verification was rejected: ${reason}`,
        linkTab: 'auth',
        linkId: ver.id,
      });

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: admin.uid,
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: `VERIFICATION_${decision.toUpperCase()}`,
        targetType: 'verification',
        targetId: ver.id,
        previousState: prev,
        newState: decision,
        reason: reason || 'College ID verified against enrolment details.',
      });

      store.trackEvent(
        db,
        'verification_decided',
        admin.uid,
        { submission_id: ver.id, decision },
        ver.isDemo,
        tenantId
      );

      return { status: 200, verification: ver, user: store.toPublicUser(user) } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // Admin: Approve / Reject / Remove Listing or Bundle
  router.post('/admin/listings/:id/decision', async (req: AuthedRequest, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    const decision = req.body?.decision as 'Approved' | 'Rejected' | 'Removed';
    const reason = sanitizeString(req.body?.reason, 300);

    if (!['Approved', 'Rejected', 'Removed'].includes(decision)) {
      res.status(400).json({ error: 'Invalid moderation decision.' });
      return;
    }
    if ((decision === 'Rejected' || decision === 'Removed') && reason.length < 4) {
      res.status(400).json({ error: 'Rejection or removal requires an auditable reason.' });
      return;
    }

    const tenantId = admin.tenantId;
    const result = await store.mutate((db) => {
      const listing = db.listings.find((l) => l.id === req.params.id && l.tenantId === tenantId);
      if (!listing) return { status: 404, error: 'Listing not found.' } as const;

      const prev = listing.moderationStatus;
      const nowIso = new Date().toISOString();
      listing.moderationStatus = decision;
      listing.moderationReason = reason || 'Approved for MET IOM campus discovery.';
      listing.moderatedBy = 'Admin Operator';
      listing.moderatedAt = nowIso;
      listing.updatedAt = nowIso;
      if (decision === 'Approved') {
        listing.approvedAt = nowIso;
      }

      store.addNotification(db, {
        tenantId,
        userId: listing.ownerId,
        eventKey: `lst-decision:${listing.id}:${decision}:${nowIso.slice(0, 16)}`,
        type: 'moderation',
        title: `Listing ${decision}`,
        body:
          decision === 'Approved'
            ? `Your listing "${listing.title}" is now approved and live in Browse.`
            : `Your listing "${listing.title}" was marked ${decision}: ${reason}`,
        linkTab: 'dashboard',
        linkId: listing.id,
      });

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: admin.uid,
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: `LISTING_${decision.toUpperCase()}`,
        targetType: 'listing',
        targetId: listing.id,
        previousState: prev,
        newState: decision,
        reason: listing.moderationReason,
      });

      if (decision === 'Approved') {
        store.trackEvent(db, 'listing_approved', admin.uid, { listing_id: listing.id }, listing.isDemo, tenantId);
      }

      return { status: 200, listing } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ listing: result.listing });
  });

  // Admin: Block / Unblock Student
  router.post('/admin/students/:id/block', async (req: AuthedRequest, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    const isBlocked = Boolean(req.body?.isBlocked);
    const reason = sanitizeString(req.body?.reason, 300);
    if (reason.length < 4) {
      res.status(400).json({ error: 'An auditable reason is required to block or unblock a student.' });
      return;
    }

    const tenantId = admin.tenantId;
    const result = await store.mutate((db) => {
      const user = db.users.find((u) => u.id === req.params.id && u.role === 'student' && u.tenantId === tenantId);
      if (!user) return { status: 404, error: 'Student not found.' } as const;

      const prev = user.isBlocked ? 'Blocked' : 'Active';
      user.isBlocked = isBlocked;
      user.blockReason = isBlocked ? reason : null;

      store.addNotification(db, {
        tenantId,
        userId: user.id,
        eventKey: `usr-block:${user.id}:${isBlocked}:${Date.now()}`,
        type: 'system',
        title: isBlocked ? 'Account restricted' : 'Account access restored',
        body: isBlocked
          ? `Your ReLoop privileges were restricted: ${reason}`
          : `Your ReLoop access was restored by administration: ${reason}`,
        linkTab: 'dashboard',
      });

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: admin.uid,
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: isBlocked ? 'STUDENT_BLOCKED' : 'STUDENT_UNBLOCKED',
        targetType: 'user',
        targetId: user.id,
        previousState: prev,
        newState: isBlocked ? 'Blocked' : 'Active',
        reason,
      });

      return { status: 200, user: store.toPublicUser(user) } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ student: result.user });
  });

  // Admin: Resolve or Dismiss Report
  router.post('/admin/reports/:id/resolve', async (req: AuthedRequest, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    const status = req.body?.status as 'Resolved' | 'Dismissed';
    const resolutionNote = sanitizeString(req.body?.resolutionNote, 300);
    const removeTargetListing = Boolean(req.body?.removeTargetListing);

    if (!['Resolved', 'Dismissed'].includes(status) || resolutionNote.length < 4) {
      res.status(400).json({ error: 'Status (Resolved/Dismissed) and resolution note are required.' });
      return;
    }

    const tenantId = admin.tenantId;
    const result = await store.mutate((db) => {
      const report = db.reports.find((r) => r.id === req.params.id && r.tenantId === tenantId);
      if (!report) return { status: 404, error: 'Report not found.' } as const;

      const prev = report.status;
      report.status = status;
      report.resolutionNote = resolutionNote;
      report.resolvedBy = 'Admin Operator';
      report.resolvedAt = new Date().toISOString();

      if (removeTargetListing && report.targetType === 'listing') {
        const listing = db.listings.find((l) => l.id === report.targetId && l.tenantId === tenantId);
        if (listing) {
          listing.moderationStatus = 'Removed';
          listing.moderationReason = `Removed via report ${report.id}: ${resolutionNote}`;
        }
      }

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: admin.uid,
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: `REPORT_${status.toUpperCase()}`,
        targetType: 'report',
        targetId: report.id,
        previousState: prev,
        newState: status,
        reason: resolutionNote,
      });

      return { status: 200, report } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ report: result.report });
  });

  // Admin: Handover Force-Action (Force Complete or Re-open listing)
  router.post('/admin/handovers/:id/force-action', async (req: AuthedRequest, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    const action = req.body?.action as 'force_complete' | 'reopen_listing';
    const reason = sanitizeString(req.body?.reason, 300);

    if (!['force_complete', 'reopen_listing'].includes(action) || reason.length < 5) {
      res.status(400).json({ error: 'Force-action and documented reason (min 5 chars) are required.' });
      return;
    }

    const tenantId = admin.tenantId;
    const result = await store.mutate((db) => {
      const ho = db.handovers.find((h) => h.id === req.params.id && h.tenantId === tenantId);
      if (!ho) return { status: 404, error: 'Handover not found.' } as const;

      const prev = ho.status;
      const nowIso = new Date().toISOString();

      if (action === 'force_complete') {
        ho.status = 'Completed';
        ho.completedAt = ho.completedAt || nowIso;
        ho.buyerConfirmedAt = ho.buyerConfirmedAt || nowIso;
        ho.sellerConfirmedAt = ho.sellerConfirmedAt || nowIso;
        ho.adminForceReason = reason;
        const listing = db.listings.find((l) => l.id === ho.listingId && l.tenantId === tenantId);
        if (listing) listing.availability = 'Completed';
      } else {
        ho.status = 'Cancelled';
        ho.outcomeReason = `Admin reopened listing: ${reason}`;
        ho.adminForceReason = reason;
        const listing = db.listings.find((l) => l.id === ho.listingId && l.tenantId === tenantId);
        if (listing) {
          listing.availability = 'Open';
          listing.acceptedRequestId = null;
        }
        const reqObj = db.requests.find((r) => r.id === ho.requestId && r.tenantId === tenantId);
        if (reqObj) reqObj.status = 'Cancelled';
      }
      ho.updatedAt = nowIso;

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: admin.uid,
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: `ADMIN_HANDOVER_${action.toUpperCase()}`,
        targetType: 'handover',
        targetId: ho.id,
        previousState: prev,
        newState: ho.status,
        reason,
      });

      return { status: 200, handover: ho } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ handover: result.handover });
  });

  // Admin: Review Moderation (hide/restore without erasing audit history)
  router.post('/admin/reviews/:id/moderate', async (req: AuthedRequest, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    const isHidden = Boolean(req.body?.isHidden);
    const reason = sanitizeString(req.body?.reason, 300);
    if (reason.length < 4) {
      res.status(400).json({ error: 'Moderation reason is required.' });
      return;
    }

    const tenantId = admin.tenantId;
    const result = await store.mutate((db) => {
      const review = db.reviews.find((r) => r.id === req.params.id && r.tenantId === tenantId);
      if (!review) return { status: 404, error: 'Review not found.' } as const;

      const prev = review.isHidden ? 'Hidden' : 'Visible';
      review.isHidden = isHidden;
      review.moderationReason = reason;
      review.moderatedBy = 'Admin Operator';

      store.addAudit(db, {
        tenantId,
        requestId: req.requestId,
        actorId: admin.uid,
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: isHidden ? 'REVIEW_HIDDEN' : 'REVIEW_RESTORED',
        targetType: 'review',
        targetId: review.id,
        previousState: prev,
        newState: isHidden ? 'Hidden' : 'Visible',
        reason,
      });

      return { status: 200, review } as const;
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ review: result.review });
  });

  // Admin: Category Management
  router.post('/admin/categories', async (req: AuthedRequest, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    const name = sanitizeString(req.body?.name, 50);
    if (name.length < 2) {
      res.status(400).json({ error: 'Category name must be at least 2 characters.' });
      return;
    }

    const result = await store.mutate((db) => {
      if (db.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
        return { error: 'Category already exists.' } as const;
      }
      const cat = {
        id: `cat-${crypto.randomUUID().slice(0, 6)}`,
        tenantId: admin.tenantId,
        name,
        slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      db.categories.push(cat);
      store.addAudit(db, {
        tenantId: admin.tenantId,
        requestId: req.requestId,
        actorId: admin.uid,
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: 'CATEGORY_CREATED',
        targetType: 'category',
        targetId: cat.id,
        newState: cat.name,
      });
      return { category: cat } as const;
    });

    if ('error' in result) {
      res.status(409).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  router.patch('/admin/categories/:id', async (req: AuthedRequest, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;

    const result = await store.mutate((db) => {
      const cat = db.categories.find((c) => c.id === req.params.id && c.tenantId === admin.tenantId);
      if (!cat) return { error: 'Category not found.' } as const;
      const prev = cat.isActive ? 'Active' : 'Inactive';
      if (typeof req.body?.isActive === 'boolean') {
        cat.isActive = req.body.isActive;
      }
      if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
        cat.name = sanitizeString(req.body.name, 50);
      }
      store.addAudit(db, {
        tenantId: admin.tenantId,
        requestId: req.requestId,
        actorId: admin.uid,
        actorName: 'Admin Operator',
        actorRole: 'admin',
        action: 'CATEGORY_UPDATED',
        targetType: 'category',
        targetId: cat.id,
        previousState: prev,
        newState: cat.isActive ? 'Active' : 'Inactive',
      });
      return { category: cat } as const;
    });

    if ('error' in result) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  return router;
}
