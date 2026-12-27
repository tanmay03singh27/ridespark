import { z } from 'zod';

/** Request schemas. The client uses them for form messages, the server to reject bad input. */

const text = (label: string, min: number, max: number) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(min, min <= 1 ? `${label} is required` : `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email address'));

// bcrypt ignores everything past 72 bytes, so longer passwords are refused instead of truncated.
const newPassword = z
  .string({ error: 'Password is required' })
  .min(10, 'Password must be at least 10 characters')
  .refine((v) => new TextEncoder().encode(v).length <= 72, 'Password is too long (72 bytes at most)');

const profileShape = {
  name: text('Name', 2, 80),
  phone: z
    .string({ error: 'Phone is required' })
    .trim()
    .regex(/^\+?[0-9][0-9 ()-]{6,18}$/, 'Enter a valid phone number'),
  role: z.enum(['driver', 'passenger'], { error: 'Choose driver or passenger' }),
  vehicle: z.string().trim().max(60, 'Vehicle must be at most 60 characters').default(''),
  plate: z.string().trim().toUpperCase().max(15, 'Plate must be at most 15 characters').default(''),
};

function requireVehicleForDrivers(
  value: { role: string; vehicle: string; plate: string },
  ctx: z.RefinementCtx,
) {
  if (value.role !== 'driver') return;
  if (!value.vehicle) ctx.addIssue({ code: 'custom', path: ['vehicle'], message: 'Drivers need a vehicle' });
  if (!value.plate) ctx.addIssue({ code: 'custom', path: ['plate'], message: 'Drivers need a plate number' });
}

export const registerSchema = z
  .object({ ...profileShape, email, password: newPassword })
  .superRefine(requireVehicleForDrivers);

export const loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required').max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string({ error: 'Current password is required' }).min(1, 'Current password is required').max(200),
  newPassword,
});

export const profileSchema = z.object(profileShape).superRefine(requireVehicleForDrivers);

export const placeSchema = z.object(
  {
    label: text('Place', 1, 200),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  },
  { error: 'Choose a place from the results' },
);

const YEAR_MS = 366 * 24 * 60 * 60 * 1000;

export const rideSchema = z
  .object({
    origin: placeSchema,
    destination: placeSchema,
    departureTime: z.iso
      .datetime({ offset: true, error: 'Choose a date and time' })
      .refine((v) => Date.parse(v) > Date.now(), 'Departure must be in the future')
      .refine((v) => Date.parse(v) < Date.now() + YEAR_MS, 'Departure must be within a year'),
    seatsTotal: z
      .number({ error: 'Enter the number of seats' })
      .int('Seats must be a whole number')
      .min(1, 'Offer at least 1 seat')
      .max(8, 'Offer at most 8 seats'),
    price: z
      .number({ error: 'Enter a price, or 0 for free' })
      .int('Price must be a whole number')
      .min(0, 'Price cannot be negative')
      .max(10000, 'Price must be at most 10000'),
    notes: z.string().trim().max(500, 'Notes must be at most 500 characters').default(''),
  })
  .refine((r) => r.origin.lat !== r.destination.lat || r.origin.lng !== r.destination.lng, {
    path: ['destination'],
    message: 'Destination must be different from the start',
  });

export const bookingSchema = z.object({
  seats: z
    .number({ error: 'Enter the number of seats' })
    .int('Seats must be a whole number')
    .min(1, 'Request at least 1 seat')
    .max(8, 'Request at most 8 seats'),
  message: z.string().trim().max(300, 'Message must be at most 300 characters').default(''),
});

const timeZone = z
  .string()
  .max(64)
  // Names only, which is what browsers report. An offset such as +05:30 cannot follow clock changes.
  .regex(/^[A-Za-z]/, 'Unknown time zone')
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Unknown time zone')
  .default('Asia/Kolkata');

// Query strings arrive as text. z.coerce would turn "" into 0, so blanks are dropped first.
const queryNumber = (schema: z.ZodNumber) =>
  z.preprocess((v) => (v === '' || v === undefined ? undefined : Number(v)), schema.optional());

const latitude = queryNumber(z.number().min(-90).max(90));
const longitude = queryNumber(z.number().min(-180).max(180));
const radius = z.preprocess(
  (v) => (v === '' || v === undefined ? undefined : Number(v)),
  z.number().min(1).max(100).default(10),
);

export const PAGE_SIZE_MAX = 50;

export const searchSchema = z
  .object({
    originLat: latitude,
    originLng: longitude,
    originRadiusKm: radius,
    destLat: latitude,
    destLng: longitude,
    destRadiusKm: radius,
    date: z.preprocess((v) => (v === '' ? undefined : v), z.iso.date('Enter a valid date').optional()),
    tz: timeZone,
    maxPrice: queryNumber(z.number().int().min(0).max(10000)),
    seats: z.preprocess(
      (v) => (v === '' || v === undefined ? undefined : Number(v)),
      z.number().int().min(1).max(8).default(1),
    ),
    sort: z.enum(['time', 'price', 'seats']).default('time'),
    page: z.preprocess((v) => (v === undefined ? undefined : Number(v)), z.number().int().min(1).max(10000).default(1)),
    pageSize: z.preprocess(
      (v) => (v === undefined ? undefined : Number(v)),
      z.number().int().min(1).max(PAGE_SIZE_MAX).default(10),
    ),
  })
  .refine((q) => (q.originLat === undefined) === (q.originLng === undefined), {
    path: ['originLat'],
    message: 'Send both originLat and originLng',
  })
  .refine((q) => (q.destLat === undefined) === (q.destLng === undefined), {
    path: ['destLat'],
    message: 'Send both destLat and destLng',
  });

export const insightsSchema = z.object({ tz: timeZone });

export const geoSearchSchema = z.object({ q: text('Place', 3, 200) });

const requiredCoordinate = (limit: number) => z.preprocess((v) => (v === '' ? undefined : Number(v)), z.number().min(-limit).max(limit));

export const geoRouteSchema = z.object({
  originLat: requiredCoordinate(90),
  originLng: requiredCoordinate(180),
  destLat: requiredCoordinate(90),
  destLng: requiredCoordinate(180),
});

export const idSchema = z.uuid('Not a valid id');

export type RegisterInput = z.input<typeof registerSchema>;
export type ProfileInput = z.output<typeof profileSchema>;
export type RideInput = z.output<typeof rideSchema>;
export type BookingInput = z.output<typeof bookingSchema>;
export type SearchQuery = z.output<typeof searchSchema>;
