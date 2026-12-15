import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';
import { hashPassword } from '../utils/auth.js';

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(100),
  role: z.enum(['student', 'manager', 'admin']),
  messId: z.number().int().positive().nullable().optional(),
});

const assignMessSchema = z.object({
  messId: z.number().int().positive().nullable(),
});

export function createAdminRouter(db: DbClient): Router {
  const router = Router();

  router.use(authenticate, requireRole('admin'));

  router.get('/users', async (_req, res, next) => {
    try {
      const result = await db.query<{
        id: number;
        name: string;
        email: string;
        role: string;
        mess_id: number | null;
        mess_name: string | null;
        created_at: string;
      }>(
        `SELECT u.id, u.name, u.email, u.role, u.mess_id, m.name AS mess_name, u.created_at
         FROM users u
         LEFT JOIN messes m ON m.id = u.mess_id
         ORDER BY u.id ASC`
      );

      res.json({
        users: result.rows.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          messId: u.mess_id,
          messName: u.mess_name,
          createdAt: u.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/users', async (req, res, next) => {
    try {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid user payload', details: parsed.error.flatten() });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const existing = await db.query<{ id: number }>(
        `SELECT id FROM users WHERE LOWER(email) = $1`,
        [email]
      );
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'Email already exists' });
        return;
      }

      const messId = parsed.data.role === 'admin' ? null : (parsed.data.messId ?? null);
      if (messId !== null) {
        const messCheck = await db.query<{ id: number }>(`SELECT id FROM messes WHERE id = $1`, [
          messId,
        ]);
        if (messCheck.rows.length === 0) {
          res.status(404).json({ error: 'Assigned mess not found' });
          return;
        }
      }

      const passwordHash = await hashPassword(parsed.data.password);
      const inserted = await db.query<{
        id: number;
        name: string;
        email: string;
        role: string;
        mess_id: number | null;
        created_at: string;
      }>(
        `INSERT INTO users (name, email, password_hash, role, mess_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, email, role, mess_id, created_at`,
        [parsed.data.name, email, passwordHash, parsed.data.role, messId]
      );

      const user = inserted.rows[0];
      await recordAuditLog(db, {
        actorUserId: req.user!.userId,
        messId: user.mess_id,
        action: 'USER_CREATED_BY_ADMIN',
        entityType: 'user',
        entityId: user.id,
        metadata: { role: user.role, email: user.email, messId: user.mess_id },
      });

      res.status(201).json({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          messId: user.mess_id,
          createdAt: user.created_at,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/users/:id/assign-mess', async (req, res, next) => {
    try {
      const targetUserId = Number(req.params.id);
      if (Number.isNaN(targetUserId)) {
        res.status(400).json({ error: 'Invalid user id' });
        return;
      }

      const parsed = assignMessSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid mess assignment', details: parsed.error.flatten() });
        return;
      }

      if (parsed.data.messId !== null) {
        const messCheck = await db.query<{ id: number }>(`SELECT id FROM messes WHERE id = $1`, [
          parsed.data.messId,
        ]);
        if (messCheck.rows.length === 0) {
          res.status(404).json({ error: 'Mess not found' });
          return;
        }
      }

      const updated = await db.query<{
        id: number;
        name: string;
        email: string;
        role: string;
        mess_id: number | null;
      }>(
        `UPDATE users SET mess_id = $1 WHERE id = $2
         RETURNING id, name, email, role, mess_id`,
        [parsed.data.messId, targetUserId]
      );

      if (updated.rows.length === 0) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const user = updated.rows[0];
      await recordAuditLog(db, {
        actorUserId: req.user!.userId,
        messId: user.mess_id,
        action: 'USER_MESS_ASSIGNED',
        entityType: 'user',
        entityId: user.id,
        metadata: { email: user.email, role: user.role, messId: user.mess_id },
      });

      res.json({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          messId: user.mess_id,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-logs', async (req, res, next) => {
    try {
      const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
      const messId = req.query.messId ? Number(req.query.messId) : null;
      const action = typeof req.query.action === 'string' ? req.query.action : null;

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (messId && !Number.isNaN(messId)) {
        params.push(messId);
        conditions.push(`a.mess_id = $${params.length}`);
      }
      if (action) {
        params.push(action);
        conditions.push(`a.action = $${params.length}`);
      }

      params.push(limit);
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const result = await db.query<{
        id: number;
        actor_user_id: number | null;
        actor_name: string | null;
        actor_email: string | null;
        mess_id: number | null;
        mess_name: string | null;
        action: string;
        entity_type: string;
        entity_id: number | null;
        metadata_json: Record<string, unknown>;
        created_at: string;
      }>(
        `SELECT a.id, a.actor_user_id, u.name AS actor_name, u.email AS actor_email,
                a.mess_id, m.name AS mess_name, a.action, a.entity_type,
                a.entity_id, a.metadata_json, a.created_at
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_user_id
         LEFT JOIN messes m ON m.id = a.mess_id
         ${whereClause}
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT $${params.length}`,
        params
      );

      res.json({
        auditLogs: result.rows.map((row) => ({
          id: row.id,
          actorUserId: row.actor_user_id,
          actorName: row.actor_name ?? (row.actor_user_id === null ? 'Anonymous / System' : 'User'),
          actorEmail: row.actor_email,
          messId: row.mess_id,
          messName: row.mess_name,
          action: row.action,
          entityType: row.entity_type,
          entityId: row.entity_id,
          metadata: row.metadata_json ?? {},
          createdAt: row.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
