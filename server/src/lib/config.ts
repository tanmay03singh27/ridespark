export interface Config {
  databaseUrl: string;
  jwtSecret: string;
  port: number;
  isProduction: boolean;
  /** Number of reverse proxies in front of the server; 0 when it is reached directly. */
  trustProxy: number;
  bcryptCost: number;
  /** Requests allowed per window, per client address. */
  limits: { auth: number; api: number; geo: number };
  geo: { nominatimUrl: string; osrmUrl: string; userAgent: string; minIntervalMs: number; timeoutMs: number };
}

const DEFAULT_LIMITS = { auth: 20, api: 600, geo: 60 };

export function loadEnvFile() {
  try {
    process.loadEnvFile('.env');
  } catch {
    // No .env file: hosted environments set variables directly.
  }
}

export function requireDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set. Run "npm run setup" or see .env.example.');
  return env.DATABASE_URL;
}

function positiveInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${name} must be a whole number, got "${value}"`);
  return parsed;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const jwtSecret = env.JWT_SECRET ?? '';
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters. Run "npm run setup" or see .env.example.');
  }
  return {
    databaseUrl: requireDatabaseUrl(env),
    jwtSecret,
    port: positiveInt(env.PORT, 4000, 'PORT'),
    isProduction: env.NODE_ENV === 'production',
    trustProxy: positiveInt(env.TRUST_PROXY, 0, 'TRUST_PROXY'),
    bcryptCost: 12,
    limits: { ...DEFAULT_LIMITS, auth: positiveInt(env.AUTH_RATE_LIMIT, DEFAULT_LIMITS.auth, 'AUTH_RATE_LIMIT') },
    geo: {
      nominatimUrl: env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org',
      osrmUrl: env.OSRM_URL || 'https://router.project-osrm.org',
      userAgent: env.GEO_USER_AGENT || 'ridespark/1.0 (+https://github.com/tanmay03singh27/ridespark)',
      minIntervalMs: 1000,
      timeoutMs: 6000,
    },
  };
}
