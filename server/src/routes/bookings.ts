import { type Request, Router } from 'express';
import { bookingSchema, idSchema } from '../../../shared/schemas.ts';
import type { Deps } from '../app.ts';
import { currentUser } from '../lib/session.ts';
import * as bookings from '../services/bookings.ts';

/** Mounted under /rides/:rideId/bookings. */
export function rideBookingRoutes({ pool }: Deps) {
  const router = Router({ mergeParams: true });
  const rideId = (req: Request) => idSchema.parse((req.params as { rideId: string }).rideId);

  router.get('/', async (req, res) => {
    res.json(await bookings.listRideRequests(pool, currentUser(req).id, rideId(req)));
  });

  router.post('/', async (req, res) => {
    const user = currentUser(req);
    const id = await bookings.requestBooking(pool, user.id, rideId(req), bookingSchema.parse(req.body));
    res.status(201).json({ id, status: 'pending' });
  });

  return router;
}

export function bookingRoutes({ pool }: Deps) {
  const router = Router();

  router.get('/mine', async (req, res) => {
    res.json(await bookings.listMyBookings(pool, currentUser(req).id));
  });

  router.post('/:id/accept', async (req, res) => {
    const user = currentUser(req);
    const id = idSchema.parse(req.params.id);
    await bookings.acceptBooking(pool, user.id, id);
    res.json({ id, status: 'accepted' });
  });

  router.post('/:id/reject', async (req, res) => {
    const user = currentUser(req);
    const id = idSchema.parse(req.params.id);
    await bookings.rejectBooking(pool, user.id, id);
    res.json({ id, status: 'rejected' });
  });

  router.post('/:id/cancel', async (req, res) => {
    const user = currentUser(req);
    const id = idSchema.parse(req.params.id);
    await bookings.cancelBooking(pool, user.id, id);
    res.json({ id, status: 'cancelled' });
  });

  return router;
}
