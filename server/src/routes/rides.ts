import { Router } from 'express';
import { idSchema, rideSchema, searchSchema } from '../../../shared/schemas.ts';
import type { Deps } from '../app.ts';
import { currentUser } from '../lib/session.ts';
import * as rides from '../services/rides.ts';
import { searchRides } from '../services/search.ts';

export function rideRoutes({ pool, geo }: Deps) {
  const router = Router();

  router.get('/search', async (req, res) => {
    res.json(await searchRides(pool, searchSchema.parse(req.query)));
  });

  router.get('/mine', async (req, res) => {
    res.json(await rides.listMyRides(pool, currentUser(req).id));
  });

  router.post('/', async (req, res) => {
    const user = currentUser(req);
    const id = await rides.createRide(pool, geo, user.id, rideSchema.parse(req.body));
    res.status(201).json(await rides.getRide(pool, id, user.id));
  });

  router.get('/:id', async (req, res) => {
    res.json(await rides.getRide(pool, idSchema.parse(req.params.id), req.user?.id ?? null));
  });

  router.put('/:id', async (req, res) => {
    const user = currentUser(req);
    const id = idSchema.parse(req.params.id);
    await rides.updateRide(pool, geo, user.id, id, rideSchema.parse(req.body));
    res.json(await rides.getRide(pool, id, user.id));
  });

  router.post('/:id/cancel', async (req, res) => {
    const user = currentUser(req);
    const id = idSchema.parse(req.params.id);
    await rides.cancelRide(pool, user.id, id);
    res.json(await rides.getRide(pool, id, user.id));
  });

  return router;
}
