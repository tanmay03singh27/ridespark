import { Router } from 'express';
import { idSchema } from '../../../shared/schemas.ts';
import type { Deps } from '../app.ts';
import { currentUser } from '../lib/session.ts';
import * as notifications from '../services/notifications.ts';

export function notificationRoutes({ pool }: Deps) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json(await notifications.listNotifications(pool, currentUser(req).id));
  });

  router.get('/unread-count', async (req, res) => {
    res.json({ unread: await notifications.countUnread(pool, currentUser(req).id) });
  });

  router.post('/read-all', async (req, res) => {
    await notifications.markAllRead(pool, currentUser(req).id);
    res.status(204).end();
  });

  router.post('/:id/read', async (req, res) => {
    await notifications.markRead(pool, currentUser(req).id, idSchema.parse(req.params.id));
    res.status(204).end();
  });

  return router;
}
