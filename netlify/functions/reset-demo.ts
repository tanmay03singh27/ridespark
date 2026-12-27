import type { Config } from '@netlify/functions';
import { netlifySetup } from '../../server/src/lib/netlify.ts';
import { resetDemo } from '../../server/src/services/demo.ts';
import { createGeo } from '../../server/src/services/geo.ts';

/** Every night: replaces the demo accounts, so visitors always find upcoming rides and a clean start. */
export default async () => {
  if (process.env.SEED_DEMO === 'no') return;
  const { config: settings, pool } = await netlifySetup();
  try {
    await resetDemo(pool, createGeo(settings.geo), settings.bcryptCost);
    console.log('Demo accounts reset.');
  } finally {
    await pool.end();
  }
};

// 20:30 UTC is 02:00 in India.
export const config: Config = { schedule: '30 20 * * *' };
