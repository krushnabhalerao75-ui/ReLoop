import crypto from 'node:crypto';
import { env } from '../config/env.ts';
import { drainOutboxNow } from '../jobs/outboxWorker.ts';
import type { AuthContext } from '../middlewares/requestContext.ts';
import { getRepository } from '../repositories/index.ts';
import type { StoredUser } from '../repositories/types.ts';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/appError.ts';
import {
  hashPassword,
  parseAndVerifySessionToken,
  sha256TimingSafeEqual,
  signSessionToken,
  verifyPassword,
} from '../utils/crypto.ts';
import { emitAnalytics, emitAudit, toPublicUser } from './shared.ts';

export async function listDemoAccounts(tenantId: string) {
  if (!env.allowDemoAuth) {
    return { accounts: [] };
  }
  const repo = getRepository();
  const demoStudents = await repo.listDemoStudents(tenantId);
  return {
    accounts: demoStudents.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      enrolmentNumber: u.enrolmentNumber,
      programBatch: u.programBatch,
      verificationStatus: u.verificationStatus,
      isBlocked: u.isBlocked,
    })),
  };
}

export async function registerStudent(
  tenantId: string,
  requestId: string,
  input: {
    fullName: string;
    enrolmentNumber: string;
    email: string;
    programBatch: string;
    password: string;
  }
) {
  const repo = getRepository();
  const [existingEmail, existingEnrolment, tenantConfig] = await Promise.all([
    repo.findUserByEmail(tenantId, input.email),
    repo.findUserByEnrolment(tenantId, input.enrolmentNumber),
    repo.getTenantConfig(tenantId),
  ]);

  if (existingEmail) {
    throw new ConflictError('An account with this email already exists.');
  }
  if (existingEnrolment) {
    throw new ConflictError('This enrolment number is already registered.');
  }

  const newUser: StoredUser = {
    id: `usr-${crypto.randomUUID().slice(0, 8)}`,
    tenantId,
    fullName: input.fullName,
    enrolmentNumber: input.enrolmentNumber,
    email: input.email,
    programBatch: input.programBatch,
    role: 'student',
    passwordHash: hashPassword(input.password),
    verificationStatus: 'Unsubmitted',
    isBlocked: false,
    blockReason: null,
    preferredSpot: tenantConfig.campusZones[0] || 'MET Canteen',
    bio: '',
    isDemo: false,
    createdAt: new Date().toISOString(),
  };

  const created = await repo.createUser(tenantId, newUser);

  await Promise.all([
    emitAudit({
      tenantId,
      requestId,
      actorId: created.id,
      actorName: created.fullName,
      actorRole: 'student',
      action: 'STUDENT_REGISTERED',
      targetType: 'user',
      targetId: created.id,
      newState: 'Unsubmitted',
    }),
    emitAnalytics(tenantId, 'registration_completed', created.id, { institute_id: tenantId }, false),
  ]);

  const token = signSessionToken(created.id, 'student', tenantId);
  return {
    token,
    user: await toPublicUser(created),
  };
}

export async function loginStudent(
  tenantId: string,
  requestId: string,
  input: { email: string; password: string }
) {
  const repo = getRepository();
  const user = await repo.findUserByEmail(tenantId, input.email);

  if (!user || user.role !== 'student' || user.isDemo || !verifyPassword(input.password, user.passwordHash)) {
    await emitAudit({
      tenantId,
      requestId,
      actorId: user?.id || 'anonymous',
      actorName: input.email,
      actorRole: 'student',
      action: 'AUTH_LOGIN_FAILED',
      targetType: 'user',
      targetId: user?.id || input.email,
      reason: 'Invalid credentials',
    });
    throw new UnauthorizedError('Invalid college email or password.');
  }

  const token = signSessionToken(user.id, 'student', tenantId);
  await emitAudit({
    tenantId,
    requestId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: 'student',
    action: 'AUTH_LOGIN',
    targetType: 'user',
    targetId: user.id,
  });

  return { token, user: await toPublicUser(user) };
}

export async function loginDemoStudent(tenantId: string, userId: string) {
  if (!env.allowDemoAuth) {
    throw new ForbiddenError('Demo authentication is disabled in this environment.');
  }
  const repo = getRepository();
  const user = await repo.findUserById(tenantId, userId);
  if (!user || !user.isDemo || user.role !== 'student') {
    throw new NotFoundError('Demo student profile not found.');
  }
  const token = signSessionToken(user.id, 'student', tenantId);
  return { token, user: await toPublicUser(user) };
}

