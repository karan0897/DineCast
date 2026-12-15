import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';

const createMessSchema = z.object({
  name: z.string().trim().min(2).max(120),
  location: z.string().trim().min(2).max(160),
});

interface MessRow {
  id: number;
  name: string;
  location: string;
  created_at: string;
}

export function createMessRouter(db: DbClient): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const result = await db.query<MessRow>(
        `SELECT id, name, location, created_at FROM messes ORDER BY id ASC`
      );
      res.json({ messes: result.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', authenticate, requireRole('admin'), async (req, res, next) => {
    try {
      const parsed = createMessSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid mess payload', details: parsed.error.flatten() });
        return;
      }

      const existing = await db.query<{ id: number }>(
        `SELECT id FROM messes WHERE LOWER(name) = LOWER($1)`,
        [parsed.data.name]
      );
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'A mess with this name already exists' });
        return;
      }

      const inserted = await db.query<MessRow>(
        `INSERT INTO messes (name, location) VALUES ($1, $2) RETURNING id, name, location, created_at`,
        [parsed.data.name, parsed.data.location]
      );
      const mess = inserted.rows[0];

      await recordAuditLog(db, {
        actorUserId: req.user!.userId,
        messId: mess.id,
        action: 'MESS_CREATED',
        entityType: 'mess',
        entityId: mess.id,
        metadata: { name: mess.name, location: mess.location },
      });

      res.status(201).json({ mess });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
