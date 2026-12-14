# RideSpark engineering report

Branch: `production-finalization`, from `main` at `9f8af4b` ("Initial RideSpark prototype"). Nothing has been merged into `main`.

## 1. Original project assessment

The repository was **not** an unfinished carpooling app. It was a finished front-end prototype of a *launch-intelligence dashboard* for a separate carpooling app called FellaRide. Its README said it does no booking, tracking, chat or payments.

| Aspect | Finding |
|---|---|
| Screens | 9 read-only analytics pages: Community Radar, Community Analysis, Seed Users, Network Graph, Ripple Simulator, Activation Plan, Growth, Integration, Overview |
| Data | Entirely synthetic. A seeded generator built 20 communities, 500 anonymised users, 50 routes, 100 rides and 100 requests at build time |
| Logic | Weighted "seed score", a greedy seed-group optimiser, and a "ripple" growth model whose random-activation baseline was hard-coded numbers |
| Backend / DB / auth | None. `fellarideService.ts` returned local arrays; `syncDemoData` faked latency with `setTimeout` |
| Routing | None. Page switching was `useState` in `App.tsx`, so no URLs, deep links or back button |
| Quality | Built and linted cleanly. Three algorithm files were one-line re-exports. 689 KB single JS bundle. Layout only partly responsive |
| Design | Good token base (sage canvas, forest text, orange spark, Manrope). Generic touches: all-caps eyebrows on every section, monospace numbers, hover-lift cards |

Because the brief asked for a carpooling platform but also said "don't change the fundamental purpose", I asked before building. You chose: **build the platform as the core, and keep the insights idea computed from real data**, with **Express + PostgreSQL** and the **free OpenStreetMap stack**.

## 2. Features completed

All of these are new. None existed before.

- **Authentication:** registration, login, logout, sessions, protected routes, driver and passenger roles, profile editing, password change.
- **Rides:** create, edit and cancel, with validation. Start and destination come from map search. The route, distance and driving time come from OSRM.
- **Discovery:** search by radius around picked places or by place name, plus filters for date, maximum price and seats, three sort orders, pagination, and a comparison of up to 3 rides.
- **Bookings:** request, accept, reject and cancel. Seats are tracked, overbooking is prevented, and history is kept.
- **Dashboards:** a driver view and a passenger view, every number queried from the database.
- **Notifications:** requested, accepted, rejected, passenger cancelled, ride cancelled and ride updated, with an unread badge.
- **Insights:** busiest corridors, unmet searches, and departures by hour and weekday. All are aggregates over real activity.
- **Maps:** Leaflet with OSM tiles, place search via Nominatim, routes via OSRM. Leaflet is lazy-loaded.

## 3. Features improved (carried over from the prototype)

- The **design tokens** stayed: palette and Manrope. The font is now self-hosted, which removes a third-party request on every page load. Mono numerals became tabular figures, and the uppercase eyebrows and hover-lift cards were removed.
- The **community-intelligence idea** stayed but now answers its questions from real data. Which routes have potential became "busiest corridors". Where demand is unmet became "searches with no matching ride". When the community moves became the hour and weekday charts.
- **Removed:** the synthetic generator, the seed optimiser, the ripple simulator and the FellaRide adapter. They produced numbers no real user action could change, and the brief ruled out simulated features. They remain in git history at `9f8af4b`.

## 4. Backend and database

