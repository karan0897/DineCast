import { Router } from 'express';
import type { DbClient } from '../db/pool.js';
import type { MlClient } from '../services/mlClient.js';

export function createHealthRouter(db: DbClient, ml: MlClient): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    let dbHealthy = false;
    try {
      await db.query('SELECT 1');
      dbHealthy = true;
    } catch {
      dbHealthy = false;
    }

    const mlHealth = await ml.checkHealth();
    const breaker = ml.getBreakerState();

    res.status(dbHealthy ? 200 : 503).json({
      status: dbHealthy ? 'ok' : 'degraded',
      service: 'dinecast-backend',
      database: dbHealthy ? 'connected' : 'error',
      mlService: {
        reachable: mlHealth.reachable,
        status: mlHealth.status,
        circuitBreaker: breaker.state,
      },
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
