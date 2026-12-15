import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/pool.js';
import { assertMessAccess, authenticate, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';
import { toIsoDate } from '../utils/date.js';

const mealTypes = ['breakfast', 'lunch', 'snacks', 'dinner'] as const;

const createMenuSchema = z.object({
  messId: z.number().int().positive(),
  menuDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD'),
  mealType: z.enum(mealTypes),
  items: z.array(z.string().trim().min(1).max(80)).min(1).max(25),
});

const updateMenuSchema = z.object({
  items: z.array(z.string().trim().min(1).max(80)).min(1).max(25),
  menuDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  mealType: z.enum(mealTypes).optional(),
});

interface MenuRow {
  id: number;
  mess_id: number;
  mess_name?: string;
  menu_date: Date | string;
  meal_type: (typeof mealTypes)[number];
  items_json: string[];
  created_by: number | null;
  created_at: string;
}

export function createMenuRouter(db: DbClient): Router {
  const router = Router();

  router.get('/', authenticate, async (req, res, next) => {
    try {
      const messId = req.query.messId ? Number(req.query.messId) : null;
      const menuDate = typeof req.query.menuDate === 'string' ? req.query.menuDate : null;
      const mealType = typeof req.query.mealType === 'string' ? req.query.mealType : null;

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (messId && !Number.isNaN(messId)) {
        params.push(messId);
        conditions.push(`m.mess_id = $${params.length}`);
      }
      if (menuDate) {
        params.push(menuDate);
        conditions.push(`m.menu_date = $${params.length}`);
      }
      if (mealType && mealTypes.includes(mealType as (typeof mealTypes)[number])) {
        params.push(mealType);
        conditions.push(`m.meal_type = $${params.length}`);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await db.query<MenuRow>(
        `SELECT m.id, m.mess_id, ms.name AS mess_name, m.menu_date,
                m.meal_type, m.items_json, m.created_by, m.created_at
         FROM menus m
         JOIN messes ms ON ms.id = m.mess_id
         ${whereClause}
         ORDER BY m.menu_date DESC, m.id ASC
         LIMIT 100`,
        params
      );

      res.json({
        menus: result.rows.map((row) => ({
          id: row.id,
          messId: row.mess_id,
          messName: row.mess_name,
          menuDate: toIsoDate(row.menu_date),
          mealType: row.meal_type,
          items: Array.isArray(row.items_json) ? row.items_json : [],
          createdBy: row.created_by,
          createdAt: row.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', authenticate, requireRole('manager', 'admin'), async (req, res, next) => {
    try {
      const parsed = createMenuSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid menu payload', details: parsed.error.flatten() });
        return;
      }

      const access = assertMessAccess(req.user!, parsed.data.messId);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }

      const messExists = await db.query<{ id: number }>(`SELECT id FROM messes WHERE id = $1`, [
        parsed.data.messId,
      ]);
      if (messExists.rows.length === 0) {
        res.status(404).json({ error: 'Mess not found' });
        return;
      }

      const existing = await db.query<{ id: number }>(
        `SELECT id FROM menus WHERE mess_id = $1 AND menu_date = $2 AND meal_type = $3`,
        [parsed.data.messId, parsed.data.menuDate, parsed.data.mealType]
      );

      let saved: MenuRow;
      let action = 'MENU_CREATED';
      let statusCode = 201;

      if (existing.rows.length > 0) {
        action = 'MENU_UPDATED';
        statusCode = 200;
        const updated = await db.query<MenuRow>(
          `UPDATE menus
           SET items_json = $1::jsonb, created_by = $2
           WHERE id = $3
           RETURNING id, mess_id, menu_date, meal_type, items_json, created_by, created_at`,
          [JSON.stringify(parsed.data.items), req.user!.userId, existing.rows[0].id]
        );
        saved = updated.rows[0];
      } else {
        const inserted = await db.query<MenuRow>(
          `INSERT INTO menus (mess_id, menu_date, meal_type, items_json, created_by)
           VALUES ($1, $2, $3, $4::jsonb, $5)
           RETURNING id, mess_id, menu_date, meal_type, items_json, created_by, created_at`,
          [
            parsed.data.messId,
            parsed.data.menuDate,
            parsed.data.mealType,
            JSON.stringify(parsed.data.items),
            req.user!.userId,
          ]
        );
        saved = inserted.rows[0];
      }

      await recordAuditLog(db, {
        actorUserId: req.user!.userId,
        messId: saved.mess_id,
        action,
        entityType: 'menu',
        entityId: saved.id,
        metadata: {
          menuDate: parsed.data.menuDate,
          mealType: parsed.data.mealType,
          itemCount: parsed.data.items.length,
        },
      });

      res.status(statusCode).json({
        menu: {
          id: saved.id,
          messId: saved.mess_id,
          menuDate: toIsoDate(saved.menu_date),
          mealType: saved.meal_type,
          items: saved.items_json,
          createdBy: saved.created_by,
          createdAt: saved.created_at,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', authenticate, requireRole('manager', 'admin'), async (req, res, next) => {
    try {
      const menuId = Number(req.params.id);
      if (Number.isNaN(menuId)) {
        res.status(400).json({ error: 'Invalid menu id' });
        return;
      }

      const parsed = updateMenuSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
        return;
      }

      const existing = await db.query<MenuRow>(
        `SELECT id, mess_id, menu_date, meal_type, items_json, created_by, created_at
         FROM menus WHERE id = $1`,
        [menuId]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: 'Menu not found' });
        return;
      }

      const current = existing.rows[0];
      const access = assertMessAccess(req.user!, current.mess_id);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }

      const updated = await db.query<MenuRow>(
        `UPDATE menus
         SET items_json = $1::jsonb,
             menu_date = COALESCE($2, menu_date),
             meal_type = COALESCE($3, meal_type)
         WHERE id = $4
         RETURNING id, mess_id, menu_date::text AS menu_date, meal_type, items_json, created_by, created_at`,
        [
          JSON.stringify(parsed.data.items),
          parsed.data.menuDate ?? null,
          parsed.data.mealType ?? null,
          menuId,
        ]
      );
      const saved = updated.rows[0];

      await recordAuditLog(db, {
        actorUserId: req.user!.userId,
        messId: saved.mess_id,
        action: 'MENU_UPDATED',
        entityType: 'menu',
        entityId: saved.id,
        metadata: {
          menuDate: toIsoDate(saved.menu_date),
          mealType: saved.meal_type,
          itemCount: parsed.data.items.length,
        },
      });

      res.json({
        menu: {
          id: saved.id,
          messId: saved.mess_id,
          menuDate: toIsoDate(saved.menu_date),
          mealType: saved.meal_type,
          items: saved.items_json,
          createdBy: saved.created_by,
          createdAt: saved.created_at,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