| Item | Detail |
|---|---|
| Server | Express 5 (`server/src/app.ts`). Async errors propagate to one error handler that maps them to JSON and HTTP status codes |
| Endpoints | 30 under `/api`: auth, profile, rides, bookings, notifications, dashboards, insights, geo, health |
| Status codes | 200, 201, 204, 400 (with per-field messages), 401, 403, 404, 409 (conflicts such as full rides or duplicates), 413, 415, 429, 502 (map service down), 500 (generic message only) |
| Database | PostgreSQL, 5 tables and 3 enums (`server/migrations/001_init.sql`), foreign keys with `ON DELETE CASCADE`, CHECK constraints, a partial unique index, and a `km_between()` SQL function |
| Migrations | Small runner (`server/src/db/migrate.ts`). It applies each SQL file once, in a transaction, and also runs on server start |
| Validation | zod schemas in `shared/schemas.ts`, used by the API (authoritative) and the React forms (instant feedback) |
| Authorisation | Role checks in middleware (`requireRole`). Ownership checks live in the services, so no route can bypass them |
| Integrity | Seat changes run in transactions holding a `FOR UPDATE` lock on the ride row, and the decrement is conditional. A database CHECK makes negative seats impossible |
| Security headers | Helmet with a strict CSP: same-origin scripts, OSM tiles as the only external images |
| CSRF | SameSite=Lax cookie. Every write must be `application/json`, which a cross-site form can't send |
| Rate limiting | Sign-in, sign-up and password change are limited per IP. So is the geo proxy |

## 5. Architecture decisions

| Decision | Why | Trade-off |
|---|---|---|
| One Express service serving API + built SPA | One deploy, no CORS, cookies are first-party | Frontend and API scale together |
| Plain SQL with `pg`, no ORM | Locking and constraints are visible in the code, easy to explain | More hand-written mapping (see `lib/serialize.ts`) |
| JWT in an httpOnly cookie, user reloaded from DB every request | No token readable by scripts; role and password changes apply immediately; `token_version` revokes old sessions | One small query per request |
| Seat taken on **accept**, not on request | A passenger can't block a ride by requesting and never being answered | A passenger may request a seat that is gone by the time the driver answers. Accept then fails with a clear 409 |
| OSM calls made server-side | Required User-Agent, 1 request/second throttle, caching, provider swappable by env | Adds a hop |
| Routing failure doesn't block ride creation | Drivers aren't stuck when a free service is down | Some rides show "distance unknown" |
| Haversine in SQL, not PostGIS | No extension to install; fine at this scale | No index-assisted geo search, no "along the route" matching |
| Shared zod schemas | Client and server rules can't drift | `shared/` must stay free of browser- or Node-only code |
| Polling for notifications | Simple; no websocket infrastructure | Up to 30 seconds of delay on the badge |

## 6. Files

**Created**

- Backend: `server/migrations/001_init.sql`, plus everything under `server/src/`:
  - `index.ts`, `app.ts`, `config.ts`
  - `db/pool.ts`, `db/migrate.ts`, `db/seed.ts`
  - `middleware/auth.ts`, `routes/index.ts`
  - `services/` (7 files), `lib/` (4 files)
- Shared: `shared/schemas.ts`, `shared/types.ts`.
- Tests and tooling:
  - API tests: `server/tests/` (4 test files, helpers, setup)
  - `e2e/run.mjs`, `scripts/dev.mjs`, `vitest.config.ts`
  - `tsconfig.server.json`, `tsconfig.test.json`, `.env.example`
- Frontend:
  - `src/auth/` (2), `src/components/` (6), `src/lib/` (3)
  - `src/pages/` (11)
- Docs: `docs/ENGINEERING_REPORT.md`, `docs/INTERVIEW_GUIDE.md`, `docs/screenshots/` (10 images).

**Modified:** `README.md` (rewritten), `src/App.tsx`, `src/main.tsx`, `src/index.css`, `index.html`, `public/favicon.svg`, `vite.config.ts` (API proxy, chunk splitting), `tsconfig.app.json` (strict, include `shared`), `package.json`, `.gitignore`.

**Deleted:**

- `src/algorithms/` (6 files) and `src/data/generator.ts`
- `src/services/fellarideService.ts` and `src/types/index.ts`
- the 9 old pages, `src/components/{Common,Sidebar,TopBar}.tsx`
- unused assets: `src/assets/*`, `public/icons.svg`

