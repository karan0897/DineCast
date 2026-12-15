import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';
import type { MlClient } from '../services/mlClient.js';
import { toIsoDate } from '../utils/date.js';

const issueTags = ['taste', 'hygiene', 'quantity', 'none'] as const;

const createFeedbackSchema = z.object({
  messId: z.number().int().positive(),
  menuId: z.number().int().positive().nullable().optional(),
  isAnonymous: z.boolean().default(false),
  rating: z.number().int().min(1).max(5),
  issueTag: z.enum(issueTags).default('none'),
  comment: z.string().trim().max(1000).default(''),
});

interface FeedbackRow {
  id: number;
  mess_id: number;
  mess_name: string;
  menu_id: number | null;
  meal_type: string | null;
  menu_date: Date | string | null;
  user_id: number | null;
  author_name: string | null;
  is_anonymous: boolean;
  rating: number;
  issue_tag: string;
  comment: string;
  sentiment_label: string;
  sentiment_confidence: number;
  created_at: string;
}

export function createFeedbackRouter(db: DbClient, ml: MlClient): Router {
  const router = Router();

  router.get('/', authenticate, async (req, res, next) => {
    try {
      const requestedMessId = req.query.messId ? Number(req.query.messId) : null;
      const sentiment = typeof req.query.sentiment === 'string' ? req.query.sentiment : null;
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 30)));

      const conditions: string[] = [];
      const params: unknown[] = [];

      // Managers only see feedback for their assigned mess
      if (req.user!.role === 'manager') {
        if (!req.user!.messId) {
          res.status(403).json({ error: 'Manager is not assigned to a mess' });
          return;
        }
        if (requestedMessId && requestedMessId !== req.user!.messId) {
          res.status(403).json({ error: 'Managers can only view feedback for their assigned mess' });
          return;
        }
        params.push(req.user!.messId);
        conditions.push(`f.mess_id = $${params.length}`);
      } else if (requestedMessId && !Number.isNaN(requestedMessId)) {
        params.push(requestedMessId);
        conditions.push(`f.mess_id = $${params.length}`);
      }

      if (sentiment && ['positive', 'neutral', 'negative'].includes(sentiment)) {
        params.push(sentiment);
        conditions.push(`f.sentiment_label = $${params.length}`);
      }

      params.push(limit);
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const result = await db.query<FeedbackRow>(
        `SELECT f.id, f.mess_id, ms.name AS mess_name, f.menu_id,
                mn.meal_type, mn.menu_date,
                f.user_id,
                CASE WHEN f.is_anonymous THEN NULL ELSE u.name END AS author_name,
                f.is_anonymous, f.rating, f.issue_tag, f.comment,
                f.sentiment_label, f.sentiment_confidence, f.created_at
         FROM feedbacks f
         JOIN messes ms ON ms.id = f.mess_id
         LEFT JOIN menus mn ON mn.id = f.menu_id
         LEFT JOIN users u ON u.id = f.user_id
         ${whereClause}
         ORDER BY f.created_at DESC, f.id DESC
         LIMIT $${params.length}`,
        params
      );

      res.json({
        feedbacks: result.rows.map((row) => ({
          id: row.id,
          messId: row.mess_id,
          messName: row.mess_name,
          menuId: row.menu_id,
          mealType: row.meal_type,
          menuDate: row.menu_date ? toIsoDate(row.menu_date) : null,
          userId: row.is_anonymous ? null : row.user_id,
          authorName: row.is_anonymous ? 'Anonymous' : (row.author_name ?? 'Student'),
          isAnonymous: row.is_anonymous,
          rating: row.rating,
          issueTag: row.issue_tag,
          comment: row.comment,
          sentimentLabel: row.sentiment_label,
          sentimentConfidence: Number(row.sentiment_confidence),
          createdAt: row.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/summary', authenticate, async (req, res, next) => {
    try {
      const requestedMessId = req.query.messId ? Number(req.query.messId) : null;
      let filterMessId: number | null =
        requestedMessId && !Number.isNaN(requestedMessId) ? requestedMessId : null;

      if (req.user!.role === 'manager') {
        if (!req.user!.messId) {
          res.status(403).json({ error: 'Manager is not assigned to a mess' });
          return;
        }
        filterMessId = req.user!.messId;
      }

      const params: unknown[] = [];
      const where = filterMessId ? `WHERE mess_id = $1` : '';
      if (filterMessId) params.push(filterMessId);

      const rows = await db.query<{
        rating: number;
        sentiment_label: string;
        issue_tag: string;
      }>(`SELECT rating, sentiment_label, issue_tag FROM feedbacks ${where}`, params);

      const total = rows.rows.length;
      let ratingSum = 0;
      const sentimentCounts = { positive: 0, neutral: 0, negative: 0 };
      const issueCounts = { taste: 0, hygiene: 0, quantity: 0, none: 0 };

      for (const r of rows.rows) {
        ratingSum += Number(r.rating);
        if (r.sentiment_label === 'positive') sentimentCounts.positive += 1;
        else if (r.sentiment_label === 'negative') sentimentCounts.negative += 1;
        else sentimentCounts.neutral += 1;

        if (r.issue_tag === 'taste') issueCounts.taste += 1;
        else if (r.issue_tag === 'hygiene') issueCounts.hygiene += 1;
        else if (r.issue_tag === 'quantity') issueCounts.quantity += 1;
        else issueCounts.none += 1;
      }

      res.json({
        summary: {
          total,
          averageRating: total > 0 ? Number((ratingSum / total).toFixed(2)) : 0,
          sentimentCounts,
          issueCounts,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', authenticate, async (req, res, next) => {
    try {
      const parsed = createFeedbackSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid feedback payload', details: parsed.error.flatten() });
        return;
      }

      const { messId, menuId, isAnonymous, rating, issueTag, comment } = parsed.data;

      const messCheck = await db.query<{ id: number }>(`SELECT id FROM messes WHERE id = $1`, [
        messId,
      ]);
      if (messCheck.rows.length === 0) {
        res.status(404).json({ error: 'Mess not found' });
        return;
      }

      let resolvedMenuId: number | null = menuId ?? null;
      if (resolvedMenuId !== null) {
        const menuCheck = await db.query<{ id: number; mess_id: number }>(
          `SELECT id, mess_id FROM menus WHERE id = $1`,
          [resolvedMenuId]
        );
        if (menuCheck.rows.length === 0 || menuCheck.rows[0].mess_id !== messId) {
          res.status(400).json({ error: 'Menu does not belong to the selected mess' });
          return;
        }
      }

      const sentiment = await ml.predictSentiment(comment, rating);

      // Strictly omit user_id when isAnonymous is true
      const storedUserId = isAnonymous ? null : req.user!.userId;

      const inserted = await db.query<{
        id: number;
        mess_id: number;
        menu_id: number | null;
        user_id: number | null;
        is_anonymous: boolean;
        rating: number;
        issue_tag: string;
        comment: string;
        sentiment_label: string;
        sentiment_confidence: number;
        created_at: string;
      }>(
        `INSERT INTO feedbacks
           (mess_id, menu_id, user_id, is_anonymous, rating, issue_tag, comment, sentiment_label, sentiment_confidence)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, mess_id, menu_id, user_id, is_anonymous, rating, issue_tag, comment, sentiment_label, sentiment_confidence, created_at`,
        [
          messId,
          resolvedMenuId,
          storedUserId,
          isAnonymous,
          rating,
          issueTag,
          comment,
          sentiment.label,
          sentiment.confidence,
        ]
      );

      const saved = inserted.rows[0];
      await recordAuditLog(db, {
        actorUserId: isAnonymous ? null : req.user!.userId,
        messId,
        action: 'FEEDBACK_SUBMITTED',
        entityType: 'feedback',
        entityId: saved.id,
        metadata: {
          isAnonymous,
          rating,
          issueTag,
          sentimentLabel: sentiment.label,
          sentimentSource: sentiment.source,
        },
      });

      res.status(201).json({
        feedback: {
          id: saved.id,
          messId: saved.mess_id,
          menuId: saved.menu_id,
          userId: saved.user_id,
          isAnonymous: saved.is_anonymous,
          rating: saved.rating,
          issueTag: saved.issue_tag,
          comment: saved.comment,
          sentimentLabel: saved.sentiment_label,
          sentimentConfidence: Number(saved.sentiment_confidence),
          sentimentSource: sentiment.source,
          createdAt: saved.created_at,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
