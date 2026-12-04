export type LogLevel = 'info' | 'warn' | 'error';

export interface LogPayload {
  ts?: string;
  level?: LogLevel;
  event: string;
  requestId?: string;
  tenantId?: string;
  [key: string]: unknown;
}

const REDACTED_KEYS = new Set([
  'password',
  'passwordHash',
  'adminCredentialHash',
  'token',
  'secret',
  'idCardImage',
  'authorization',
]);

function redactSensitive(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (REDACTED_KEYS.has(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = v;
    }
  }
  return out;
}

export const logger = {
  info(event: string, fields: Record<string, unknown> = {}): void {
    const entry = redactSensitive({
      ts: new Date().toISOString(),
      level: 'info',
      event,
      ...fields,
    });
    console.info(JSON.stringify(entry));
  },

  warn(event: string, fields: Record<string, unknown> = {}): void {
    const entry = redactSensitive({
      ts: new Date().toISOString(),
      level: 'warn',
      event,
      ...fields,
    });
    console.warn(JSON.stringify(entry));
  },

  error(event: string, fields: Record<string, unknown> = {}): void {
    const entry = redactSensitive({
      ts: new Date().toISOString(),
      level: 'error',
      event,
      ...fields,
    });
    console.error(JSON.stringify(entry));
  },
};
