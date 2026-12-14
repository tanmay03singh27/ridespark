/**
 * Express application factory. Kept separate from index.ts (which only listens on
 * a port) so tests can build an app with a stand-in geo provider.
 */
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db/pool.ts';
import { HttpError } from './lib/errors.ts';
import { PG_CHECK_VIOLATION, pgErrorCode } from './lib/sql.ts';
import { apiRouter } from './routes/index.ts';
import { OsmGeoProvider, type GeoProvider } from './services/geo.ts';

export function createApp({ geo = new OsmGeoProvider() }: { geo?: GeoProvider } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Behind one reverse proxy (Render, Railway, Nginx) so rate limiting sees the real client IP.
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // 'unsafe-inline' for styles only: React style props and Leaflet set inline styles.
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https://tile.openstreetmap.org'],
          connectSrc: ["'self'"],
        },
      },
    }),
  );
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());

  // CSRF defence: the session cookie is SameSite=Lax, and every state-changing API
  // call must be JSON. A cross-site HTML form cannot send application/json, and a
  // cross-site fetch with that header needs a CORS preflight we never approve.
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const type = req.headers['content-type'] ?? '';
      if (!type.toLowerCase().startsWith('application/json')) {
        throw new HttpError(415, 'unsupported_media_type', 'Requests must be sent as JSON');
      }
    }
    next();
  });

  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  });

  app.use('/api', apiRouter(geo));
  app.use('/api', (_req, _res) => {
    throw new HttpError(404, 'not_found', 'No such API endpoint');
  });

  // In production the same server also serves the built React app.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const distDir = [path.resolve(here, '../../dist'), path.resolve(here, '../../../dist')].find((dir) => existsSync(path.join(dir, 'index.html')));
  if (distDir) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get('/{*splat}', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}

function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  void _next;
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) } });
    return;
  }
  const bodyError = error as { type?: string; status?: number };
  if (bodyError?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'invalid_json', message: 'Request body is not valid JSON' } });
    return;
  }
  if (bodyError?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'too_large', message: 'Request body is too large' } });
    return;
  }
  if (pgErrorCode(error) === PG_CHECK_VIOLATION) {
    // A database rule caught something the service layer should have; refuse safely.
    res.status(409).json({ error: { code: 'conflict', message: 'That change would break a booking rule' } });
    return;
  }
  console.error(error);
  res.status(500).json({ error: { code: 'internal', message: 'Something went wrong on our side. Please try again.' } });
}
