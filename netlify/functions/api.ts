import type { Config, Context } from '@netlify/functions';
import { createApp } from '../../server/src/app.ts';
import { netlifySetup, toFetchHandler } from '../../server/src/lib/netlify.ts';
import { createGeo } from '../../server/src/services/geo.ts';

async function start() {
  const { config: settings, pool } = await netlifySetup();
  return toFetchHandler(createApp({ pool, config: settings, geo: createGeo(settings.geo) }));
}

// Built once for each running copy of the function, then reused between requests.
let started: ReturnType<typeof start> | undefined;

export default async (request: Request, context: Context) => {
  started ??= start();
  try {
    return await (await started)(request, context.ip);
  } catch (error) {
    // Start again on the next request, for example if the database was still waking up.
    started = undefined;
    console.error('The API could not start:', error);
    const body = { error: { code: 'unavailable', message: 'RideSpark is starting up. Please try again in a moment.' } };
    return Response.json(body, { status: 503 });
  }
};

export const config: Config = { path: '/api/*' };
