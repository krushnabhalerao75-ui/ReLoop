import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const DEFAULT_PILOT_TENANT_ID = 'met-iom';
const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');

export interface AppEnv {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  activeTenantId: string;
  mongodbUri: string | null;
  allowJsonStoreInProd: boolean;
  sessionSecret: string;
  adminPasscode: string | null;
  allowDemoAuth: boolean;
  corsOrigins: string[];
  appUrl: string | null;
}

function parseNodeEnv(raw: string | undefined): AppEnv['nodeEnv'] {
  if (raw === 'production') return 'production';
  if (raw === 'test') return 'test';
  return 'development';
}

export function resolveTrustedTenantId(raw = process.env.ACTIVE_TENANT_ID): string {
  const configured = raw?.trim();
  return configured && /^[a-z0-9-]{3,40}$/.test(configured) ? configured : DEFAULT_PILOT_TENANT_ID;
}

export function loadEnv(): AppEnv {
  const nodeEnv = parseNodeEnv(process.env.NODE_ENV);
  const portRaw = Number(process.env.PORT);
  const port = Number.isInteger(portRaw) && portRaw > 0 && portRaw < 65536 ? portRaw : 3000;
  const activeTenantId = resolveTrustedTenantId(process.env.ACTIVE_TENANT_ID);
  const mongodbUri = process.env.MONGODB_URI?.trim() || null;
  const allowJsonStoreInProd = process.env.ALLOW_JSON_STORE_IN_PROD === 'true';

  const configuredSecret = process.env.SESSION_SECRET?.trim() || '';
  if (nodeEnv === 'production' && configuredSecret.length < 32) {
    throw new Error('SESSION_SECRET must be set to at least 32 characters in production.');
  }
  if (nodeEnv === 'production' && !mongodbUri && !allowJsonStoreInProd) {
    throw new Error('MONGODB_URI is required in production (or set ALLOW_JSON_STORE_IN_PROD=true explicitly).');
  }
  if (nodeEnv !== 'production' && !configuredSecret) {
    // Ephemeral secret in dev/test prevents hardcoded fallback secrets
  }

  const sessionSecret = configuredSecret || EPHEMERAL_DEV_SECRET;
  const adminPasscode = process.env.ADMIN_PASSCODE?.trim() || null;
  const allowDemoAuth =
    process.env.ALLOW_DEMO_AUTH !== undefined
      ? process.env.ALLOW_DEMO_AUTH === 'true'
      : nodeEnv !== 'production';

  const appUrl = process.env.APP_URL?.trim() || null;
  const corsRaw = process.env.CORS_ORIGINS?.trim() || '';
  const corsOrigins = corsRaw
    ? corsRaw.split(',').map((s) => s.trim()).filter(Boolean)
    : appUrl
      ? [appUrl]
      : [];

  return {
    nodeEnv,
    port,
    activeTenantId,
    mongodbUri,
    allowJsonStoreInProd,
    sessionSecret,
    adminPasscode,
    allowDemoAuth,
    corsOrigins,
    appUrl,
  };
}

export const env: AppEnv = loadEnv();
