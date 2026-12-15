import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/pool.js';
import { assertMessAccess, authenticate, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';
import type { MealType, MlClient } from '../services/mlClient.js';
import { toCsv } from '../utils/csv.js';
import { toIsoDate } from '../utils/date.js';

const mealTypes = ['breakfast', 'lunch', 'snacks', 'dinner'] as const;

const logAttendanceSchema = z.object({
  messId: z.number().int().positive(),
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: z.enum(mealTypes),
  actualCount: z.number().int().min(0).max(5000),
  predictedCount: z.number().int().min(0).max(5000).nullable().optional(),
});

const logWasteSchema = z.object({
  messId: z.number().int().positive(),
  auditDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: z.enum(mealTypes),
  preparedPortions: z.number().int().min(0).max(10000),
  leftoverKg: z.number().min(0).max(5000),
  notes: z.string().trim().max(500).default(''),
});

function resolveMessIdForManagerOrAdmin(
  user: Express.Request['user'],
  requestedMessId: number | null
): { ok: true; messId: number } | { ok: false; status: number; error: string } {
  if (!user) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  if (user.role === 'manager') {
    if (!user.messId) {
      return { ok: false, status: 403, error: 'Manager has no assigned mess' };
    }
    if (requestedMessId !== null && requestedMessId !== user.messId) {
      return { ok: false, status: 403, error: 'Managers can only access their assigned mess' };
    }
    return { ok: true, messId: user.messId };
  }
  if (user.role === 'admin') {
    if (requestedMessId === null) {
      return { ok: false, status: 400, error: 'messId query parameter is required for admin' };
    }
    return { ok: true, messId: requestedMessId };
  }
  return { ok: false, status: 403, error: 'Access restricted to managers and admins' };
}

export function createAnalyticsRouter(db: DbClient, ml: MlClient): Router {
  const router = Router();

  router.get('/turnout', authenticate, requireRole('manager', 'admin'), async (req, res, next) => {
    try {
      const requestedMessId = req.query.messId ? Number(req.query.messId) : null;
      const resolved = resolveMessIdForManagerOrAdmin(
        req.user,
        requestedMessId && !Number.isNaN(requestedMessId) ? requestedMessId : null
      );
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }

      const mealTypeRaw = typeof req.query.mealType === 'string' ? req.query.mealType : 'lunch';
      if (!mealTypes.includes(mealTypeRaw as MealType)) {
        res.status(400).json({ error: 'Invalid mealType' });
        return;
      }
      const mealType = mealTypeRaw as MealType;
      const targetDate =
        typeof req.query.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.targetDate)
          ? req.query.targetDate
          : new Date().toISOString().slice(0, 10);

      const historyRes = await db.query<{
        log_date: Date | string;
        meal_type: MealType;
        actual_count: number;
        predicted_count: number | null;
      }>(
        `SELECT log_date, meal_type, actual_count, predicted_count
         FROM attendance_logs
         WHERE mess_id = $1 AND meal_type = $2
         ORDER BY log_date DESC
         LIMIT 21`,
        [resolved.messId, mealType]
      );

      const history = historyRes.rows.map((r) => ({
        log_date: toIsoDate(r.log_date),
        meal_type: r.meal_type,
        actual_count: Number(r.actual_count),
        predicted_count: r.predicted_count !== null ? Number(r.predicted_count) : null,
      }));

      const fallbackDefaults: Record<MealType, number> = {
        breakfast: 220,
        lunch: 340,
        snacks: 180,
        dinner: 310,
      };
      const historicalAverage =
        history.length > 0
          ? history.reduce((acc, row) => acc + row.actual_count, 0) / history.length
          : fallbackDefaults[mealType];

      const prediction = await ml.predictTurnout({
        messId: resolved.messId,
        mealType,
        targetDate,
        history: history.map((h) => ({
          log_date: h.log_date,
          meal_type: h.meal_type,
          actual_count: h.actual_count,
        })),
        historicalAverage,
      });

      res.json({
        messId: resolved.messId,
        mealType,
        targetDate,
        predictedCount: prediction.predicted_count,
        method: prediction.method,
        source: prediction.source,
        historicalAverage: Math.round(historicalAverage),
        history: history.slice(0, 10).reverse(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/attendance',
    authenticate,
    requireRole('manager', 'admin'),
    async (req, res, next) => {
      try {
        const parsed = logAttendanceSchema.safeParse(req.body);
        if (!parsed.success) {
          res
            .status(400)
            .json({ error: 'Invalid attendance payload', details: parsed.error.flatten() });
          return;
        }

        const access = assertMessAccess(req.user!, parsed.data.messId);
        if (!access.ok) {
          res.status(access.status).json({ error: access.error });
          return;
        }

        const existing = await db.query<{ id: number }>(
          `SELECT id FROM attendance_logs WHERE mess_id = $1 AND log_date = $2 AND meal_type = $3`,
          [parsed.data.messId, parsed.data.logDate, parsed.data.mealType]
        );

        let savedId: number;
        if (existing.rows.length > 0) {
          const upd = await db.query<{ id: number }>(
            `UPDATE attendance_logs
             SET actual_count = $1, predicted_count = COALESCE($2, predicted_count)
             WHERE id = $3
             RETURNING id`,
            [parsed.data.actualCount, parsed.data.predictedCount ?? null, existing.rows[0].id]
          );
          savedId = upd.rows[0].id;
        } else {
          const ins = await db.query<{ id: number }>(
            `INSERT INTO attendance_logs (mess_id, log_date, meal_type, actual_count, predicted_count)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id`,
            [
              parsed.data.messId,
              parsed.data.logDate,
              parsed.data.mealType,
              parsed.data.actualCount,
              parsed.data.predictedCount ?? null,
            ]
          );
          savedId = ins.rows[0].id;
        }

        await recordAuditLog(db, {
          actorUserId: req.user!.userId,
          messId: parsed.data.messId,
          action: 'ATTENDANCE_LOGGED',
          entityType: 'attendance_log',
          entityId: savedId,
          metadata: {
            logDate: parsed.data.logDate,
            mealType: parsed.data.mealType,
            actualCount: parsed.data.actualCount,
          },
        });

        res.status(201).json({
          attendance: {
            id: savedId,
            messId: parsed.data.messId,
            logDate: parsed.data.logDate,
            mealType: parsed.data.mealType,
            actualCount: parsed.data.actualCount,
            predictedCount: parsed.data.predictedCount ?? null,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/waste', authenticate, requireRole('manager', 'admin'), async (req, res, next) => {
    try {
      const requestedMessId = req.query.messId ? Number(req.query.messId) : null;
      const resolved = resolveMessIdForManagerOrAdmin(
        req.user,
        requestedMessId && !Number.isNaN(requestedMessId) ? requestedMessId : null
      );
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }

      const result = await db.query<{
        id: number;
        mess_id: number;
        audit_date: Date | string;
        meal_type: string;
        prepared_portions: number;
        leftover_kg: number | string;
        notes: string;
        logged_by: number | null;
        logged_by_name: string | null;
        created_at: string;
      }>(
        `SELECT w.id, w.mess_id, w.audit_date, w.meal_type,
                w.prepared_portions, w.leftover_kg, w.notes,
                w.logged_by, u.name AS logged_by_name, w.created_at
         FROM waste_audits w
         LEFT JOIN users u ON u.id = w.logged_by
         WHERE w.mess_id = $1
         ORDER BY w.audit_date DESC, w.id DESC
         LIMIT 50`,
        [resolved.messId]
      );

      res.json({
        wasteAudits: result.rows.map((r) => ({
          id: r.id,
          messId: r.mess_id,
          auditDate: toIsoDate(r.audit_date),
          mealType: r.meal_type,
          preparedPortions: Number(r.prepared_portions),
          leftoverKg: Number(r.leftover_kg),
          notes: r.notes,
          loggedBy: r.logged_by,
          loggedByName: r.logged_by_name,
          createdAt: r.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/waste', authenticate, requireRole('manager', 'admin'), async (req, res, next) => {
    try {
      const parsed = logWasteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid waste payload', details: parsed.error.flatten() });
        return;
      }

      const access = assertMessAccess(req.user!, parsed.data.messId);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }

      const inserted = await db.query<{
        id: number;
        mess_id: number;
        audit_date: Date | string;
        meal_type: string;
        prepared_portions: number;
        leftover_kg: number | string;
        notes: string;
        logged_by: number | null;
        created_at: string;
      }>(
        `INSERT INTO waste_audits (mess_id, audit_date, meal_type, prepared_portions, leftover_kg, notes, logged_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, mess_id, audit_date, meal_type, prepared_portions, leftover_kg, notes, logged_by, created_at`,
        [
          parsed.data.messId,
          parsed.data.auditDate,
          parsed.data.mealType,
          parsed.data.preparedPortions,
          parsed.data.leftoverKg,
          parsed.data.notes,
          req.user!.userId,
        ]
      );

      const saved = inserted.rows[0];
      await recordAuditLog(db, {
        actorUserId: req.user!.userId,
        messId: saved.mess_id,
        action: 'WASTE_AUDIT_LOGGED',
        entityType: 'waste_audit',
        entityId: saved.id,
        metadata: {
          auditDate: parsed.data.auditDate,
          mealType: parsed.data.mealType,
          preparedPortions: parsed.data.preparedPortions,
          leftoverKg: parsed.data.leftoverKg,
        },
      });

      res.status(201).json({
        wasteAudit: {
          id: saved.id,
          messId: saved.mess_id,
          auditDate: toIsoDate(saved.audit_date),
          mealType: saved.meal_type,
          preparedPortions: Number(saved.prepared_portions),
          leftoverKg: Number(saved.leftover_kg),
          notes: saved.notes,
          loggedBy: saved.logged_by,
          createdAt: saved.created_at,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/export.csv',
    authenticate,
    requireRole('manager', 'admin'),
    async (req, res, next) => {
      try {
        const requestedMessId = req.query.messId ? Number(req.query.messId) : null;
        const resolved = resolveMessIdForManagerOrAdmin(
          req.user,
          requestedMessId && !Number.isNaN(requestedMessId) ? requestedMessId : null
        );
        if (!resolved.ok) {
          res.status(resolved.status).json({ error: resolved.error });
          return;
        }

        const wasteRes = await db.query<{
          audit_date: Date | string;
          meal_type: string;
          prepared_portions: number;
          leftover_kg: number | string;
          notes: string;
        }>(
          `SELECT audit_date, meal_type, prepared_portions, leftover_kg, notes
           FROM waste_audits
           WHERE mess_id = $1
           ORDER BY audit_date DESC, id DESC`,
          [resolved.messId]
        );

        const fbRes = await db.query<{
          created_at: Date | string;
          rating: number;
          issue_tag: string;
          sentiment_label: string;
          sentiment_confidence: number;
          is_anonymous: boolean;
          comment: string;
        }>(
          `SELECT created_at, rating, issue_tag, sentiment_label, sentiment_confidence, is_anonymous, comment
           FROM feedbacks
           WHERE mess_id = $1
           ORDER BY created_at DESC, id DESC`,
          [resolved.messId]
        );

        const headers = [
          'record_type',
          'date',
          'meal_type',
          'prepared_portions',
          'leftover_kg',
          'rating',
          'issue_tag',
          'sentiment_label',
          'sentiment_confidence',
          'is_anonymous',
          'notes_or_comment',
        ];

        const rows: unknown[][] = [];
        for (const w of wasteRes.rows) {
          rows.push([
            'waste_audit',
            toIsoDate(w.audit_date),
            w.meal_type,
            w.prepared_portions,
            Number(w.leftover_kg),
            '',
            '',
            '',
            '',
            '',
            w.notes,
          ]);
        }
        for (const f of fbRes.rows) {
          rows.push([
            'feedback',
            toIsoDate(f.created_at),
            '',
            '',
            '',
            f.rating,
            f.issue_tag,
            f.sentiment_label,
            f.sentiment_confidence,
            f.is_anonymous ? 'true' : 'false',
            f.comment,
          ]);
        }

        await recordAuditLog(db, {
          actorUserId: req.user!.userId,
          messId: resolved.messId,
          action: 'REPORT_EXPORTED_CSV',
          entityType: 'analytics',
          metadata: { wasteRows: wasteRes.rows.length, feedbackRows: fbRes.rows.length },
        });

        const csvContent = toCsv(headers, rows);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="dinecast-summary-mess-${resolved.messId}.csv"`
        );
        res.status(200).send(csvContent);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
