/**
 * In-app notifications. Deliberately simple: a row per event, written inside the
 * same transaction as the change it describes (so you never get a notification
 * for a booking that was rolled back). The client polls for the unread count.
 */
import type { Db } from '../db/pool.ts';
import { pool } from '../db/pool.ts';
import { notFound } from '../lib/errors.ts';
import { toNotification, type NotificationRow } from '../lib/serialize.ts';

export type NotificationType =
  | 'booking_requested'
  | 'booking_accepted'
  | 'booking_rejected'
  | 'booking_cancelled'
  | 'ride_cancelled'
  | 'ride_updated';

export async function notify(
  db: Db,
  userId: number,
  type: NotificationType,
  title: string,
  body: string,
  refs: { rideId?: number; bookingId?: number } = {},
): Promise<void> {
  await db.query(
    `INSERT INTO notifications (user_id, type, title, body, ride_id, booking_id) VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, type, title, body, refs.rideId ?? null, refs.bookingId ?? null],
  );
}

export async function listNotifications(userId: number, limit = 30) {
  const [{ rows }, unread] = await Promise.all([
    pool.query<NotificationRow>(`SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`, [userId, limit]),
    unreadCount(userId),
  ]);
  return { items: rows.map(toNotification), unread };
}

export async function unreadCount(userId: number): Promise<number> {
  const { rows } = await pool.query<{ count: number }>(`SELECT count(*) AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL`, [userId]);
  return rows[0].count;
}

export async function markRead(userId: number, id: number): Promise<void> {
  // Scoped by user_id, so one user can never mark another user's notification.
  const { rowCount } = await pool.query(`UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2`, [id, userId]);
  if (!rowCount) throw notFound('Notification not found');
}

export async function markAllRead(userId: number): Promise<void> {
  await pool.query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`, [userId]);
}
