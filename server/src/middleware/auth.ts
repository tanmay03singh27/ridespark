/**
 * Session handling. A signed JWT lives in an httpOnly cookie, so page scripts can't
 * read it (limits XSS damage). On every request we re-load the user from the
 * database, so a deleted user or a changed role/password takes effect immediately.
 */
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.ts';
import { pool } from '../db/pool.ts';
import { forbidden, unauthorized } from '../lib/errors.ts';
import type { UserRow } from '../lib/serialize.ts';

export const SESSION_COOKIE = 'rs_session';
const ISSUER = 'ridespark';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserRow;
    }
  }
}

interface SessionClaims {
  sub: string;
  tv: number;
}

export function issueSession(res: Response, user: Pick<UserRow, 'id' | 'token_version'>): void {
  const token = jwt.sign({ tv: user.token_version } satisfies Omit<SessionClaims, 'sub'>, config.jwtSecret, {
    subject: String(user.id),
    issuer: ISSUER,
    algorithm: 'HS256',
    expiresIn: `${config.sessionDays}d`,
  });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: config.sessionDays * 24 * 60 * 60 * 1000,
  });
}

export function clearSession(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' });
}

async function loadUserFromRequest(req: Request): Promise<UserRow | null> {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || !token) return null;
  let claims: SessionClaims;
  try {
    claims = jwt.verify(token, config.jwtSecret, { issuer: ISSUER, algorithms: ['HS256'] }) as SessionClaims;
  } catch {
    return null;
  }
  const id = Number(claims.sub);
  if (!Number.isSafeInteger(id)) return null;
  const { rows } = await pool.query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
  const user = rows[0];
  // A password change bumps token_version, invalidating every older session.
  if (!user || user.token_version !== claims.tv) return null;
  return user;
}

/** Attaches req.user when a valid session exists; never rejects. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  req.user = (await loadUserFromRequest(req)) ?? undefined;
  next();
}

/** Rejects with 401 unless a valid session exists. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const user = await loadUserFromRequest(req);
  if (!user) throw unauthorized();
  req.user = user;
  next();
}

/** Use after requireAuth. Rejects with 403 unless the user has the given role. */
export function requireRole(role: UserRow['role']) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (req.user?.role !== role) {
      throw forbidden(role === 'driver' ? 'Only drivers can do that. Switch your account to a driver profile first.' : 'Only passengers can do that.');
    }
    next();
  };
}

/** Narrowing helper for handlers mounted behind requireAuth. */
export function currentUser(req: Request): UserRow {
  if (!req.user) throw unauthorized();
  return req.user;
}
