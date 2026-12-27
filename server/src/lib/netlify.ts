import { randomBytes } from 'node:crypto';
import type { RequestListener } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type Config, loadConfig, requireDatabaseUrl } from './config.ts';
import { createPool, type Pool } from './db.ts';

/** The key that signs session cookies. The first run makes one and keeps it in the database, so nobody has to. */
async function storedJwtSecret(pool: Pool): Promise<string> {
  const candidate = randomBytes(48).toString('base64url');
  await pool.query("INSERT INTO app_secrets (name, value) VALUES ('jwt', $1) ON CONFLICT (name) DO NOTHING", [candidate]);
  // Read back rather than trust ours: another copy of the function may have been first.
  const { rows } = await pool.query<{ value: string }>("SELECT value FROM app_secrets WHERE name = 'jwt'");
  return rows[0].value;
}

/** Settings and database for code running as a Netlify Function. */
export async function netlifySetup(env: NodeJS.ProcessEnv = process.env): Promise<{ config: Config; pool: Pool }> {
  // Netlify creates the database and sets NETLIFY_DB_URL.
  const databaseUrl = requireDatabaseUrl({ DATABASE_URL: env.NETLIFY_DB_URL });
  // Connection poolers refuse statement_timeout as a connection setting, so the limit is kept on our side.
  const pool = createPool(databaseUrl, { max: 4, statement_timeout: undefined, query_timeout: 15_000 });
  try {
    const jwtSecret = env.JWT_SECRET || (await storedJwtSecret(pool));
    const config = loadConfig({ ...env, DATABASE_URL: databaseUrl, JWT_SECRET: jwtSecret });
    // toFetchHandler is the one proxy in front of Express.
    return { config: { ...config, isProduction: true, trustProxy: 1 }, pool };
  } catch (error) {
    await pool.end();
    throw error;
  }
}

// These describe one connection, not the response, so they must not be copied.
const CONNECTION_HEADERS = ['connection', 'keep-alive', 'transfer-encoding'];

/**
 * Lets Netlify, which passes a web Request and expects a Response, call an Express app. The app listens
 * on a private port inside the function, so it runs exactly as it does everywhere else.
 */
export function toFetchHandler(app: RequestListener): (request: Request, clientIp: string) => Promise<Response> {
  const server = createServer(app).listen(0, '127.0.0.1');
  const ready = new Promise<number>((resolve, reject) => {
    server.once('listening', () => resolve((server.address() as AddressInfo).port));
    server.once('error', reject);
  });
  server.unref();

  return async (request, clientIp) => {
    const { pathname, search } = new URL(request.url);
    const headers = new Headers(request.headers);
    for (const name of [...CONNECTION_HEADERS, 'host', 'content-length']) headers.delete(name);
    // Replaced, never appended to: a visitor could otherwise pretend to be another address.
    headers.set('x-forwarded-for', clientIp);
    headers.set('x-forwarded-proto', 'https');
    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    const response = await fetch(`http://127.0.0.1:${await ready}${pathname}${search}`, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: 'manual',
    });
    const responseHeaders = new Headers(response.headers);
    for (const name of CONNECTION_HEADERS) responseHeaders.delete(name);
    return new Response(response.body, { status: response.status, headers: responseHeaders });
  };
}
