# RideSpark: technical interview guide

This guide explains how RideSpark works and why it was built this way, in the order an interviewer usually asks. File paths point to the code that does each thing.

---

## 1. Why this architecture?

**One sentence:** a React single-page app talks JSON to one Express server, which owns all business rules and stores everything in PostgreSQL.

- **One deployable.** In production Express serves the built React files *and* the API from the same origin (`server/src/app.ts`). That means one service to deploy, no CORS configuration, and first-party cookies.
- **PostgreSQL rather than a document store.** Carpooling data is relational: users have rides, rides have bookings, bookings belong to users. The hard requirement, never selling the same seat twice, needs real transactions and row locks. Postgres gives both, plus constraints that enforce rules even if the code has a bug.
- **Plain SQL, no ORM.** For this size the SQL is short, and the important parts (`FOR UPDATE`, conditional `UPDATE ... WHERE seats_available >= n`) are visible instead of hidden behind an ORM.
- **Layers.** Routes (`server/src/routes/index.ts`) only validate input and call a service. Services (`server/src/services/*.ts`) hold the rules and the SQL. Serialisers (`server/src/lib/serialize.ts`) turn rows into API responses and decide which private fields to include.
- **Shared validation.** `shared/schemas.ts` (zod) is imported by both the API and the React forms. The server is the authority; the client uses the same rules for instant feedback.

*Likely follow-up: "How would it scale?"* The API is stateless apart from the in-memory rate limiter, so you can run several instances behind a load balancer once the limiter moves to Redis. Postgres handles this load easily. The first bottleneck would be geo search, which would move to PostGIS with a spatial index.

---

## 2. How authentication works

Files: `server/src/middleware/auth.ts`, `server/src/services/users.ts`, `src/auth/AuthContext.tsx`.

1. **Registration.** The password is hashed with **bcrypt** (cost 12). Only the hash is stored, and the email is stored lowercase. A duplicate email returns 409.
2. **Session.** After login or registration, the server signs a **JWT** (HS256, 7 days, issuer `ridespark`). The token holds only the user id and a `token_version`. It goes into a cookie that is:
   - `httpOnly`, so JavaScript can't read it, which limits the damage from any XSS;
   - `SameSite=Lax`, so it isn't sent on cross-site POSTs (CSRF defence);
   - `Secure` in production, so it's only sent over HTTPS.
3. **Every request.** `requireAuth` verifies the signature, then **loads the user from the database**. A deleted user or a changed role takes effect immediately. The JWT's `token_version` must match the database. Changing the password increments it, which signs out every other device instantly.
4. **Login failures.** A wrong password and an unknown email return the same 401 message. Both take the same time, because an unknown email is still compared against a dummy hash. Attackers can't use either to discover which emails are registered.
5. **Brute force.** Sign-in and sign-up are rate-limited per IP (20 per 15 minutes by default).
6. **CSRF, belt and braces.** Every state-changing request must have `Content-Type: application/json`. A cross-site HTML form can't send that, and a cross-site `fetch` with it needs a CORS preflight that the server never approves.
7. **Roles.** `requireRole('driver')` guards ride creation and accept/reject. `requireRole('passenger')` guards booking requests. The React route guard (`src/auth/RequireAuth.tsx`) mirrors these rules for user experience, but the server is what enforces them.

*Why not localStorage?* Any script on the page can read localStorage. An httpOnly cookie can't be read by scripts at all.

---

## 3. How ride discovery works

Files: `server/src/services/rides.ts` (`searchRides`), `src/pages/FindRidesPage.tsx`, `src/components/LocationField.tsx`.

