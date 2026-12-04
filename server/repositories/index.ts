import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import { JsonReloopRepository } from './jsonStore.ts';
import { MongoReloopRepository } from './mongoStore.ts';
import type { IReloopRepository } from './types.ts';

let activeRepository: IReloopRepository | null = null;

export function createConfiguredRepository(): IReloopRepository {
  if (env.mongodbUri) {
    return new MongoReloopRepository({
      uri: env.mongodbUri,
      tenantId: env.activeTenantId,
    });
  }
  return new JsonReloopRepository({
    tenantId: env.activeTenantId,
  });
}

export async function initRepository(customRepo?: IReloopRepository): Promise<IReloopRepository> {
  const repo = customRepo || createConfiguredRepository();
  await repo.init();
  activeRepository = repo;
  logger.info('repository_initialized', {
    driver: repo.getDriver(),
    tenantId: env.activeTenantId,
  });
  return repo;
}

export function setRepository(repo: IReloopRepository): void {
  activeRepository = repo;
}

export function getRepository(): IReloopRepository {
  if (!activeRepository) {
    throw new Error('Repository has not been initialized. Call initRepository() first.');
  }
  return activeRepository;
}