export async function getAdminAuthStatus(tenantId: string) {
  const repo = getRepository();
  const config = await repo.getTenantConfig(tenantId);
  const hasEnvPasscode = Boolean(env.adminPasscode);
  const adminClaimed = Boolean(config.adminCredentialHash);
  return {
    tenantId,
    hasEnvPasscode,
    adminClaimed,
    needsClaim: !hasEnvPasscode && !adminClaimed,
  };
}

export async function claimAdminAccess(tenantId: string, requestId: string, password: string) {
  if (env.adminPasscode) {
    throw new ForbiddenError('Admin passcode is managed via environment configuration.');
  }
  const repo = getRepository();
  const hash = hashPassword(password);
  const claimed = await repo.setAdminCredentialHashIfUnset(tenantId, hash);
  if (!claimed) {
    throw new ConflictError('Admin access has already been claimed. Please sign in.');
  }

  await emitAudit({
    tenantId,
    requestId,
    actorId: 'admin',
    actorName: 'Admin Operator',
    actorRole: 'admin',
    action: 'ADMIN_CREDENTIAL_CLAIMED',
    targetType: 'system',
    targetId: 'admin',
    reason: 'First-run administrator password configured.',
  });

  const token = signSessionToken('admin', 'admin', tenantId);
  return {
    token,
    admin: { id: 'admin', fullName: 'MET IOM Admin Operator', role: 'admin' as const, tenantId },
  };
}

export async function loginAdmin(tenantId: string, requestId: string, password: string) {
  const repo = getRepository();
  const config = await repo.getTenantConfig(tenantId);

  let valid = false;
  if (env.adminPasscode) {
    valid = sha256TimingSafeEqual(password, env.adminPasscode);
  } else if (config.adminCredentialHash) {
    valid = verifyPassword(password, config.adminCredentialHash);
  } else {
    throw new ConflictError('Admin access is not set up yet. Claim admin password first.');
  }

  if (!valid) {
    await emitAudit({
      tenantId,
      requestId,
      actorId: 'admin',
      actorName: 'Admin Operator',
      actorRole: 'admin',
      action: 'ADMIN_LOGIN_FAILED',
      targetType: 'system',
      targetId: 'admin',
      reason: 'Incorrect administrator passcode',
    });
    throw new UnauthorizedError('Incorrect administrator passcode.');
  }

  await emitAudit({
    tenantId,
    requestId,
    actorId: 'admin',
    actorName: 'Admin Operator',
    actorRole: 'admin',
    action: 'ADMIN_LOGIN',
    targetType: 'system',
    targetId: 'admin',
  });

  const token = signSessionToken('admin', 'admin', tenantId);
  return {
    token,
    admin: { id: 'admin', fullName: 'MET IOM Admin Operator', role: 'admin' as const, tenantId },
  };
}

export async function logoutSession(tenantId: string, token: string | null): Promise<void> {
  if (!token) return;
  const payload = parseAndVerifySessionToken(token, tenantId);
  if (!payload) return;
  const repo = getRepository();
  await repo.revokeToken(payload.sid, payload.tenantId, new Date(payload.exp));
}

export async function getCurrentSessionSummary(tenantId: string, auth: AuthContext | undefined) {
  if (!auth) {
    return { authenticated: false, role: 'public' as const, user: null, unreadNotifications: 0 };
  }
  await drainOutboxNow(tenantId);
  if (auth.role === 'admin') {
    return {
      authenticated: true,
      role: 'admin' as const,
      user: { id: 'admin', fullName: 'MET IOM Admin Operator', role: 'admin' as const, tenantId },
      unreadNotifications: 0,
    };
  }
  const repo = getRepository();
  const [freshUser, unreadNotifications] = await Promise.all([
    repo.findUserById(tenantId, auth.uid),
    repo.countUnreadNotifications(tenantId, auth.uid),
  ]);
  const targetUser = freshUser || auth.user!;
  return {
    authenticated: true,
    role: 'student' as const,
    user: await toPublicUser(targetUser),
    unreadNotifications,
  };
}