1. **Picking places.** The passenger types a place and presses Find. The browser calls `/api/geo/search`, and the server forwards it to **Nominatim** (OpenStreetMap) with the identifying User-Agent the usage policy requires. Calls are throttled to 1 per second and cached for a day. Nominatim forbids search-as-you-type, which is why there's a Find button.
2. **The query.** The filters live in the **URL query string**, so a search can be bookmarked, shared and reloaded. The page turns them into a call to `GET /api/rides`.
3. **SQL.** Only rides that are `active`, depart in the future, and have at least the requested free seats. Then:
   - **Near a place:** `km_between(...) <= radius`. That's a haversine great-circle distance SQL function from the migration, applied to both the start and the end. The default radius is 5 km, small enough that a ride going the opposite way across the city doesn't match. A test checks this.
   - **By name**, if no place was picked: `ILIKE '%text%'`, with `%` and `_` escaped so user text is matched literally.
   - **Date:** the browser converts the chosen local day into a start and end instant, which avoids timezone bugs on the server.
   - **Price, seats, sort, pagination:** `LIMIT/OFFSET` with `count(*) OVER ()` gives the total in the same query.
   - Drivers never see their own rides in search.
4. **Safety.** Every value goes in as a parameter (`$1, $2…`) through a tiny helper (`server/src/lib/sql.ts`). User text is never pasted into SQL.
5. **Comparison.** Up to 3 results can be ticked and compared on time, price, seats, distance, driving time, distance from your start, driver and vehicle.
6. **Demand signal.** Each search with a place is logged **anonymously**: rounded coordinates, labels and result count, no user id. Insights uses this to show routes people searched for but couldn't find.

---

## 4. How bookings are managed

Files: `server/src/services/bookings.ts`, `src/pages/RideDetailPage.tsx`, `src/pages/DriverPages.tsx`.

The states:

```text
               driver accepts             passenger cancels
  pending  ─────────────────────▶ accepted ─────────────────▶ cancelled  (seats returned)
     │  │                              │
     │  └── driver rejects ─▶ rejected │
     │                                 │
     └── passenger withdraws ─▶ cancelled
  driver cancels the ride: every pending/accepted booking ─▶ ride_cancelled
```

- **A seat is taken only when the driver accepts.** A pending request holds nothing. If requests held seats, one passenger could block a ride by requesting and never being answered.
- **Requesting** checks that the ride is active and in the future, isn't your own, and has enough free seats right now. It also checks that the driver hasn't already declined you. A partial unique index allows only **one live request per passenger per ride**: a double-click gives 201 then 409, never two rows.
- **Accepting or rejecting** is only possible for the driver of that ride. For anyone else the booking "doesn't exist" (404), so ids leak nothing.
- **Cancelling** an accepted booking gives the seats back in the same transaction.
- **Editing a ride** can't reduce its seats below the confirmed seats. It can't change the price after anyone is confirmed. Passengers are notified when the time or places change.
- **Notifications** are written **inside the same transaction** as the change, so a rolled-back booking never produces a notification.
- **Privacy:**
  - the driver's phone and number plate only appear for confirmed passengers;
  - a passenger's phone only appears for the driver after the driver accepts;
  - all of this is enforced in `lib/serialize.ts`, not hidden in the UI.

---

## 5. How overbooking is prevented

This is the classic race. Two accepts arrive at the same moment for a ride with 1 seat left. Each one reads "1 seat free" and both succeed. RideSpark stops it with three independent layers:

1. **Row lock.** Every operation that changes seats starts with `SELECT ... FROM rides WHERE id = $1 FOR UPDATE` inside a transaction. A second transaction touching the same ride **waits** until the first commits, then sees the updated count. Locks are always taken in the same order (ride, then booking), so two transactions can't deadlock.
2. **Conditional update.** The decrement is
   ```sql
   UPDATE rides SET seats_available = seats_available - $2
   WHERE id = $1 AND seats_available >= $2
   ```
   If not enough seats remain, no row is updated and the API returns 409.
3. **Database constraint.** `CHECK (seats_available BETWEEN 0 AND seats_total)`. Even a buggy future code path, or a manual SQL statement, can't make seats negative.

**How do you know it works?** `server/tests/bookings.test.ts` fires 8 accepts at once on a 3-seat ride. Exactly 3 succeed and 5 get 409, and the accepted seats always equal what the ride lost. To check the test itself, I temporarily replaced the locked logic with a naive read-then-write and removed the constraint. The test then failed: all 8 were accepted. So the test really catches the race.

