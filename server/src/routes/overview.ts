import { type RequestHandler, Router } from 'express';
import { geoRouteSchema, geoSearchSchema, insightsSchema } from '../../../shared/schemas.ts';
import type { Deps } from '../app.ts';
import { currentUser } from '../lib/session.ts';
import { driverDashboard, passengerDashboard } from '../services/dashboards.ts';
import { getInsights } from '../services/insights.ts';

export function dashboardRoutes({ pool }: Deps) {
  const router = Router();
  router.get('/driver', async (req, res) => {
    res.json(await driverDashboard(pool, currentUser(req).id));
  });
  router.get('/passenger', async (req, res) => {
    res.json(await passengerDashboard(pool, currentUser(req).id));
  });
  return router;
}

export function insightsRoutes({ pool }: Deps) {
  const router = Router();
  router.get('/', async (req, res) => {
    currentUser(req);
    res.json(await getInsights(pool, insightsSchema.parse(req.query).tz));
  });
  return router;
}

/** Open to visitors, because searching for a ride does not need an account. */
export function geoRoutes({ geo }: Deps, limiter: RequestHandler) {
  const router = Router();
  router.use(limiter);
  router.get('/search', async (req, res) => {
    res.json(await geo.search(geoSearchSchema.parse(req.query).q));
  });
  router.get('/route', async (req, res) => {
    const q = geoRouteSchema.parse(req.query);
    res.json(await geo.route({ lat: q.originLat, lng: q.originLng }, { lat: q.destLat, lng: q.destLng }));
  });
  return router;
}
