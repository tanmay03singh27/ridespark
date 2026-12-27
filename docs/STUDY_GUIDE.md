# Study guide

How RideSpark works, in simple words, with links to the exact code. Line numbers are correct as of this commit.

## 1. The parts

**Client** (`src/`). A React app. `src/main.tsx` lists every page and its address. Pages are in `src/pages`, reusable
pieces in `src/components`. `src/lib/api.ts` is the only file that talks to the server. `src/lib/useApi.ts` loads data and
reports one of three states: loading, failed or loaded.

**Shared** (`shared/`). `schemas.ts` describes valid input once. The client uses it to show messages next to fields; the
server uses it to refuse bad requests. `types.ts` describes what the server sends back.

**Server** (`server/src/`). Three layers:

- `app.ts` puts the request pipeline together: security headers, rate limit, JSON, cookies, user, routes, errors.
- `routes/` is thin. Each handler checks who is asking, checks the input, calls a service and sends the answer.
- `services/` holds the rules and the SQL.

**Database** (`netlify/database/migrations/`). Plain SQL files. `lib/migrate.ts` applies the ones that have not run yet and
remembers them in a `schema_migrations` table.

**Sessions** (`server/src/lib/session.ts`). After sign-in, the browser holds a signed token in a cookie that JavaScript
cannot read. On every request the server checks the signature, then loads the user from the database.

**Maps** (`server/src/services/geo.ts`). The browser asks our server, and our server asks OpenStreetMap services. In
between are a cache and a queue that starts at most one request a second.

**Notifications** (`server/src/services/notifications.ts`). Rows written in the same transaction as the event they
describe. The header asks for the unread count every 30 seconds.

**Lab** (`src/lab/`). The original dashboard, running entirely in the browser on made-up data. It never calls the server.

**Tests**. `server/tests` calls the real API on a real database. `e2e` drives a real browser.

## 2. One booking, from click to database

A passenger asks for 2 seats and the driver accepts.

### The request

