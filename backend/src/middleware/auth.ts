import type { NextFunction, Request, Response } from 'express';
import { verifyAuthToken, type AuthPayload, type UserRole } from '../utils/auth.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    req.user = verifyAuthToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
}

export function assertMessAccess(
  user: AuthPayload,
  targetMessId: number
): { ok: true } | { ok: false; status: number; error: string } {
  if (user.role === 'admin') {
    return { ok: true };
  }
  if (user.role === 'manager') {
    if (!user.messId) {
      return { ok: false, status: 403, error: 'Manager account is not assigned to any mess' };
    }
    if (user.messId !== targetMessId) {
      return {
        ok: false,
        status: 403,
        error: 'Managers can only manage their assigned mess',
      };
    }
    return { ok: true };
  }
  return { ok: false, status: 403, error: 'Students cannot manage mess resources' };
}