*Why not `SERIALIZABLE` isolation?* It would also work, but it needs retry logic on serialization failures. An explicit row lock is simpler to reason about and to explain.

---

## 6. How data flows between frontend and backend

```text
React page ──useApi('/rides?…')──▶ lib/api.ts ──fetch, same-origin cookie──▶ Express
                                                                               │
             ◀── JSON (shared/types.ts shapes) ◀── serialize.ts ◀── service ◀──┘
```

- **Reading.** `src/lib/useApi.ts` loads a path and aborts the request if the page changes. It stores each result together with the path it came from, so a slow old response can never overwrite a newer one. "Loading" simply means the stored result is for a different path.
- **Writing.** Forms validate with the shared zod schema first, then call `api()` (`src/lib/api.ts`). Errors come back as `{ error: { code, message, fields } }`. The forms show `fields` next to the inputs and `message` above the form.
- **Types.** `shared/types.ts` defines the response shapes used by both sides, so a change to one side shows up as a type error on the other.
- **Session state.** `AuthContext` asks `/api/auth/me` once on load, and that endpoint returns `{ user: null }` rather than a 401. After that, the context mirrors who is signed in. The cookie itself is handled by the browser.
- **Notifications.** The app shell polls `/api/notifications/unread-count` every 30 seconds and on every page change.
- **Development.** Vite (5173) proxies `/api` to Express (4000), so it behaves like production's single origin.

---

## 7. Technical challenges solved

1. **Reconciling the brief with the repository.** The code was an analytics dashboard for another app, while the brief asked for a booking platform. I asked instead of guessing. The decision was to build the platform and keep the insights idea, but powered by real data. The synthetic simulator was removed because nothing a user did could change its numbers.
2. **Booking integrity under concurrency.** Solved with row locks, a conditional update and a CHECK constraint, and proven with a concurrent test that fails on a naive implementation (section 5).
3. **Privacy at field level.** The same ride endpoint serves strangers, pending passengers, confirmed passengers and the driver, and each gets the right fields. The serialiser decides, based on the viewer's own booking.
4. **Free map services with strict policies.** Nominatim forbids autocomplete and asks for at most 1 request per second with an identifying User-Agent. Calls are proxied server-side with throttling and caching. If routing fails, the ride is still saved with "distance unknown" instead of an invented line.
5. **A redirect race after sign-up,** found by end-to-end tests. Signing in swaps the whole page layout, which remounts the sign-up page. Its "you're already signed in" redirect then fought the "new driver → offer a ride" navigation. The fix was to decide the destination in one place.
6. **A CSS cascade bug,** found by layout checks at phone width. Custom classes outside Tailwind's layers silently beat utility classes like `hidden`, and the phone header overflowed by 85 px. Moving them into `@layer components` fixed this everywhere.
7. **Search that makes sense in a city.** A 15 km radius matched rides going the opposite way across Bengaluru. The default became 5 km, with a test.

---

## 8. Questions you might get, with short answers

- **"What happens if the driver edits the ride after I booked?"** Time and place changes are allowed, and you get a notification. Seats can't drop below confirmed seats, and the price is locked once anyone is confirmed.
- **"Can a passenger see who else is on the ride?"** No. Only the driver sees the passenger list.
- **"Where is input validated?"** In both places, from one schema. The server's check is the one that counts.
- **"Why is the JWT checked against the database every request? Isn't that the point of JWT to avoid that?"** It costs one indexed lookup. In return, role changes, deletions and password changes take effect immediately. A pure stateless JWT can't be revoked before it expires.
- **"How do you test with a real database?"** The tests run against a separate `ridespark_test` database, truncated before each test, using Supertest agents that keep cookies like a browser would.
- **"What would you build next?"** Ratings, payments, email or push notifications, and PostGIS route-corridor matching so rides passing near you mid-route are found. Also a shared rate-limit store so the app can run on several instances.
