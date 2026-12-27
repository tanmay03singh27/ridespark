import bcrypt from 'bcrypt';
import type { z } from 'zod';
import type { ProfileInput, registerSchema } from '../../../shared/schemas.ts';
import type { Me } from '../../../shared/types.ts';
import type { Pool } from '../lib/db.ts';
import { isUniqueViolation, withTransaction } from '../lib/db.ts';
import { ApiError, conflict, unauthorized } from '../lib/errors.ts';

export const ME_COLUMNS = 'id, name, email, phone, role, vehicle, plate';

export function toMe(row: Me): Me {
  const { id, name, email, phone, role, vehicle, plate } = row;
  return { id, name, email, phone, role, vehicle, plate };
}

interface SessionUser {
  user: Me;
  tokenVersion: number;
}

export async function register(
  pool: Pool,
  input: z.output<typeof registerSchema>,
  bcryptCost: number,
): Promise<SessionUser> {
  const hash = await bcrypt.hash(input.password, bcryptCost);
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, phone, role, vehicle, plate)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${ME_COLUMNS}, token_version`,
      [input.name, input.email, hash, input.phone, input.role, input.vehicle || null, input.plate || null],
    );
    return { user: toMe(rows[0]), tokenVersion: rows[0].token_version };
  } catch (error) {
    if (isUniqueViolation(error, 'users_email_key')) {
      throw conflict('email_taken', 'An account with this email already exists');
    }
    throw error;
  }
}

let decoyHash: Promise<string> | undefined;

export async function login(pool: Pool, email: string, password: string, bcryptCost: number): Promise<SessionUser> {
  const { rows } = await pool.query(
    `SELECT ${ME_COLUMNS}, password_hash, token_version FROM users WHERE email = $1`,
    [email],
  );
  const row = rows[0];
  // Compare against a decoy when there is no such user, so timing does not reveal which emails exist.
  decoyHash ??= bcrypt.hash('decoy', bcryptCost);
  const matches = await bcrypt.compare(password, row?.password_hash ?? (await decoyHash));
  if (!row || !matches) throw unauthorized('Wrong email or password');
  return { user: toMe(row), tokenVersion: row.token_version };
}

/** Returns the new token version. Every session issued before the change stops working. */
export async function changePassword(
  pool: Pool,
  userId: string,
  currentPassword: string,
  newPassword: string,
  bcryptCost: number,
): Promise<number> {
  const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
  const oldHash: string = rows[0].password_hash;
  if (!(await bcrypt.compare(currentPassword, oldHash))) {
    throw new ApiError(400, 'wrong_password', 'Your current password is not correct');
  }
  const hash = await bcrypt.hash(newPassword, bcryptCost);
  // Matching the old hash makes two simultaneous changes safe: the second one finds no row.
  const updated = await pool.query(
    `UPDATE users SET password_hash = $3, token_version = token_version + 1, updated_at = now()
     WHERE id = $1 AND password_hash = $2 RETURNING token_version`,
    [userId, oldHash, hash],
  );
  if (!updated.rows[0]) throw conflict('password_changed', 'Your password was just changed. Please sign in again.');
  return updated.rows[0].token_version;
}

export async function updateProfile(pool: Pool, userId: string, input: ProfileInput): Promise<Me> {
  return withTransaction(pool, async (client) => {
    // createRide takes a share lock on the same row, so a role change cannot slip past a new ride.
    const { rows } = await client.query('SELECT role FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (rows[0].role === 'driver' && input.role === 'passenger') {
      const upcoming = await client.query(
        `SELECT 1 FROM rides WHERE driver_id = $1 AND status = 'active' AND departure_time > now() LIMIT 1`,
        [userId],
      );
      if (upcoming.rowCount) {
        throw conflict('has_upcoming_rides', 'Cancel your upcoming rides before switching to passenger');
      }
    }
    const updated = await client.query(
      `UPDATE users SET name = $2, phone = $3, role = $4, vehicle = $5, plate = $6, updated_at = now()
       WHERE id = $1 RETURNING ${ME_COLUMNS}`,
      [userId, input.name, input.phone, input.role, input.vehicle || null, input.plate || null],
    );
    return toMe(updated.rows[0]);
  });
}
