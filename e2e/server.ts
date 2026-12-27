import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server/src/app.ts';
import { createPool } from '../server/src/lib/db.ts';
import { migrate } from '../server/src/lib/migrate.ts';
import { createGeo } from '../server/src/services/geo.ts';
import { ADMIN_URL, databaseUrl } from '../server/tests/database.ts';

/**
 * Serves the built client and the real API on a fresh database. Only the two map services are
 * replaced, by the small stub below, so test runs never add load to OpenStreetMap.
 */
const DATABASE = 'ridespark_e2e';
const PLACES = [
  { display_name: 'Tambaram, Chennai, Tamil Nadu, India', lat: '12.9249', lon: '80.1000' },
  { display_name: 'Guindy, Chennai, Tamil Nadu, India', lat: '13.0067', lon: '80.2206' },
];

const maps = createServer((req, res) => {
  const url = new URL(req.url!, 'http://stub');
  res.setHeader('Content-Type', 'application/json');
  if (url.pathname === '/search') {
    const q = url.searchParams.get('q')!.toLowerCase();
    return void res.end(JSON.stringify(PLACES.filter((p) => p.display_name.toLowerCase().includes(q))));
  }
  const coordinates = [[80.1, 12.9249], [80.15, 12.95], [80.2206, 13.0067]];
  res.end(JSON.stringify({ code: 'Ok', routes: [{ distance: 18_200, duration: 2_100, geometry: { coordinates } }] }));
});
await new Promise<void>((resolve) => maps.listen(0, '127.0.0.1', resolve));
const mapsUrl = `http://127.0.0.1:${(maps.address() as AddressInfo).port}`;

const admin = createPool(ADMIN_URL);
await admin.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
await admin.query(`CREATE DATABASE ${DATABASE}`);
await admin.end();

const pool = createPool(databaseUrl(DATABASE));
await migrate(pool);

const geo = { nominatimUrl: mapsUrl, osrmUrl: mapsUrl, userAgent: 'e2e', minIntervalMs: 0, timeoutMs: 2000 };
const config = {
  databaseUrl: databaseUrl(DATABASE),
  jwtSecret: 'e2e-secret-e2e-secret-e2e-secret-e2e-secret',
  port: Number(process.env.PORT),
  isProduction: false,
  trustProxy: 0,
  bcryptCost: 4,
  limits: { auth: 1000, api: 10_000, geo: 1000 },
  geo,
};
createApp({ pool, config, geo: createGeo(geo) }).listen(config.port, () => console.log('ready'));
