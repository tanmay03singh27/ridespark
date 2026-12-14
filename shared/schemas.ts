/**
 * Validation schemas shared by the API (authoritative) and the React forms
 * (instant feedback). One definition means the client and server can never
 * disagree about what a valid ride or booking looks like.
 */
import { z } from 'zod';

const trimmed = (min: number, max: number, label: string) =>
  z.string().trim().min(min, `${label} must be at least ${min} characters`).max(max, `${label} must be at most ${max} characters`);

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

export const roleSchema = z.enum(['passenger', 'driver']);

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number')
  .optional()
  .nullable()
  .or(z.literal(''))
  .transform((value) => (value ? value : null));

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const registerSchema = z.object({
  fullName: trimmed(2, 80, 'Name'),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  password: passwordSchema,
  role: roleSchema,
  phone: phoneSchema,
});
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  password: z.string().min(1, 'Password is required'),
});
export type LoginInput = z.input<typeof loginSchema>;

export const profileUpdateSchema = z
  .object({
    fullName: trimmed(2, 80, 'Name'),
    phone: phoneSchema,
    bio: optionalText(280, 'Bio'),
    role: roleSchema,
    vehicleModel: optionalText(60, 'Vehicle model'),
    vehicleColor: optionalText(30, 'Vehicle colour'),
    vehiclePlate: optionalText(20, 'Number plate'),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type ProfileUpdateInput = z.input<typeof profileUpdateSchema>;

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema,
});

export const placeSchema = z.object({
  label: trimmed(2, 200, 'Location'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type Place = z.infer<typeof placeSchema>;

const rideFields = {
  origin: placeSchema,
  destination: placeSchema,
  pickupNotes: optionalText(200, 'Pickup notes'),
  departureAt: z.iso.datetime({ offset: true, message: 'Enter a valid departure date and time' }),
  seatsTotal: z.number({ error: 'Choose how many seats you offer' }).int('Seats must be a whole number').min(1, 'Offer at least 1 seat').max(8, 'At most 8 seats'),
  pricePerSeat: z.number({ error: 'Enter a price per seat (0 for free)' }).int('Price must be in whole rupees').min(0, 'Price cannot be negative').max(100000, 'Price is too high'),
  vehicleModel: trimmed(2, 60, 'Vehicle model'),
  vehicleColor: optionalText(30, 'Vehicle colour'),
  vehiclePlate: optionalText(20, 'Number plate'),
  notes: optionalText(500, 'Notes'),
};

/** Checks that do not depend on the clock-sensitive "must be in the future" rule. */
const differentEnds = (value: { origin?: Place; destination?: Place }) =>
  !value.origin || !value.destination ||
  !(Math.abs(value.origin.lat - value.destination.lat) < 1e-4 && Math.abs(value.origin.lng - value.destination.lng) < 1e-4);

export const rideCreateSchema = z
  .object(rideFields)
  .refine(differentEnds, { message: 'Start and destination must be different places', path: ['destination'] });
export type RideCreateInput = z.input<typeof rideCreateSchema>;

export const rideUpdateSchema = z
  .object(rideFields)
  .partial()
  .refine(differentEnds, { message: 'Start and destination must be different places', path: ['destination'] })
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type RideUpdateInput = z.input<typeof rideUpdateSchema>;

const coord = z.coerce.number().refine(Number.isFinite, 'Invalid coordinate');

/** Query-string schema for GET /api/rides. Everything is optional. */
export const rideSearchSchema = z.object({
  fromLat: coord.pipe(z.number().min(-90).max(90)).optional(),
  fromLng: coord.pipe(z.number().min(-180).max(180)).optional(),
  toLat: coord.pipe(z.number().min(-90).max(90)).optional(),
  toLng: coord.pipe(z.number().min(-180).max(180)).optional(),
  fromLabel: z.string().trim().max(200).optional(),
  toLabel: z.string().trim().max(200).optional(),
  radiusKm: z.coerce.number().min(1).max(100).default(5),
  departAfter: z.iso.datetime({ offset: true }).optional(),
  departBefore: z.iso.datetime({ offset: true }).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  minSeats: z.coerce.number().int().min(1).max(8).default(1),
  sort: z.enum(['departure', 'price', 'seats']).default('departure'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type RideSearchQuery = z.input<typeof rideSearchSchema>;

export const bookingRequestSchema = z.object({
  seats: z.number({ error: 'Choose how many seats you need' }).int().min(1, 'Request at least 1 seat').max(8, 'At most 8 seats'),
  message: optionalText(300, 'Message'),
});
export type BookingRequestInput = z.input<typeof bookingRequestSchema>;

/** Turns a ZodError into `{ field: firstMessage }` for forms and API responses. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_form';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
