# RideSpark

A carpooling platform. Drivers post trips they are already making; passengers search, request seats and get confirmed.

## The problem

Many people drive the same way at the same time with empty seats. Matching them sounds simple, but a booking system has
to stay correct when several people act at once: two passengers must never get the same seat, a cancelled seat must come
back exactly once, and nobody's phone number should be visible before both sides agree.

## Features

- **Offer a ride**: start, destination, time, seats, price and notes. The route's distance and duration are filled in.
- **Find a ride**: by distance from start and destination, date, price and seats. Sort by time, price or seats. No account needed.
- **Request, accept, decline, cancel**: a request holds nothing. A seat is taken only when the driver accepts.
- **Privacy**: phone numbers and the number plate are visible only between a driver and a confirmed passenger.
- **Notifications** for requests, answers, cancellations and changes.
- **Dashboards** for drivers and passengers, and platform **insights**. Every number is a database query.
- **Insights lab** (`/lab`): a launch-planning dashboard running on **synthetic demo data**, kept separate from the platform.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["React client<br/>src/"]
  end
  subgraph Server["One Node process"]
    API["Express routes<br/>server/src/routes"] --> SVC["Services: rules and SQL<br/>server/src/services"]
    STATIC["Built client files"]
  end
  SHARED["zod schemas and types<br/>shared/"]
  DB[("PostgreSQL 16")]
  OSM["Nominatim and OSRM"]
  TILES["OpenStreetMap tiles"]

  UI -- "JSON + httpOnly cookie" --> API
  UI --> STATIC
  UI -- "map images" --> TILES
  SVC -- "transactions, row locks" --> DB
  SVC -- "cached, 1 request a second" --> OSM
  SHARED -.-> UI
  SHARED -.-> API
