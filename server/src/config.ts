/** Central place for environment configuration. Everything the server reads from env is here. */

const env = process.env;
const isProduction = env.NODE_ENV === 'production';
const isTest = env.NODE_ENV === 'test';

function required(name: string, devFallback: string): string {
  const value = env[name];
  if (value) return value;
  if (isProduction) throw new Error(`Missing required environment variable ${name}`);
  return devFallback;
}

export const config = {
  isProduction,
  isTest,
  port: Number(env.PORT ?? 4000),
  databaseUrl: required(
    'DATABASE_URL',
    isTest ? 'postgres://postgres@localhost:5432/ridespark_test' : 'postgres://postgres@localhost:5432/ridespark',
  ),
  jwtSecret: required('JWT_SECRET', 'dev-only-secret-change-me-in-production-0123456789'),
  sessionDays: Number(env.SESSION_DAYS ?? 7),
  /** Secure cookies need HTTPS; on by default in production. */
  cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProduction,
  /** Timezone used to bucket departure hours/weekdays in Insights. */
  appTimezone: env.APP_TIMEZONE ?? 'Asia/Kolkata',
  geo: {
    nominatimUrl: env.NOMINATIM_URL ?? 'https://nominatim.openstreetmap.org',
    osrmUrl: env.OSRM_URL ?? 'https://router.project-osrm.org',
    /** Nominatim's usage policy asks for an identifying User-Agent with contact details. */
    contactEmail: env.GEO_CONTACT_EMAIL ?? '',
    /** Optional ISO country codes to restrict location search, e.g. "in". */
    countryCodes: env.GEO_COUNTRY_CODES ?? '',
    timeoutMs: Number(env.GEO_TIMEOUT_MS ?? 6000),
  },
};
