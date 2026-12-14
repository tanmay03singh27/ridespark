/**
 * All HTTP routes. Each handler is thin: validate input, call a service, send JSON.
 * Business rules and authorisation checks that depend on data (e.g. "is this your
 * ride?") live in the services, so they can't be bypassed by a different route.
 */
import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  bookingRequestSchema,
  loginSchema,
  passwordChangeSchema,
  profileUpdateSchema,
  registerSchema,
  rideCreateSchema,
  rideSearchSchema,
  rideUpdateSchema,
} from '../../../shared/schemas.ts';
import { config } from '../config.ts';
import { clearSession, currentUser, issueSession, optionalAuth, requireAuth, requireRole } from '../middleware/auth.ts';
import { toUser } from '../lib/serialize.ts';
import { idParam, parse } from '../lib/validate.ts';
import * as bookings from '../services/bookings.ts';
import { driverDashboard, passengerDashboard } from '../services/dashboard.ts';
import type { GeoProvider } from '../services/geo.ts';
import { communityInsights } from '../services/insights.ts';
import * as notifications from '../services/notifications.ts';
import * as rides from '../services/rides.ts';
import * as users from '../services/users.ts';

const limiter = (windowMinutes: number, limit: number) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => config.isTest,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'rate_limited', message: 'Too many attempts. Please wait a few minutes and try again.' } });
    },
  });

const scopeOf = <T extends string>(req: Request, allowed: readonly T[], fallback: T): T => {
  const value = req.query.scope;
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
};

