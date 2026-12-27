import type { Config, Context } from '@netlify/functions';
import { createApp } from '../../server/src/app.ts';
import { netlifySetup, toFetchHandler } from '../../server/src/lib/netlify.ts';
import { createGeo } from '../../server/src/services/geo.ts';

// Built once for each running copy of the function, then reused between requests.
const { config: settings, pool } = netlifySetup();
const handle = toFetchHandler(createApp({ pool, config: settings, geo: createGeo(settings.geo) }));

export default (request: Request, context: Context) => handle(request, context.ip);

export const config: Config = { path: '/api/*' };
