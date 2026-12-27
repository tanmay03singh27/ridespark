# RideSpark build plan

## Starting point

The repo was a client-only React dashboard ("launch intelligence for FellaRide") running on
deterministic synthetic data. It had no server, database, accounts, router or tests.

## Target

A carpooling platform: drivers post trips they are already making, passengers search, request
seats and get confirmed. The original dashboard lives on under `/lab`, labelled "Synthetic demo data".

## Layout

| Folder | Contents |
|---|---|
| `src/` | React client: `pages/`, `components/`, `lib/` |
| `src/lab/` | The original dashboard, moved as is (algorithms are not edited) |
| `shared/` | zod schemas and response types used by client and server |
| `server/src/` | Express app: `routes/` (HTTP), `services/` (SQL and rules), `lib/`, `scripts/` |
| `netlify/database/migrations/` | Plain SQL, applied in filename order |
| `server/tests/` | Vitest + Supertest on a real PostgreSQL 16 database |
| `e2e/` | Playwright |

## Decisions

- **One package, not a monorepo.** One `npm ci`, one deployable service, one origin (so no CORS).
- **PostgreSQL 16 without an installer.** `npm run db:start` runs real PostgreSQL 16 binaries from an
  npm dev dependency on port 5433. Any other server works through `DATABASE_URL`.
- **Roles.** Only drivers (vehicle and plate on file) can offer rides. Any signed-in user can request a
  seat on someone else's ride. Users can switch role in their profile.
- **Price lock is permanent.** Once a ride has had one confirmation its price never changes, even if
  that booking is later cancelled.
- **Lock order is always ride, then booking**, in every transaction that touches both.
- **Money** is whole rupees per seat. The app takes no payments.
- **Calendar days and hours** use the viewer's time zone, sent by the browser.
- **External map calls never happen inside a database transaction**, so a slow route service cannot
  hold a row lock.

## Steps

Each step ends with type check, lint, tests and build, then a commit.

1. Setup and migrations
2. Auth and profile
3. Rides
4. Search
5. Bookings, with concurrency tests
6. Notifications
7. Dashboards
8. Maps
9. Insights and lab
10. Polish: responsive, keyboard and accessibility checks
11. Deployment files
12. Docs

If time runs short: cut 9, then 8, then 7. Never auth, bookings or tests.
