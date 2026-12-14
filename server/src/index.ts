import { createApp } from './app.ts';
import { config } from './config.ts';
import { migrate } from './db/migrate.ts';
import { pool } from './db/pool.ts';

async function main() {
  // Apply pending migrations on boot so a fresh deploy is ready to serve.
  if (process.env.SKIP_MIGRATIONS !== 'true') await migrate();
  const server = createApp().listen(config.port, () => {
    console.log(`RideSpark API listening on http://localhost:${config.port}`);
  });
  const shutdown = () => {
    server.close(() => pool.end().then(() => process.exit(0)));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
