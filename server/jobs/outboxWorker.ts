import { logger } from '../config/logger.ts';
import { getRepository } from '../repositories/index.ts';

let workerTimer: ReturnType<typeof setInterval> | null = null;

export function scheduleOutboxDrain(tenantId?: string): void {
  setImmediate(() => {
    void drainOutboxNow(tenantId);
  });
}

export async function drainOutboxNow(tenantId?: string): Promise<number> {
  try {
    const repo = getRepository();
    return await repo.processOutboxBatch(tenantId);
  } catch (err) {
    logger.warn('outbox_drain_failed', {
      tenantId,
      error: err instanceof Error ? err.message : 'Unknown error',
    });
    return 0;
  }
}

export function startOutboxWorker(intervalMs = 15_000): void {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    void drainOutboxNow();
  }, intervalMs);
  if (typeof workerTimer.unref === 'function') {
    workerTimer.unref();
  }
}

export function stopOutboxWorker(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}
