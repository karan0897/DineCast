import { Router } from 'express';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import type { DbClient } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';
import { isEmailConfigured, sendRegistrationOtp } from '../services/emailService.js';
import { hashPassword, signAuthToken, verifyPassword, type UserRole } from '../utils/auth.js';

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(6),
});

const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(100),
  otp: z.string().regex(/^\d{6}$/),
  messId: z.number().int().positive().nullable().optional(),
});

const requestOtpSchema = z.object({
  email: z.string().trim().email().max(160),
});

interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  mess_id: number | null;
  created_at: string;
}

export function createAuthRouter(db: DbClient): Router {
  const router = Router();

  router.post('/register/send-code', async (req, res, next) => {
    try {
      const parsed = requestOtpSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter a valid email address' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const existing = await db.query<{ id: number }>(
        `SELECT id FROM users WHERE LOWER(email) = $1`,
        [email]
      );
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists. Sign in instead.' });
        return;
      }

      if (!isEmailConfigured()) {
        res.status(503).json({
          error: 'Email verification is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in the backend .env file.',
        });
        return;
      }

      const pending = await db.query<{ last_sent_at: string | Date }>(
        `SELECT last_sent_at FROM registration_email_verifications WHERE email = $1`,
        [email]
      );
      const lastSentAt = pending.rows[0]?.last_sent_at;
      if (lastSentAt && Date.now() - new Date(lastSentAt).getTime() < 60_000) {
        res.status(429).json({ error: 'Please wait 60 seconds before requesting another code.' });
        return;
      }

      const otp = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const otpHash = await hashPassword(otp);
      try {
        await sendRegistrationOtp(email, otp);
      } catch (err) {
        console.error('Could not send the registration verification email:', err);
        res.status(502).json({
          error: 'Could not send the verification email. Check the Gmail SMTP settings and try again.',
        });
        return;
      }
      await db.query(
        `INSERT INTO registration_email_verifications (email, otp_hash, expires_at, failed_attempts, last_sent_at)
         VALUES ($1, $2, NOW() + INTERVAL '10 minutes', 0, NOW())
         ON CONFLICT (email) DO UPDATE SET
           otp_hash = EXCLUDED.otp_hash,
           expires_at = EXCLUDED.expires_at,
           failed_attempts = 0,
           last_sent_at = NOW(),
           created_at = NOW()`,
        [email, otpHash]
      );

      res.json({ message: 'A six-digit verification code was sent to your email.' });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid login payload', details: parsed.error.flatten() });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const result = await db.query<UserRow>(
        `SELECT id, name, email, password_hash, role, mess_id, created_at
         FROM users
         WHERE LOWER(email) = $1`,
        [email]
      );

      const user = result.rows[0];
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const valid = await verifyPassword(parsed.data.password, user.password_hash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const token = signAuthToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        messId: user.mess_id,
      });

      res.json({
        token,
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

  router.post('/register', async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: 'Invalid registration payload', details: parsed.error.flatten() });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const existing = await db.query<{ id: number }>(
        `SELECT id FROM users WHERE LOWER(email) = $1`,
        [email]
      );
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }

      const verification = await db.query<{
        otp_hash: string;
        expires_at: string | Date;
        failed_attempts: number;
      }>(
        `SELECT otp_hash, expires_at, failed_attempts
         FROM registration_email_verifications
         WHERE email = $1`,
        [email]
      );
      const pendingOtp = verification.rows[0];
      if (!pendingOtp || new Date(pendingOtp.expires_at).getTime() <= Date.now()) {
        await db.query(`DELETE FROM registration_email_verifications WHERE email = $1`, [email]);
        res.status(400).json({ error: 'Verification code expired. Request a new code.' });
        return;
      }
      if (pendingOtp.failed_attempts >= 5) {
        await db.query(`DELETE FROM registration_email_verifications WHERE email = $1`, [email]);
        res.status(429).json({ error: 'Too many incorrect codes. Request a new code.' });
        return;
      }
      if (!(await verifyPassword(parsed.data.otp, pendingOtp.otp_hash))) {
        const attempts = await db.query<{ failed_attempts: number }>(
          `UPDATE registration_email_verifications
           SET failed_attempts = failed_attempts + 1
           WHERE email = $1
           RETURNING failed_attempts`,
          [email]
        );
        if ((attempts.rows[0]?.failed_attempts ?? 0) >= 5) {
          await db.query(`DELETE FROM registration_email_verifications WHERE email = $1`, [email]);
          res.status(429).json({ error: 'Too many incorrect codes. Request a new code.' });
          return;
        }
        res.status(400).json({ error: 'That verification code is incorrect.' });
        return;
      }

      const consumedOtp = await db.query<{ email: string }>(
        `DELETE FROM registration_email_verifications
         WHERE email = $1 AND otp_hash = $2
         RETURNING email`,
        [email, pendingOtp.otp_hash]
      );
      if (consumedOtp.rows.length === 0) {
        res.status(400).json({ error: 'Verification code already used. Request a new code.' });
        return;
      }

      let assignedMessId = parsed.data.messId ?? null;
      if (assignedMessId !== null) {
        const messCheck = await db.query<{ id: number }>(`SELECT id FROM messes WHERE id = $1`, [
          assignedMessId,
        ]);
        if (messCheck.rows.length === 0) {
          res.status(400).json({ error: 'Selected mess does not exist' });
          return;
        }
      }

      const passwordHash = await hashPassword(parsed.data.password);
      const inserted = await db.query<UserRow>(
        `INSERT INTO users (name, email, password_hash, role, mess_id)
         VALUES ($1, $2, $3, 'student', $4)
         RETURNING id, name, email, password_hash, role, mess_id, created_at`,
        [parsed.data.name, email, passwordHash, assignedMessId]
      );

      const user = inserted.rows[0];
      await recordAuditLog(db, {
        actorUserId: user.id,
        messId: user.mess_id,
        action: 'USER_REGISTERED',
        entityType: 'user',
        entityId: user.id,
        metadata: { role: user.role, email: user.email },
      });

      const token = signAuthToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        messId: user.mess_id,
      });

      res.status(201).json({
        token,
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

  router.get('/me', authenticate, async (req, res, next) => {
    try {
      const result = await db.query<Omit<UserRow, 'password_hash'>>(
        `SELECT id, name, email, role, mess_id, created_at FROM users WHERE id = $1`,
        [req.user!.userId]
      );
      const user = result.rows[0];
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      res.json({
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

  return router;
}