export function apiRouter(geo: GeoProvider): Router {
  const api = Router();
  // Sign-in/sign-up attempts per IP per 15 minutes (raise for automated E2E runs).
  const authLimiter = limiter(15, Number(process.env.AUTH_RATE_LIMIT ?? 20));
  const geoLimiter = limiter(1, 30);

  // ---- Auth -------------------------------------------------------------
  api.post('/auth/register', authLimiter, async (req, res) => {
    const input = parse(registerSchema, req.body);
    const user = await users.registerUser(input);
    issueSession(res, user);
    res.status(201).json({ user: toUser(user) });
  });

  api.post('/auth/login', authLimiter, async (req, res) => {
    const user = await users.authenticate(parse(loginSchema, req.body));
    issueSession(res, user);
    res.json({ user: toUser(user) });
  });

  api.post('/auth/logout', (_req, res) => {
    clearSession(res);
    res.status(204).end();
  });

  // Returns { user: null } instead of 401 so the app can check the session quietly on load.
  api.get('/auth/me', optionalAuth, (req, res) => {
    res.json({ user: req.user ? toUser(req.user) : null });
  });

  // ---- Profile ----------------------------------------------------------
  api.patch('/users/me', requireAuth, async (req, res) => {
    const updated = await users.updateProfile(currentUser(req), parse(profileUpdateSchema, req.body));
    res.json({ user: toUser(updated) });
  });

  api.post('/users/me/password', requireAuth, authLimiter, async (req, res) => {
    const updated = await users.changePassword(currentUser(req), parse(passwordChangeSchema, req.body));
    issueSession(res, updated); // keep this device signed in; others are signed out
    res.status(204).end();
  });

  // ---- Rides ------------------------------------------------------------
  api.get('/rides', optionalAuth, async (req, res) => {
    res.json(await rides.searchRides(parse(rideSearchSchema, req.query), req.user?.id ?? null));
  });

  api.get('/rides/mine', requireAuth, requireRole('driver'), async (req, res) => {
    const scope = scopeOf(req, ['upcoming', 'past', 'cancelled', 'all'] as const, 'upcoming');
    res.json({ items: await rides.listDriverRides(currentUser(req).id, scope) });
  });

  api.get('/rides/:id', optionalAuth, async (req, res) => {
    res.json({ ride: await rides.getRide(idParam(req.params.id), req.user?.id ?? null) });
  });

  api.post('/rides', requireAuth, requireRole('driver'), async (req, res) => {
    const ride = await rides.createRide(currentUser(req), parse(rideCreateSchema, req.body), geo);
    res.status(201).json({ ride });
  });

  api.patch('/rides/:id', requireAuth, requireRole('driver'), async (req, res) => {
    const ride = await rides.updateRide(currentUser(req), idParam(req.params.id), parse(rideUpdateSchema, req.body), geo);
    res.json({ ride });
  });

  api.post('/rides/:id/cancel', requireAuth, requireRole('driver'), async (req, res) => {
    res.json({ ride: await rides.cancelRide(currentUser(req), idParam(req.params.id)) });
  });

  api.get('/rides/:id/bookings', requireAuth, requireRole('driver'), async (req, res) => {
    res.json({ items: await bookings.listRideBookings(currentUser(req), idParam(req.params.id)) });
  });

  api.post('/rides/:id/bookings', requireAuth, requireRole('passenger'), async (req, res) => {
    const booking = await bookings.requestBooking(currentUser(req), idParam(req.params.id), parse(bookingRequestSchema, req.body));
    res.status(201).json({ booking });
  });

  // ---- Bookings ---------------------------------------------------------
  api.get('/bookings/mine', requireAuth, requireRole('passenger'), async (req, res) => {
    const scope = scopeOf(req, ['upcoming', 'past', 'cancelled', 'all'] as const, 'all');
    res.json({ items: await bookings.listPassengerBookings(currentUser(req), scope) });
  });

  api.get('/bookings/:id', requireAuth, async (req, res) => {
    res.json({ booking: await bookings.getBookingFor(currentUser(req), idParam(req.params.id)) });
  });

  api.post('/bookings/:id/accept', requireAuth, requireRole('driver'), async (req, res) => {
    res.json({ booking: await bookings.acceptBooking(currentUser(req), idParam(req.params.id)) });
  });

  api.post('/bookings/:id/reject', requireAuth, requireRole('driver'), async (req, res) => {
    res.json({ booking: await bookings.rejectBooking(currentUser(req), idParam(req.params.id)) });
  });

  api.post('/bookings/:id/cancel', requireAuth, requireRole('passenger'), async (req, res) => {
    res.json({ booking: await bookings.cancelBooking(currentUser(req), idParam(req.params.id)) });
  });

  // ---- Notifications ----------------------------------------------------
  api.get('/notifications', requireAuth, async (req, res) => {
    res.json(await notifications.listNotifications(currentUser(req).id));
  });

  api.get('/notifications/unread-count', requireAuth, async (req, res) => {
    res.json({ unread: await notifications.unreadCount(currentUser(req).id) });
  });

  api.post('/notifications/read-all', requireAuth, async (req, res) => {
    await notifications.markAllRead(currentUser(req).id);
    res.status(204).end();
  });

  api.post('/notifications/:id/read', requireAuth, async (req, res) => {
    await notifications.markRead(currentUser(req).id, idParam(req.params.id));
    res.status(204).end();
  });

  // ---- Dashboards & insights ---------------------------------------------
  api.get('/dashboard/driver', requireAuth, requireRole('driver'), async (req, res) => {
    res.json(await driverDashboard(currentUser(req)));
  });

  api.get('/dashboard/passenger', requireAuth, requireRole('passenger'), async (req, res) => {
    res.json(await passengerDashboard(currentUser(req)));
  });

  api.get('/insights', requireAuth, async (_req, res) => {
    res.json(await communityInsights());
  });

  // ---- Geo (OpenStreetMap proxies) ---------------------------------------
  const latLng = { lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) };

  api.get('/geo/search', requireAuth, geoLimiter, async (req, res) => {
    const { q } = parse(z.object({ q: z.string().trim().min(3, 'Type at least 3 characters').max(200) }), req.query);
    res.json({ items: await geo.search(q) });
  });

  api.get('/geo/reverse', requireAuth, geoLimiter, async (req, res) => {
    const { lat, lng } = parse(z.object(latLng), req.query);
    res.json({ place: await geo.reverse(lat, lng) });
  });

  api.get('/geo/route', requireAuth, geoLimiter, async (req, res) => {
    const query = parse(
      z.object({ fromLat: latLng.lat, fromLng: latLng.lng, toLat: latLng.lat, toLng: latLng.lng }),
      req.query,
    );
    res.json({ route: await geo.route({ lat: query.fromLat, lng: query.fromLng }, { lat: query.toLat, lng: query.toLng }) });
  });

  return api;
}
