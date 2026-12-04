import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.ts';
import { errorHandlerMiddleware, notFoundApiHandler } from './middlewares/errorHandler.ts';
import { requestContextMiddleware } from './middlewares/requestContext.ts';
import { createApiRouter } from './routes/index.ts';

export function createExpressApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use(
    helmet({
      contentSecurityPolicy: false, // Vite/Tailwind inline styles & Google Fonts in SPA
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'no-referrer' },
    })
  );

  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  if (env.corsOrigins.length > 0) {
    app.use(
      cors({
        origin: env.corsOrigins,
        credentials: false,
      })
    );
  } else if (env.nodeEnv !== 'production') {
    app.use(cors());
  }

  app.use(express.json({ limit: '8mb' }));
  app.use(requestContextMiddleware);

  app.use('/api', createApiRouter());
  app.use('/api', notFoundApiHandler);
  app.use(errorHandlerMiddleware);

  return app;
}
