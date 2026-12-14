/**
 * OPTIONAL demo data for local development and screenshots: `npm run db:seed`.
 *
 * Everything is created through the same service functions the API uses (so the
 * normal validation, seat accounting and notifications apply). Demo accounts use
 * the reserved domain demo.ridespark.local. Never run this against production.
 *
 *   npm run db:seed            add demo data (refuses if it already exists)
 *   npm run db:seed -- --reset wipe ALL data first, then add demo data
 */
import { pool } from './pool.ts';
import { migrate } from './migrate.ts';
import { config } from '../config.ts';
import type { UserRow } from '../lib/serialize.ts';
import { OsmGeoProvider } from '../services/geo.ts';
import { createRide } from '../services/rides.ts';
import { acceptBooking, cancelBooking, rejectBooking, requestBooking } from '../services/bookings.ts';
import { registerUser, updateProfile } from '../services/users.ts';

const PASSWORD = 'ridespark123';

const P = {
  koramangala: { label: 'Koramangala, Bengaluru, Karnataka', lat: 12.9352, lng: 77.6245 },
  whitefield: { label: 'Whitefield, Bengaluru, Karnataka', lat: 12.9698, lng: 77.75 },
  indiranagar: { label: 'Indiranagar, Bengaluru, Karnataka', lat: 12.9784, lng: 77.6408 },
  electronicCity: { label: 'Electronic City, Bengaluru, Karnataka', lat: 12.8452, lng: 77.6602 },
  hsr: { label: 'HSR Layout, Bengaluru, Karnataka', lat: 12.9116, lng: 77.6474 },
  hebbal: { label: 'Hebbal, Bengaluru, Karnataka', lat: 13.0358, lng: 77.597 },
  airport: { label: 'Kempegowda International Airport, Bengaluru, Karnataka', lat: 13.1989, lng: 77.7068 },
  mgRoad: { label: 'MG Road, Bengaluru, Karnataka', lat: 12.9756, lng: 77.6057 },
  mysuru: { label: 'Mysuru, Karnataka', lat: 12.2958, lng: 76.6394 },
};

/** A local time N days from today at hh:mm, as ISO. */
function at(days: number, hh: number, mm = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
}

async function main() {
  if (config.isProduction) throw new Error('Refusing to seed a production database');
  await migrate(() => undefined);

  if (process.argv.includes('--reset')) {
    await pool.query('TRUNCATE notifications, bookings, rides, users, search_events RESTART IDENTITY CASCADE');
    console.log('reset: all data removed');
  } else {
    const { rows } = await pool.query(`SELECT 1 FROM users WHERE email LIKE '%@demo.ridespark.local' LIMIT 1`);
    if (rows.length) {
      console.log('Demo data already exists. Use `npm run db:seed -- --reset` to start over.');
      return;
    }
  }

  const geo = new OsmGeoProvider();
  const user = (fullName: string, handle: string, role: 'driver' | 'passenger', phone: string) =>
    registerUser({ fullName, email: `${handle}@demo.ridespark.local`, password: PASSWORD, role, phone });

  const asha = await updateProfile(await user('Asha Raman', 'asha', 'driver', '+91 98450 11223'), { vehicleModel: 'Maruti Swift', vehicleColor: 'White', vehiclePlate: 'KA 01 MJ 4821' });
  const vikram = await updateProfile(await user('Vikram Shetty', 'vikram', 'driver', '+91 99001 33445'), { vehicleModel: 'Hyundai Creta', vehicleColor: 'Grey', vehiclePlate: 'KA 03 NP 7710' });
  const meera = await user('Meera Iyer', 'meera', 'passenger', '+91 90080 55667');
  const rahul = await user('Rahul Menon', 'rahul', 'passenger', '+91 97410 77889');
  const priya = await user('Priya Nair', 'priya', 'passenger', '+91 98860 99001');

  const vehicle = (driver: UserRow) => ({ vehicleModel: driver.vehicle_model!, vehicleColor: driver.vehicle_color, vehiclePlate: driver.vehicle_plate });
  const ride = (driver: UserRow, origin: typeof P.koramangala, destination: typeof P.koramangala, departureAt: string, seatsTotal: number, pricePerSeat: number, extra: { pickupNotes?: string; notes?: string } = {}) =>
    createRide(driver, { origin, destination, departureAt, seatsTotal, pricePerSeat, pickupNotes: extra.pickupNotes ?? null, notes: extra.notes ?? null, ...vehicle(driver) }, geo);

  const r1 = await ride(asha, P.koramangala, P.whitefield, at(1, 8, 30), 3, 120, { pickupNotes: 'Forum Mall, Hosur Road entrance', notes: 'Weekday commute to ITPL. AC, no smoking.' });
  const r2 = await ride(asha, P.koramangala, P.whitefield, at(2, 8, 30), 3, 120, { pickupNotes: 'Forum Mall, Hosur Road entrance' });
  const r3 = await ride(vikram, P.indiranagar, P.airport, at(1, 5, 45), 3, 450, { pickupNotes: '100 Feet Road, near the metro station', notes: 'Room for two cabin bags each.' });
  const r4 = await ride(vikram, P.hsr, P.electronicCity, at(3, 9, 0), 4, 80);
  await ride(vikram, P.mgRoad, P.mysuru, at(5, 7, 0), 3, 400, { notes: 'Weekend trip, one stop for breakfast at Bidadi.' });
  await ride(asha, P.whitefield, P.koramangala, at(1, 18, 15), 3, 120);
  await ride(vikram, P.hebbal, P.mgRoad, at(4, 9, 15), 2, 90);
  const past = await ride(asha, P.koramangala, P.whitefield, at(1, 7, 0), 3, 120);

  // Bookings, through the real workflow.
  const b1 = await requestBooking(meera, r1.id, { seats: 1, message: 'I can be at the Forum gate by 8:25.' });
  await acceptBooking(asha, b1.id);
  await requestBooking(rahul, r1.id, { seats: 1, message: 'Is there space for a laptop bag?' });
  const b3 = await requestBooking(priya, r3.id, { seats: 2, message: 'Two of us, flight at 8:40.' });
  await acceptBooking(vikram, b3.id);
  const b4 = await requestBooking(rahul, r4.id, { seats: 1, message: null });
  await rejectBooking(vikram, b4.id);
  const b5 = await requestBooking(meera, r2.id, { seats: 1, message: null });
  await cancelBooking(meera, b5.id);
  const b6 = await requestBooking(meera, past.id, { seats: 1, message: null });
  await acceptBooking(asha, b6.id);
  const b7 = await requestBooking(rahul, past.id, { seats: 1, message: null });
  await acceptBooking(asha, b7.id);
  // Move one ride into the past so ride history and the monthly chart have something to show.
  await pool.query(`UPDATE rides SET departure_at = now() - interval '2 days' WHERE id = $1`, [past.id]);

  // A few searches, including some nobody could serve yet (shown in Insights).
  await pool.query(
    `INSERT INTO search_events (origin_label, dest_label, result_count) VALUES
       ('Jayanagar', 'Manyata Tech Park', 0), ('Jayanagar', 'Manyata Tech Park', 0),
       ('Yelahanka', 'Electronic City', 0), ('Koramangala', 'Whitefield', 2)`,
  );

  console.log(`Demo data ready. Sign in with any of these (password: ${PASSWORD}):`);
  console.log('  drivers:    asha@demo.ridespark.local, vikram@demo.ridespark.local');
  console.log('  passengers: meera@demo.ridespark.local, rahul@demo.ridespark.local, priya@demo.ridespark.local');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
