import { loadConfig, loadEnvFile } from '../lib/config.ts';
import { createPool } from '../lib/db.ts';
import { DEMO_EMAILS, DEMO_PASSWORD, resetDemo } from '../services/demo.ts';
import { createGeo } from '../services/geo.ts';

loadEnvFile();
const config = loadConfig();
if (config.isProduction && process.env.SEED_DEMO !== 'yes') {
  console.error('This creates accounts with a public password. Set SEED_DEMO=yes to run it in production.');
  process.exit(1);
}

const pool = createPool(config.databaseUrl);
try {
  const { mapsUp } = await resetDemo(pool, createGeo(config.geo), config.bcryptCost);
  console.log(`Demo accounts (password for all: ${DEMO_PASSWORD})`);
  for (const email of DEMO_EMAILS) console.log(`  ${email}`);
  if (!mapsUp) console.log('The route service did not answer, so demo rides show "Distance unknown".');
} finally {
  await pool.end();
}