```

The client and API share one origin, so there is no CORS and the session cookie can be `SameSite=Strict`.

### How overbooking is prevented

Accepting a request runs in one transaction (`server/src/services/bookings.ts`):

1. Lock the ride row with `SELECT ... FOR UPDATE`, then the booking row. The order is always the same, so two
   transactions can never wait on each other.
2. Check that the request is still pending and the ride is still open.
3. `UPDATE rides SET seats_available = seats_available - n WHERE id = ... AND seats_available >= n`.
4. The table itself has `CHECK (seats_available BETWEEN 0 AND seats_total)` as a last line of defence.

`server/tests/concurrency.test.ts` fires simultaneous requests at a real database to verify this.

## Database

```mermaid
erDiagram
  users ||--o{ rides : drives
  users ||--o{ bookings : requests
  users ||--o{ notifications : receives
  rides ||--o{ bookings : has
  rides |o--o{ notifications : "is about"
  bookings |o--o{ notifications : "is about"
  users {
    uuid id PK
    text email UK "lowercase"
    text password_hash
    text role "driver or passenger"
    text phone
    text vehicle
    text plate
    int token_version
  }
  rides {
    uuid id PK
    uuid driver_id FK
    text origin_label "plus lat, lng"
    text dest_label "plus lat, lng"
    timestamptz departure_time
    int seats_total
    int seats_available "0 to seats_total"
    int price "whole rupees"
    bool price_locked
    text status "active or cancelled"
    float distance_km "null if unknown"
    int duration_min
  }
  bookings {
    uuid id PK
    uuid ride_id FK
    uuid passenger_id FK
    int seats
    text message
    text status "pending, accepted, rejected, cancelled"
  }
  notifications {
    uuid id PK
    uuid user_id FK
    text type
    text title
    text body
    timestamptz read_at
  }
  app_secrets {
    text name PK
    text value "session signing key"
  }
  search_events {
    bigint id PK
    numeric coordinates "rounded to 2 decimals"
    int result_count
  }
```

`search_events` has no link to a user on purpose. A partial unique index on `bookings` allows one pending or accepted
booking per passenger per ride. Migrations are plain SQL files in `netlify/database/migrations`.

## Setup

You need [Node.js](https://nodejs.org) 22.22 or newer and Git. You do **not** need to install PostgreSQL: a real
PostgreSQL 16 server comes with the development dependencies and runs on port 5433, inside this folder.

```powershell
npm install
npm run setup     # creates .env, starts PostgreSQL, applies migrations, adds demo accounts
npm run dev       # client on http://localhost:5173, API on port 4000
```

Demo accounts, all with the password `demo-ride-2026`:

| Email | Role |
|---|---|
| `driver@example.com` | driver |
| `passenger@example.com` | passenger with a confirmed trip |
| `passenger2@example.com` | passenger with a waiting request |

To use your own PostgreSQL 16, set `DATABASE_URL` in `.env`, then run `npm run db:migrate` and `npm run db:seed`.

| Command | What it does |
|---|---|
| `npm run dev` | Client and API with live reload |
| `npm run build` then `npm start` | Production build, served on http://localhost:4000 |
| `npm run db:start`, `db:stop`, `db:status` | Local PostgreSQL |
| `npm run db:migrate`, `db:seed` | Apply migrations; reset the demo accounts |
| `npm run check` | Type check, lint, API tests and build, in parallel |

After restarting your computer, run `npm run db:start` before `npm run dev`.

## Tests

```powershell
npm test                          # unit and API tests on a real PostgreSQL database
npx playwright install chromium   # once
npm run test:e2e                  # builds the client, then runs the browser tests
```

- **API tests** (Vitest, Supertest): each file gets its own database, cloned from a migrated template.
- **Browser tests** (Playwright): the full booking journey, then every screen at 390, 820 and 1366 px, checked for
  sideways scrolling, accessibility violations (axe) and blocked resources.
- Tests never call the real map services. Set `TEST_DATABASE_URL` to use another PostgreSQL server.

## Deployment

The app is set up for [Netlify](https://www.netlify.com): it serves the built client, runs the API as one function and
provides the PostgreSQL database. `netlify.toml` holds the settings.

1. In Netlify, choose **Add new project**, then **Import an existing project**, and select this repository.
2. Deploy. There is nothing to fill in: Netlify creates the database and applies the files in
   `netlify/database/migrations`, and the server makes its own key for signing sessions. (Set `JWT_SECRET` to choose it
   yourself.)
3. Open `https://<your-site>.netlify.app/api/health`. It should answer `{"status":"ok"}`.
4. Under **Functions**, open `reset-demo` and choose **Run now** to add the demo accounts. It then runs every night, so
   there are always upcoming rides. Set `SEED_DEMO` to `no` before the first deploy if you do not want them.

The free plan has a monthly allowance, and the site pauses if it runs out. Each production deploy uses part of it, so
merge changes in groups.

**Other hosts.** The same code also runs as one ordinary Node server. `render.yaml` sets it up on Render, and there is a
`Dockerfile`. Both need `DATABASE_URL` and `JWT_SECRET`, plus `TRUST_PROXY=1` behind one proxy. Set `GEO_USER_AGENT` to
your app name and a contact if you run your own copy: OpenStreetMap's policy requires a way to reach you.

## Known limits

- On Netlify's free plan the database sleeps when idle, so the first visit after a quiet spell is slower.
- Nominatim, OSRM and the OpenStreetMap tiles are shared public services meant for light use. Growing traffic needs a
  paid or self-hosted alternative.
- Rate limits, the map cache and the one-request-a-second limit for maps live in memory. They reset on restart, and on
  Netlify each running copy of the function keeps its own.
- No email: addresses are not verified, and a forgotten password cannot be reset.
- No payments, chat, ratings, identity checks or live tracking.
- A driver cannot remove one confirmed passenger, only cancel the whole ride.
- Signing out clears the cookie on that device. Changing the password is what ends every session.
- Contact details stay visible to both sides after a completed trip.
- Insights group places on a fixed grid of about 1 km, so two close points either side of a grid line count separately.
- The Dockerfile has not been built on the development machine, which has no Docker.
- The lab keeps its original look, and some of its small grey text is below the recommended contrast.

## How this was built

RideSpark was built with [Claude Code](https://claude.com/claude-code).

- **Mine:** the original launch-planning prototype, now the lab (community ranking, seed-user picker, network graph,
  growth projection, activation plan, and the colours and font used across the whole app), the product idea, and
  directing and testing the build.
- **Claude:** the platform's specification (technology choices, database design, booking rules, required tests) and its
  implementation: server, migrations, client, tests, deployment files and documentation. In the lab it changed only the
  shell (URLs, the synthetic data banner, an accessible menu). The algorithm files are unchanged, and a test pins their
  results.

Commits written with Claude Code carry a co-author line.
