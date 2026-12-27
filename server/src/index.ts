import { createApp } from './app.ts';
import { loadConfig, loadEnvFile } from './lib/config.ts';
import { createPool } from './lib/db.ts';
import { createGeo } from './services/geo.ts';

loadEnvFile();
const config = loadConfig();
const pool = createPool(config.databaseUrl);
const server = createApp({ pool, config, geo: createGeo(config.geo) }).listen(config.port, (error) => {
  if (error) throw error;
  console.log(`RideSpark is running on http://localhost:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void pool.end());
    server.closeIdleConnections();
  });
}
