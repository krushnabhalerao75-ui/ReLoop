import { env } from '../config/env.ts';
import { getRepository } from '../repositories/index.ts';

export async function getHealthStatus(tenantId: string) {
  const repo = getRepository();
  const [dbHealthy, outbox] = await Promise.all([
    repo.ping(),
    repo.getOutboxCounts(tenantId),
  ]);
  return {
    status: dbHealthy ? 'ok' : 'degraded',
    tenantId,
    dbDriver: repo.getDriver(),
    outboxPending: outbox.pending,
    outboxDeadLetter: outbox.deadLetter,
    timestamp: new Date().toISOString(),
  };
}

export async function getPublicConfig(tenantId: string) {
  const repo = getRepository();
  const [tenantConfig, categories] = await Promise.all([
    repo.getTenantConfig(tenantId),
    repo.listCategories(tenantId, true),
  ]);
  return {
    institute: {
      id: tenantConfig.id,
      name: tenantConfig.name,
      shortName: tenantConfig.shortName,
      campusZones: tenantConfig.campusZones,
    },
    tenantId,
    categories,
    adminClaimed: Boolean(tenantConfig.adminCredentialHash),
    hasEnvAdminPasscode: Boolean(env.adminPasscode),
  };
}
