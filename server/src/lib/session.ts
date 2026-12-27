import type { Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Me } from '../../../shared/types.ts';
import { ME_COLUMNS, toMe } from '../services/users.ts';
import type { Config } from './config.ts';
import type { Pool } from './db.ts';
import { unauthorized } from './errors.ts';

const COOKIE = 'ridespark_session';
const WEEK_SECONDS = 7 * 24 * 60 * 60;

declare module 'express-serve-static-core' {
  interface Request {
    user?: Me;
  }
}

const cookieOptions = (config: Config) =>
  ({ httpOnly: true, sameSite: 'strict', secure: config.isProduction, path: '/' }) as const;

export function startSession(res: Response, config: Config, userId: string, tokenVersion: number) {
  const token = jwt.sign({ tv: tokenVersion }, config.jwtSecret, {
    subject: userId,
    algorithm: 'HS256',
    expiresIn: WEEK_SECONDS,
  });
  res.cookie(COOKIE, token, { ...cookieOptions(config), maxAge: WEEK_SECONDS * 1000 });
}

export function endSession(res: Response, config: Config) {
  res.clearCookie(COOKIE, cookieOptions(config));
}

function readToken(req: Request, config: Config): { userId: string; tokenVersion: number } | null {
  const token: unknown = req.cookies?.[COOKIE];
  if (typeof token !== 'string') return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || typeof payload.sub !== 'string') return null;
    return { userId: payload.sub, tokenVersion: payload.tv };
  } catch {
    return null;
  }
}

/**
 * Sets req.user when the cookie is valid. The user is read from the database on every request, so
 * a role change or a password change (which bumps token_version) takes effect immediately.
 */
export function loadUser(pool: Pool, config: Config): RequestHandler {
  return async (req, _res, next) => {
    const token = readToken(req, config);
    if (token) {
      const { rows } = await pool.query(`SELECT ${ME_COLUMNS} FROM users WHERE id = $1 AND token_version = $2`, [
        token.userId,
        token.tokenVersion,
      ]);
      if (rows[0]) req.user = toMe(rows[0]);
    }
    next();
  };
}

/** The signed-in user, or a 401. */
export function currentUser(req: Request): Me {
  if (!req.user) throw unauthorized();
  return req.user;
}
