/** Accounts: registration, login, profile and password changes. */
import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import type { loginSchema, passwordChangeSchema, profileUpdateSchema, registerSchema } from '../../../shared/schemas.ts';
import { pool } from '../db/pool.ts';
import { badRequest, conflict, HttpError } from '../lib/errors.ts';
import type { UserRow } from '../lib/serialize.ts';
import { PG_UNIQUE_VIOLATION, pgErrorCode, Sql } from '../lib/sql.ts';

const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS ?? 12);
// Compared against when the email doesn't exist, so a failed login takes the same
// time whether or not the account exists (avoids leaking which emails are registered).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export async function registerUser(input: z.output<typeof registerSchema>): Promise<UserRow> {
  const hash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  try {
    const { rows } = await pool.query<UserRow>(
      `INSERT INTO users (email, password_hash, full_name, phone, role) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [input.email, hash, input.fullName, input.phone, input.role],
    );
    return rows[0];
  } catch (error) {
    if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) {
      throw new HttpError(409, 'email_taken', 'An account with this email already exists', { email: 'An account with this email already exists' });
    }
    throw error;
  }
}

export async function authenticate(input: z.output<typeof loginSchema>): Promise<UserRow> {
  const { rows } = await pool.query<UserRow & { password_hash: string }>('SELECT * FROM users WHERE email = $1', [input.email]);
  const user = rows[0];
  const ok = await bcrypt.compare(input.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'invalid_credentials', 'Incorrect email or password');
  return user;
}

export async function updateProfile(user: UserRow, input: z.output<typeof profileUpdateSchema>): Promise<UserRow> {
  if (input.role && input.role !== user.role) {
    // Switching role must not strand live rides or bookings.
    if (input.role === 'passenger') {
      const { rows } = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM rides WHERE driver_id = $1 AND status = 'active' AND departure_at > now()`,
        [user.id],
      );
      if (rows[0].n > 0) throw conflict('Cancel or complete your upcoming rides before switching to a passenger account');
    } else {
      const { rows } = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM bookings b JOIN rides r ON r.id = b.ride_id
         WHERE b.passenger_id = $1 AND b.status IN ('pending', 'accepted') AND r.departure_at > now()`,
        [user.id],
      );
      if (rows[0].n > 0) throw conflict('Cancel your upcoming bookings before switching to a driver account');
    }
  }

  const columns: Record<string, string> = {
    fullName: 'full_name',
    phone: 'phone',
    bio: 'bio',
    role: 'role',
    vehicleModel: 'vehicle_model',
    vehicleColor: 'vehicle_color',
    vehiclePlate: 'vehicle_plate',
  };
  const q = new Sql();
  const sets = Object.entries(input)
    .filter(([key, value]) => key in columns && value !== undefined)
    .map(([key, value]) => `${columns[key]} = ${q.p(value)}`);
  if (!sets.length) throw badRequest('Nothing to update');
  const { rows } = await pool.query<UserRow>(
    `UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = ${q.p(user.id)} RETURNING *`,
    q.values,
  );
  return rows[0];
}

export async function changePassword(user: UserRow, input: z.output<typeof passwordChangeSchema>): Promise<UserRow> {
  const { rows } = await pool.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  if (!(await bcrypt.compare(input.currentPassword, rows[0].password_hash))) {
    throw badRequest('Current password is incorrect', { currentPassword: 'Current password is incorrect' });
  }
  const hash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
  // Bumping token_version signs out every other session for this account.
  const { rows: updated } = await pool.query<UserRow>(
    `UPDATE users SET password_hash = $2, token_version = token_version + 1, updated_at = now() WHERE id = $1 RETURNING *`,
    [user.id, hash],
  );
  return updated[0];
}
