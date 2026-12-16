import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  contentSecurityPolicy,
  crossOriginOpenerPolicy,
  crossOriginResourcePolicy,
  originAgentCluster,
  referrerPolicy,
  strictTransportSecurity,
  xContentTypeOptions,
  xDnsPrefetchControl,
  xDownloadOptions,
  xFrameOptions,
  xPermittedCrossDomainPolicies,
  xPoweredBy,
  xXssProtection,
} from 'helmet';
import { env } from './config/env.js';
import { getPool, type DbClient } from './db/pool.js';
import { createAdminRouter } from './routes/adminRoutes.js';
import { createAnalyticsRouter } from './routes/analyticsRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createFeedbackRouter } from './routes/feedbackRoutes.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createMenuRouter } from './routes/menuRoutes.js';
import { createMessRouter } from './routes/messRoutes.js';
import { mlClient, type MlClient } from './services/mlClient.js';

export function createApp(db: DbClient, ml: MlClient = mlClient) {
  const app = express();

  app.use(
    contentSecurityPolicy(),
    crossOriginOpenerPolicy(),
    crossOriginResourcePolicy(),
    originAgentCluster(),
    referrerPolicy(),
    strictTransportSecurity(),
    xContentTypeOptions(),
    xDnsPrefetchControl(),
    xDownloadOptions(),
    xFrameOptions(),
    xPermittedCrossDomainPolicies(),
    xPoweredBy(),
    xXssProtection()
  );
  app.use(
    cors({
      origin: env.corsOrigin.split(',').map((o) => o.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', createHealthRouter(db, ml));
  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/messes', createMessRouter(db));
  app.use('/api/menus', createMenuRouter(db));
  app.use('/api/feedbacks', createFeedbackRouter(db, ml));
  app.use('/api/analytics', createAnalyticsRouter(db, ml));
  app.use('/api/admin', createAdminRouter(db));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled backend error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

export default createApp(getPool());
