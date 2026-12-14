# RideSpark

RideSpark is a carpooling platform. Drivers post trips they are already making and say how many seats are free. Passengers search by start, destination and day, request seats, and get confirmed by the driver. A community insights page shows which routes are busy and where people search without finding a ride.

![Find a ride](docs/screenshots/find-a-ride.png)

## Problem

Lots of cars make the same commute with empty seats, while people going the same way pay for a cab or squeeze onto transit. Matching them needs more than a list of trips:

- passengers have to find a ride that starts near them, at the right time and price;
- drivers need control over who rides with them;
- nobody should end up with a seat that was promised twice;
- phone numbers and number plates should only reach people who are actually riding together.

## Features

| Area | What works |
|---|---|
| Accounts | Sign up as a driver or passenger, sign in and out, edit profile, change password (signs out other devices), switch role when nothing is upcoming |
| Offering rides | Start and destination picked from OpenStreetMap search, departure time, seats (1 to 8), price per seat, vehicle, pickup details, notes. Live route preview with road distance and driving time |
| Managing rides | Edit or cancel your own rides. Seat count can't drop below confirmed seats; price is locked once passengers are confirmed; passengers are notified of time or place changes |
| Finding rides | Search near a start and destination (radius, default 5 km) or by place name, filter by date, maximum price and seats needed, sort by time, price or seats, paginate, compare up to 3 rides side by side |
| Booking | Request seats with a message, see status, withdraw or cancel. Drivers accept or decline. A seat is only taken when the driver accepts. Overbooking is impossible, even with simultaneous accepts |
| Dashboards | Driver: upcoming rides, requests to answer (accept/decline inline), seats filled, completed rides per month, recent rides. Passenger: confirmed, awaiting, completed and cancelled trips |
| Notifications | New request, accepted, declined, passenger cancelled, ride cancelled, ride changed. Unread badge in the navigation |
| Insights | Busiest corridors (seats offered vs requested), searches with no matching ride, departures by hour and weekday. All aggregated from real activity |
| Privacy | Driver phone and number plate only shown to confirmed passengers; passenger phone only shown to the driver after accepting; bookings visible only to the passenger and that ride's driver |