## 7. Dependencies

**Added (runtime):**

- Server: `express`, `pg`, `bcryptjs`, `jsonwebtoken`, `cookie-parser`, `zod`, `helmet`, `express-rate-limit`
- Client: `react-router`, `leaflet`, `@fontsource-variable/manrope`

**Added (dev):**

- Running and testing: `tsx`, `vitest`, `supertest`, `playwright`
- Type definitions: `@types/express`, `@types/pg`, `@types/jsonwebtoken`, `@types/cookie-parser`, `@types/supertest`, `@types/leaflet`

**Removed:** `autoprefixer`, `postcss`. They were unused, since Tailwind 4's Vite plugin needs neither.

**Updated:** `npm audit fix` updated Vite within its range (8.3.0 had published dev-server advisories). `npm audit` now reports 0 vulnerabilities.

No libraries were added for state management, forms, ORM or UI kits. The small `useApi` hook and the token CSS cover what the app needs.

## 8. Testing results

All run in the build environment (Node 22, PostgreSQL 16, Chrome).

| Suite | Result |
|---|---|
| `npm test`, API integration against real Postgres | **64 / 64 passed** |
| `npm run typecheck` (app, server, tests) | clean |
| `npm run lint` (oxlint) | clean |
| `npm run build` | succeeds. Main JS chunk 431 KB (charts and map split into their own chunks) |
| `npm run test:e2e`, Chromium, 1366/820/390 px | **25 / 25 checks passed** |

**Checking the concurrency test.** I temporarily replaced the locked, conditional seat update with a naive read-then-write, and dropped the CHECK constraint. The "8 simultaneous accepts on 3 seats" test then failed, accepting all 8. So the test really does detect the race. The code and constraint were restored afterwards.

**Bugs found and fixed through testing:**

1. **Sign-up redirect race.** After sign-up, the page's "already signed in → dashboard" redirect raced the "new driver → offer a ride" navigation. The cause: signing in swaps the page layout, which remounts the page. Now one redirect decides the destination.
2. **CSS layer order.** Custom component classes were unlayered, so they beat Tailwind utilities. `hidden` on a button never applied, and the phone header overflowed by 85 px. The classes moved into `@layer components`.
3. **Map over the menu.** On phones, the Leaflet map rendered above the open menu. The map container now isolates its stacking context.
4. **Booking panel order.** On phones it sat below the map. It now follows the ride summary.
5. **Search radius.** The 15 km default matched rides going the *opposite* way across the city. The default is now 5 km, with a test.
6. **Stale form errors.** Errors stayed visible after the driver fixed a field. An empty price showed "expected number, received NaN". Both are fixed, with a test for the message.
7. **Rate limiting confirmed.** Repeated E2E runs triggered the sign-in limiter (HTTP 429), which shows it works. The limit is now configurable (`AUTH_RATE_LIMIT`) for automated runs.

**Not verified live:** the build sandbox's network allowlist blocked `nominatim.openstreetmap.org`, `router.project-osrm.org` and `tile.openstreetmap.org`. The map layer is written against those services' documented API formats. It is tested with response-shape unit tests (`parseNominatim`, `parseOsrm`) and with browser tests that answer `/api/geo/*` with sample data. It still needs one manual check with internet access: create a ride and confirm the distance and route line appear.

## 9. Remaining limitations

See "Known limitations" in the README. In short:

- no payments, emails, push notifications, ratings, chat or verification;
- one role at a time;
- no along-the-route matching;
- free OSM services need replacing for real traffic;
- rate limits are in memory;
- no password reset or email verification.

## 10. Run locally / deploy

See the README sections "Running locally" and "Deployment". Short version:

```bash
npm install && createdb ridespark && npm run db:migrate && npm run db:seed && npm run dev
```

To deploy, build with `npm ci && npm run build`, then start with `npm start` and set `DATABASE_URL` and `JWT_SECRET`.
