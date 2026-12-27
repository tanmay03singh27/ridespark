import { describe, expect, it } from 'vitest';
import { migrate } from '../src/lib/migrate.ts';
import { signUp, createTestApp } from './helpers.ts';

const t = createTestApp();

describe('database', () => {
  it('has nothing left to apply on a second run', async () => {
    expect(await migrate(t.pool)).toEqual([]);
  });

  it('itself refuses impossible seat counts and duplicate open bookings', async () => {
    const { user: driver } = await signUp(t, 'driver');
    const { user: passenger } = await signUp(t, 'passenger');
    const insertRide = (available: number) =>
      t.pool.query(
        `INSERT INTO rides (driver_id, origin_label, origin_lat, origin_lng, dest_label, dest_lat, dest_lng,
                            departure_time, seats_total, seats_available, price)
         VALUES ($1, 'A', 1, 1, 'B', 2, 2, now() + interval '1 day', 3, $2, 50) RETURNING id`,
        [driver.id, available],
      );
    await expect(insertRide(4)).rejects.toThrow('rides_seats_available_check');
    await expect(insertRide(-1)).rejects.toThrow('rides_seats_available_check');

    const { rows } = await insertRide(3);
    const book = (status: string) =>
      t.pool.query('INSERT INTO bookings (ride_id, passenger_id, seats, status) VALUES ($1, $2, 1, $3)', [
        rows[0].id,
        passenger.id,
        status,
      ]);
    await book('cancelled');
    await book('pending');
    await expect(book('accepted')).rejects.toThrow('bookings_one_open_per_passenger');
  });

  it('refuses an email that is not lowercase', async () => {
    await expect(
      t.pool.query(
        "INSERT INTO users (name, email, password_hash, phone, role) VALUES ('Name', 'A@b.co', 'x', '1', 'passenger')",
      ),
    ).rejects.toThrow('users_email_check');
  });
});
