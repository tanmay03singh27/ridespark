import { Router, type RequestHandler } from 'express';
import { changePasswordSchema, loginSchema, profileSchema, registerSchema } from '../../../shared/schemas.ts';
import type { Deps } from '../app.ts';
import { currentUser, endSession, startSession } from '../lib/session.ts';
import * as users from '../services/users.ts';

export function authRoutes({ pool, config }: Deps, limiter: RequestHandler) {
  const router = Router();

  router.post('/register', limiter, async (req, res) => {
    const input = registerSchema.parse(req.body);
    const { user, tokenVersion } = await users.register(pool, input, config.bcryptCost);
    startSession(res, config, user.id, tokenVersion);
    res.status(201).json(user);
  });

  router.post('/login', limiter, async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const { user, tokenVersion } = await users.login(pool, email, password, config.bcryptCost);
    startSession(res, config, user.id, tokenVersion);
    res.json(user);
  });

  router.post('/logout', (_req, res) => {
    endSession(res, config);
    res.status(204).end();
  });

  router.get('/me', (req, res) => {
    res.json(currentUser(req));
  });

  router.post('/change-password', limiter, async (req, res) => {
    const user = currentUser(req);
    const input = changePasswordSchema.parse(req.body);
    const tokenVersion = await users.changePassword(
      pool,
      user.id,
      input.currentPassword,
      input.newPassword,
      config.bcryptCost,
    );
    startSession(res, config, user.id, tokenVersion);
    res.status(204).end();
  });

  return router;
}

export function profileRoutes({ pool }: Deps) {
  const router = Router();

  router.get('/', (req, res) => {
    res.json(currentUser(req));
  });

  router.put('/', async (req, res) => {
    const user = currentUser(req);
    res.json(await users.updateProfile(pool, user.id, profileSchema.parse(req.body)));
  });

  return router;
}
