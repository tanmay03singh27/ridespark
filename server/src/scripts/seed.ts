import type { Place } from '../../../shared/types.ts';
import { loadEnvFile, loadConfig } from '../lib/config.ts';
import { createPool } from '../lib/db.ts';
import { ApiError } from '../lib/errors.ts';
import { acceptBooking, requestBooking } from '../services/bookings.ts';
import { createGeo, type Geo } from '../services/geo.ts';
import { createRide } from '../services/rides.ts';
import { register } from '../services/users.ts';

/** Demo accounts for trying the app. Running this again replaces their rides and bookings. */
const PASSWORD = 'demo-ride-2026';
const DRIVER = 'driver@example.com';
const PASSENGER = 'passenger@example.com';
const PASSENGER_TWO = 'passenger2@example.com';

const TAMBARAM: Place = { label: 'Tambaram, Chennai, Tamil Nadu', lat: 12.9249, lng: 80.1 };
const GUINDY: Place = { label: 'Guindy, Chennai, Tamil Nadu', lat: 13.0067, lng: 80.2206 };
const POTHERI: Place = { label: 'Potheri, Chengalpattu, Tamil Nadu', lat: 12.8236, lng: 80.044 };
const T_NAGAR: Place = { label: 'T Nagar, Chennai, Tamil Nadu', lat: 13.0418, lng: 80.2341 };
const SHOLINGANALLUR: Place = { label: 'Sholinganallur, Chennai, Tamil Nadu', lat: 12.901, lng: 80.2279 };

loadEnvFile();
const config = loadConfig();
if (config.isProduction && process.env.SEED_DEMO !== 'yes') {
  console.error('This creates accounts with a public password. Set SEED_DEMO=yes to run it in production.');
  process.exit(1);
}

const pool = createPool(config.databaseUrl);
const realGeo = createGeo(config.geo);
let mapsUp = true;
// Ask for real distances, but stop asking after the first failure so that seeding works offline.
const geo: Geo = {
  search: realGeo.search,
  async route(from, to) {
    if (!mapsUp) throw new ApiError(503, 'map_service_unavailable', 'Skipped after an earlier failure');
    try {
      return await realGeo.route(from, to);
    } catch (error) {
      mapsUp = false;
      throw error;
    }
  },
};

/** 08:30 in India (03:00 UTC), and so on, a number of days from now. */
function at(days: number, utcHour: number, minute = 0): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(utcHour, minute, 0, 0);
  return date.toISOString();
}

try {
  await pool.query('DELETE FROM users WHERE email = ANY($1)', [[DRIVER, PASSENGER, PASSENGER_TWO]]);
  const account = async (name: string, email: string, phone: string, car = { vehicle: '', plate: '' }) => {
    const role = car.vehicle ? ('driver' as const) : ('passenger' as const);
    const { user } = await register(pool, { name, email, phone, role, password: PASSWORD, ...car }, config.bcryptCost);
    return user.id;
  };
  const driver = await account('Demo Driver', DRIVER, '+91 00000 00001', { vehicle: 'White hatchback', plate: 'TN 00 DE 0001' });
  const passenger = await account('Demo Passenger', PASSENGER, '+91 00000 00002');
  const passengerTwo = await account('Demo Passenger Two', PASSENGER_TWO, '+91 00000 00003');

  const offer = (origin: Place, destination: Place, departureTime: string, seatsTotal: number, price: number, notes = '') =>
    createRide(pool, geo, driver, { origin, destination, departureTime, seatsTotal, price, notes });

  const morning = await offer(TAMBARAM, GUINDY, at(1, 3), 3, 60, 'Pick-up outside the railway station.');
  await offer(GUINDY, TAMBARAM, at(1, 12, 30), 3, 60);
  await offer(POTHERI, T_NAGAR, at(2, 2, 30), 4, 90, 'Room for one large bag.');
  await offer(TAMBARAM, SHOLINGANALLUR, at(3, 3, 30), 2, 50);
  const earlier = await offer(TAMBARAM, GUINDY, at(1, 3), 3, 60);

  const accept = async (ride: string, who: string, seats: number, message = '') =>
    acceptBooking(pool, driver, await requestBooking(pool, who, ride, { seats, message }));
  await accept(morning, passenger, 1, 'I will be at the main gate.');
  await requestBooking(pool, passengerTwo, morning, { seats: 1, message: 'Is there space for a laptop bag?' });

  // One completed trip. The app rightly refuses to create past rides, so it is moved back here.
  await accept(earlier, passenger, 1);
  await pool.query("UPDATE rides SET departure_time = departure_time - interval '8 days' WHERE id = $1", [earlier]);

  console.log(`Demo accounts (password for all: ${PASSWORD})`);
  for (const email of [DRIVER, PASSENGER, PASSENGER_TWO]) console.log(`  ${email}`);
  if (!mapsUp) console.log('The route service did not answer, so demo rides show "Distance unknown".');
} finally {
  await pool.end();
}
