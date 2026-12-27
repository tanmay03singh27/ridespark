import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Config } from './lib/config.ts';
import type { Pool } from './lib/db.ts';
import { apiNotFound, errorHandler } from './lib/errors.ts';
import { loadUser } from './lib/session.ts';
import { authRoutes, profileRoutes } from './routes/auth.ts';
import { bookingRoutes, rideBookingRoutes } from './routes/bookings.ts';
import { notificationRoutes } from './routes/notifications.ts';
import { dashboardRoutes, geoRoutes, insightsRoutes } from './routes/overview.ts';
import { rideRoutes } from './routes/rides.ts';
import type { Geo } from './services/geo.ts';

export interface Deps {
  pool: Pool;
  config: Config;
  geo: Geo;
}

function limiter(limit: number, windowMs: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Too many requests. Please wait a little and try again.' } },
  });
}

const MINUTE = 60_000;

export function createApp(deps: Deps) {
  const { pool, config } = deps;
  const app = express();
  app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https://tile.openstreetmap.org'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          // Local runs use plain http; upgrading would break them.
          upgradeInsecureRequests: config.isProduction ? [] : null,
        },
      },
      // Helmet's default sends no Referer, and OpenStreetMap refuses tile requests without one.
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  const api = express.Router();
  api.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ error: { code: 'database_unavailable', message: 'Database is not reachable' } });
    }
  });
  api.use(limiter(config.limits.api, 5 * MINUTE));
  api.use(express.json({ limit: '20kb' }), cookieParser(), loadUser(pool, config));
  api.use('/auth', authRoutes(deps, limiter(config.limits.auth, 15 * MINUTE)));
  api.use('/profile', profileRoutes(deps));
  api.use('/rides/:rideId/bookings', rideBookingRoutes(deps));
  api.use('/rides', rideRoutes(deps));
  api.use('/bookings', bookingRoutes(deps));
  api.use('/notifications', notificationRoutes(deps));
  api.use('/dashboards', dashboardRoutes(deps));
  api.use('/insights', insightsRoutes(deps));
  api.use('/geo', geoRoutes(deps, limiter(config.limits.geo, 5 * MINUTE)));
  api.use(apiNotFound);
  app.use('/api', api);

  // The built client. Unknown paths get index.html so that links like /rides/123 work on reload.
  const clientDir = path.resolve('dist');
  app.use('/assets', express.static(path.join(clientDir, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(clientDir));
  app.get('/{*path}', (_req, res) => {
    res.set('Cache-Control', 'no-cache').sendFile(path.join(clientDir, 'index.html'));
  });

  app.use(errorHandler);
  return app;
}
