import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createExpressApp } from './server/app.ts';
import { env } from './server/config/env.ts';
import { logger } from './server/config/logger.ts';
import { startOutboxWorker, stopOutboxWorker } from './server/jobs/outboxWorker.ts';
import { initRepository } from './server/repositories/index.ts';

async function startServer() {
  const repo = await initRepository();
  startOutboxWorker(15_000);

  const app = createExpressApp();

  if (env.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = app.listen(env.port, '0.0.0.0', () => {
    logger.info('server_started', {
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
  logger.error('server_start_failed', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
