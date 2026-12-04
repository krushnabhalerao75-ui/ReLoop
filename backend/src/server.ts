import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createExpressApp } from './app.ts';
import { env } from './config/env.ts';
import { logger } from './config/logger.ts';
import { startOutboxWorker, stopOutboxWorker } from './jobs/outboxWorker.ts';
import { initRepository } from './repositories/index.ts';

async function startServer() {
  const repo = await initRepository();
  startOutboxWorker(15_000);

  const app = createExpressApp();

  if (env.nodeEnv === 'production') {
    const distDir = process.env.FRONTEND_DIST_DIR
      ? path.resolve(process.env.FRONTEND_DIST_DIR)
      : path.resolve(process.cwd(), '..', 'dist');
    const indexFile = path.join(distDir, 'index.html');
    if (fs.existsSync(indexFile)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(indexFile);
      });
    }
  }

  const server = app.listen(env.port, '0.0.0.0', () => {
    logger.info('backend_server_started', {
      port: env.port,
      nodeEnv: env.nodeEnv,
      tenantId: env.activeTenantId,
      dbDriver: repo.getDriver(),
    });
  });

  const shutdown = async () => {
    stopOutboxWorker();
    server.close(async () => {
      await repo.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

startServer().catch((err) => {
  logger.error('backend_server_start_failed', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