Everything in the table is covered by automated tests. The [testing](#testing) section has details.

## Technology

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, React Router | Existing stack, plus a router for real URLs and protected pages |
| Charts | Recharts | Already in the project |
| Maps | Leaflet with OpenStreetMap tiles | Free, no API key |
| Geocoding / routing | Nominatim and OSRM (OpenStreetMap), called through our API | Free, no API key; swappable via env vars |
| Backend | Node.js 22, Express 5, TypeScript | Small, well-known, same language as the frontend |
| Database | PostgreSQL 16 with `pg` and plain SQL | Transactions and row locks for booking integrity; no ORM to explain |
| Validation | zod, one schema file shared by API and forms | Client and server can't disagree |
| Auth | bcrypt password hashes, JWT in an httpOnly cookie | No token in JavaScript-readable storage |
| Tests | Vitest + Supertest against real Postgres; Playwright for end to end | Tests exercise real transactions and locks |

## Architecture

```text
 Browser (React SPA)
   │  fetch('/api/...')  credentials: same-origin, JSON only
   ▼
 Express app  ── helmet (CSP, headers) ── JSON-only guard ── rate limits on sign-in
   │
   ├── middleware/auth.ts      cookie → JWT → load user from DB (every request)
   ├── routes/index.ts         thin handlers: validate (zod) → call service → JSON
   ├── services/*.ts           business rules + ownership checks + SQL
   │      rides, bookings, users, notifications, dashboard, insights, geo
   └── db/pool.ts              pg pool, withTransaction()
          │
          ▼
     PostgreSQL  (constraints, FKs, partial unique index, CHECK on seats)

 services/geo.ts ──► Nominatim (search) / OSRM (route)   [server-side, cached, throttled]
```

In production a single Node process serves both `/api` and the built React app, so there's one service to deploy and no CORS.

### Data model

```text
users ──< rides ──< bookings >── users
  │         │          │
  └──< notifications ──┘ (each notification can point at a ride and/or booking)

search_events  (anonymous: rounded coordinates, labels, result count, no user id)
```

Key rules enforced by the database (see `server/migrations/001_init.sql`):

- `rides.seats_available BETWEEN 0 AND seats_total`, so seats can never go negative;
- one live (`pending` or `accepted`) booking per passenger per ride, as a partial unique index;
- seat, price and coordinate ranges, and lowercase unique emails.

## Folder structure

```text
server/
  migrations/001_init.sql     schema
  src/
    index.ts                  starts the server (runs pending migrations first)
    app.ts                    Express app factory, security middleware, error handler
    config.ts                 every environment variable in one place
    db/                       pool + transactions, migration runner, demo seed
    middleware/auth.ts        sessions, requireAuth, requireRole
    routes/index.ts           all HTTP endpoints
    services/                 rides, bookings, users, notifications, dashboard, insights, geo
    lib/                      errors, validation, SQL helper, serialisers (field-level privacy)
  tests/                      API integration tests (Vitest + Supertest)
shared/
  schemas.ts                  zod schemas used by API and forms
  types.ts                    API response types
src/                          React app
  auth/                       session context, route guard
  components/                 app shell, UI primitives, ride timetable, ride card, map, place picker
  pages/                      one file per screen (or a small group of related screens)
  lib/                        API client, data-loading hook, formatting
e2e/run.mjs                   Playwright end-to-end run
docs/                         screenshots, engineering report, interview guide
```

## Running locally

Prerequisites: Node.js 22.12 or newer, PostgreSQL 14 or newer.

```bash
git clone https://github.com/tanmay03singh27/ridespark.git
cd ridespark
git checkout production-finalization
npm install

# 1. Create a database
createdb ridespark

# 2. Configure (defaults work for a local Postgres with user "postgres" and no password)
cp .env.example .env        # then edit DATABASE_URL / JWT_SECRET if needed

# 3. Create tables, optionally add demo data
npm run db:migrate
npm run db:seed             # optional: demo drivers, passengers, rides and bookings

# 4. Start API (port 4000) and Vite (port 5173) together
npm run dev
```

Open <http://localhost:5173>. With the demo data you can sign in as `asha@demo.ridespark.local` (driver) or `meera@demo.ridespark.local` (passenger), password `ridespark123`.

The server reads environment variables from the shell. To load `.env` automatically, use Node's built-in flag, for example `node --env-file=.env ...`. Or export the variables, or set them in your hosting dashboard.

### Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | in production | `postgres://postgres@localhost:5432/ridespark` | PostgreSQL connection |
| `JWT_SECRET` | in production | dev-only value | Signs session tokens. Use a long random string |
| `PORT` | no | `4000` | API port |
| `DATABASE_SSL` | no | `false` | `true` for managed Postgres that needs SSL |
| `COOKIE_SECURE` | no | `true` in production | Secure cookies (HTTPS only) |
| `SESSION_DAYS` | no | `7` | Session length |
| `AUTH_RATE_LIMIT` | no | `20` | Sign-in/sign-up attempts per IP per 15 minutes |
| `BCRYPT_ROUNDS` | no | `12` | Password hashing cost |
| `APP_TIMEZONE` | no | `Asia/Kolkata` | Timezone for insights charts |
| `NOMINATIM_URL` | no | public OSM server | Geocoding endpoint |
| `OSRM_URL` | no | public OSRM demo server | Routing endpoint |
| `GEO_CONTACT_EMAIL` | recommended | none | Sent in the User-Agent, as Nominatim's usage policy asks |
| `GEO_COUNTRY_CODES` | no | none | Restrict place search, e.g. `in` |
| `TRUST_PROXY` | no | `1` | Reverse proxies in front of the app (for client IPs) |

No paid API keys are needed. See [Maps](#maps-and-location) for the limits of the free services.

### Database setup

Migrations are plain SQL files in `server/migrations`, applied in order and recorded in `schema_migrations`. `npm run db:migrate` applies pending ones; the server also applies them on start (set `SKIP_MIGRATIONS=true` to disable). To start over locally: `npm run db:seed -- --reset` (deletes all data, then adds demo data).

## Testing

```bash
# API integration tests (needs a database called ridespark_test)
createdb ridespark_test
npm test

# Type checks and lint
npm run typecheck
npm run lint

# End to end in a real browser, against a running server
npx playwright install chromium     # once
npm run build && npm start           # in another terminal; set JWT_SECRET, COOKIE_SECURE=false for http
npm run db:seed                      # the comparison step needs at least two rides
BASE_URL=http://localhost:4000 npm run test:e2e
```

**API tests (64):** registration and login, including wrong credentials and duplicate email. Sessions, including tampered cookies and password change signing out other devices. Profile and role switching rules. Ride creation with 9 invalid-input cases. Edit and cancel permissions, including another driver getting 403. Search by radius, text, date, price, seats, sort and pagination. Booking request, accept, reject and cancel. Privacy of phone numbers and plates. Dashboards, insights and notifications. And four concurrency tests:

- 8 simultaneous accepts on a 3-seat ride: exactly 3 succeed;
- 5 simultaneous duplicate requests: exactly 1 succeeds;
- interleaved cancel and accept requests: seats stay consistent;
- a direct SQL attempt at negative seats is refused by the database.

**End to end (25 checks):** the whole driver and passenger journey in Chromium:

- sign up, then offer, edit, find, filter and compare rides;
- request, accept and cancel a booking, with notifications and privacy checks along the way;
- layout checks at 1366, 820 and 390 px wide, including no horizontal overflow and a working mobile menu.

The E2E script answers the browser's `/api/geo/*` calls with sample data, so it can run without internet access. Everything else hits the real server and database.

## Deployment

The app deploys as one Node service plus one PostgreSQL database. On [Render](https://render.com), for example:

1. Create a PostgreSQL instance and copy its internal connection string.
2. Create a Web Service from this repository and branch:
   - Build command: `npm ci && npm run build`
   - Start command: `npm start`
   - Environment: `DATABASE_URL`, `JWT_SECRET` (long random), `GEO_CONTACT_EMAIL`. Add `DATABASE_SSL=true` if you use an external connection string.
3. Deploy. Migrations run on start, and the service serves both the API and the frontend.

Railway, Fly.io or any VPS work the same way: build, then run `npm start` (which sets `NODE_ENV=production`) with those variables. Behind HTTPS, cookies are marked `Secure` automatically.

## Maps and location

- **Map tiles:** Leaflet draws OpenStreetMap tiles with attribution.
- **Place search:** goes through `GET /api/geo/search` to Nominatim. Nominatim's policy forbids search-as-you-type, so users type a place and press Enter or **Find**.
- **Routes:** the server asks OSRM for the road route when a ride is created or its places change. It stores the distance, the driving time and a simplified route line.
- **When routing is down:** the ride is still saved, with the distance shown as unknown. No line is drawn between the points, because RideSpark never draws a made-up route.
- **Search distance:** "within N km" search uses great-circle distance between the coordinates passengers picked and the ride's start and end points.

The public Nominatim, OSRM and tile servers are free but rate-limited and not meant for heavy production use. Point `NOMINATIM_URL` and `OSRM_URL` at self-hosted or commercial instances before real traffic. The tile URL is in `src/components/RouteMap.tsx`.

## Screenshots

| | |
|---|---|
| ![Home](docs/screenshots/home.png) | ![Ride detail](docs/screenshots/ride-detail.png) |
| ![Offer a ride](docs/screenshots/offer-a-ride.png) | ![Driver dashboard](docs/screenshots/driver-dashboard.png) |
| ![Manage ride](docs/screenshots/manage-ride.png) | ![Community insights](docs/screenshots/community-insights.png) |
| ![Phone: ride detail](docs/screenshots/phone-ride-detail.png) | ![Phone: driver dashboard](docs/screenshots/phone-driver-dashboard.png) |

The screenshots come from the E2E run in a sandbox that couldn't reach OpenStreetMap. That's why map tiles are blank and seeded rides show "Road distance unavailable". With internet access, tiles, routes and distances appear.

## Known limitations

- **Payments:** none. Passengers pay drivers directly, and the UI says so.
- **Notifications:** in-app only, and the unread count is polled every 30 seconds. There are no emails, push notifications or websockets.
- **Accounts:** a user is a driver or a passenger at any one time. They can switch when nothing is upcoming.
- **Ride status:** there's no explicit "completed" step. A ride counts as completed once its departure time has passed.
- **Not built:** ratings, reviews, chat, identity or licence verification, and stops along the way.
- **Search geometry:** search matches start and end points within a radius. It doesn't detect rides that pass near you mid-route. PostGIS with route corridors would be the next step.
- **Map services:** they depend on the free OpenStreetMap services described above. Live geocoding, routing and tiles were not verified from the build sandbox, which had no access to those hosts. They are covered by response-shape tests and browser tests with stand-in data.
- **Rate limiting:** limits are kept in memory per server process. Multiple instances would need a shared store such as Redis.
- **Account management:** there's no email verification, password reset or account deletion yet.

## More

- [Engineering report](docs/ENGINEERING_REPORT.md): what was there, what changed, and why
- [Interview guide](docs/INTERVIEW_GUIDE.md): how each part works, in plain words