1. **Click.** *Send request* submits the form in [RideDetailsPage.tsx:152](../src/pages/RideDetailsPage.tsx#L152).
2. **Check in the browser.** `submit` runs `bookingSchema`
   ([schemas.ts:97](../shared/schemas.ts#L97), [form.ts:29](../src/lib/form.ts#L29)). Bad input stops here with a message.
3. **Send.** [api.ts:23](../src/lib/api.ts#L23) posts `{"seats":2,"message":"..."}` to `/api/rides/<id>/bookings`. The
   browser attaches the session cookie by itself.
4. **Pipeline.** [app.ts:66-67](../server/src/app.ts#L66-L67): rate limit, parse JSON, read the cookie, load the user.
5. **Route.** [routes/bookings.ts:16](../server/src/routes/bookings.ts#L16) requires a user (or 401) and runs the same
   schema again, because anyone can call the API without our form.
6. **Service.** [bookings.ts:47](../server/src/services/bookings.ts#L47) opens a transaction and locks the ride. It refuses
   the driver's own ride (403), a cancelled or departed ride (409) and more seats than are free (409).
7. **Insert.** A row goes into `bookings` with status `pending`. If this passenger already has an open booking here, the
   unique index at [001_init.sql:58](../netlify/database/migrations/001_init.sql#L58) rejects it, and the service turns that into a 409.
8. **Notify.** A row for the driver goes into `notifications`. `COMMIT` saves both rows together.

`seats_available` has not changed: a request holds nothing.

### The accept

9. **Click.** *Accept* calls [RideRequests.tsx:15](../src/components/RideRequests.tsx#L15), which posts to
   `/api/bookings/<id>/accept`.
10. **Lock.** [bookings.ts:25](../server/src/services/bookings.ts#L25) locks the ride, then the booking. Any other accept,
    cancel or edit on this ride now waits.
11. **Check.** [bookings.ts:86-88](../server/src/services/bookings.ts#L86-L88): is this the driver, is the request still
    pending, is the ride still open?
12. **Take the seats.** [bookings.ts:93](../server/src/services/bookings.ts#L93) subtracts 2 only if at least 2 are free. The
    same statement locks the price for good.
13. **Finish.** The booking becomes `accepted`, the passenger gets a notification, and `COMMIT` releases the locks.
14. **See it.** When the passenger next loads the ride, the query in [rides.ts:218](../server/src/services/rides.ts#L218)
    finds an accepted booking and includes the driver's phone and plate.

## 3. 25 interview questions

**1. How do you prevent overbooking?**
Every accept locks the ride row first, so accepts on one ride run one at a time. Behind that are a conditional update and a
database `CHECK`. See [bookings.ts:83](../server/src/services/bookings.ts#L83).

**2. Why three layers when one lock is enough?**
Each covers a different mistake. If someone later forgets the lock, the conditional update still refuses. If someone forgets
both, the `CHECK` at [001_init.sql:39](../netlify/database/migrations/001_init.sql#L39) refuses.

**3. What does `SELECT ... FOR UPDATE` do?**
It reads a row and locks it until the transaction ends. Others who want the same lock wait, then see the newest version. See
[rides.ts:63](../server/src/services/rides.ts#L63).

**4. How do you avoid deadlocks?**
A deadlock needs two transactions that take the same locks in opposite orders. Here the order is always ride, then booking.
See [bookings.ts:25](../server/src/services/bookings.ts#L25).

**5. You read the booking before locking the ride. Is that safe?**
Yes. That read only finds the ride's id, and a booking never moves to another ride. The status is read again after locking.

**6. How do you make sure cancelling returns seats only once?**
Under the lock, a booking that is already cancelled is refused, so a second cancel never reaches the seat update. See
[bookings.ts:126](../server/src/services/bookings.ts#L126).

**7. How do you stop duplicate requests?**
A partial unique index covers only pending and accepted rows. A passenger can ask again after a cancellation but never has two
open requests. See [001_init.sql:58](../netlify/database/migrations/001_init.sql#L58).

**8. Why not just check for an existing booking first?**
Two identical requests could both check before either inserts. The index decides inside the database, where that gap does not exist.

**9. How did you test concurrency?**
`Promise.all` sends simultaneous requests to the real API on a real PostgreSQL. See
[concurrency.test.ts:28](../server/tests/concurrency.test.ts#L28). As a check on the tests, removing the row locks made 4 of
the 6 fail; the other 2 passed thanks to the conditional update and the unique index.

**10. Why does a pending request not hold a seat?**
Otherwise one person could block a ride by asking and never being answered. The cost is that an accept can fail because the
ride filled up, and the driver then sees why.

**11. How are passwords stored?**
As bcrypt hashes with cost 12. bcrypt reads only 72 bytes, so longer passwords are refused instead of silently cut. See
[users.ts:21](../server/src/services/users.ts#L21) and [schemas.ts](../shared/schemas.ts).

**12. Why is the token in a cookie and not in localStorage?**
Any script on the page can read localStorage. An `httpOnly` cookie cannot be read by JavaScript, so injected code cannot steal
it. See [session.ts:21](../server/src/lib/session.ts#L21).

**13. How do you handle CSRF?**
The cookie is `SameSite=Strict`, so browsers do not send it on requests that come from other sites. The API also reads only
JSON bodies, which a plain HTML form cannot send.

**14. A JWT cannot be revoked. How does a password change sign out other devices?**
The token carries a version number that must match `users.token_version`. Changing the password raises it, so old tokens stop
matching. See [users.ts:59](../server/src/services/users.ts#L59) and [session.ts:50](../server/src/lib/session.ts#L50).

**15. If you read the user on every request, why use a JWT at all?**
Fair point: a random session id in a table would work just as well. The JWT lets forged or expired cookies be refused without a
query, and the lookup means role changes apply at once.

**16. How do you keep phone numbers private?**
The query result is only turned into contact details when the booking status is `accepted`. The client never receives them
otherwise. See [rides.ts:218](../server/src/services/rides.ts#L218) and the raw-text checks in
[privacy.test.ts](../server/tests/privacy.test.ts).

**17. How do you prevent SQL injection?**
Values always travel separately from the SQL, as `$1`, `$2`. Sort order cannot be a parameter, so it is picked from a fixed list.
See [search.ts:16](../server/src/services/search.ts#L16).

**18. How does the distance search work?**
A simple latitude range removes most rides cheaply and can use an index. The haversine formula then measures the rest exactly.
See [search.ts](../server/src/services/search.ts) and [003_distance_function.sql](../netlify/database/migrations/003_distance_function.sql).

**19. What happens when the map service is down?**
The ride is saved with no distance, and the page says "Distance unknown". See [rides.ts:79](../server/src/services/rides.ts#L79).

**20. Why call the map service before the transaction?**
It can take seconds. Inside a transaction, those seconds would be spent holding a database connection, and on an edit a lock that
blocks everyone else on that ride. See [rides.ts:88](../server/src/services/rides.ts#L88).

**21. How do you respect the one request a second rule?**
A queue starts tasks at least a second apart, identical requests share one call, and answers are cached for a day. When ten are
waiting, new ones are refused. See [geo.ts:41](../server/src/services/geo.ts#L41) and [geo.ts:59](../server/src/services/geo.ts#L59).

**22. How do errors reach the user without leaking details?**
Only `ApiError` and validation messages are shown. Everything else is logged and becomes a plain 500. See
[errors.ts](../server/src/lib/errors.ts).

**23. Why no ORM?**
The hard part of this app is locking and conditional updates, which are clearest in SQL. The cost is writing row mapping by hand,
as in [rides.ts:38](../server/src/services/rides.ts#L38).

**24. How can API tests run in parallel on one database server?**
Setup migrates one template database. Each test file clones it, uses its own copy and drops it. See
[helpers.ts](../server/tests/helpers.ts) and [global-setup.ts](../server/tests/global-setup.ts).

**25. What would you change for many more users?**
Move rate limits and the map cache to shared storage such as Redis so several servers can run, replace the public map services, and
use a geographic index such as PostGIS for search. Email verification and password reset would come before any of those.

## 4. Try it yourself

- Remove `FOR UPDATE` in `server/src/services/rides.ts` and `bookings.ts`, run
  `npx vitest run server/tests/concurrency.test.ts`, and watch what breaks. Then put it back with `git checkout server/src`.
- Sign in as the demo driver and passenger in two browsers and follow a booking on both sides.
