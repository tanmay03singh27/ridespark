import type { AppNotification, NotificationType } from '../../../shared/types.ts';
import type { Db } from '../lib/db.ts';
import { notFound } from '../lib/errors.ts';

interface NewNotification {
  type: NotificationType;
  title: string;
  body: string;
  rideId: string;
  bookingId?: string;
}

/** Call inside the transaction that caused the event, so both are saved or neither is. */
export async function notify(db: Db, userIds: string[], n: NewNotification): Promise<void> {
  if (!userIds.length) return;
  await db.query(
    `INSERT INTO notifications (user_id, type, title, body, ride_id, booking_id)
     SELECT user_id, $2, $3, $4, $5, $6 FROM unnest($1::uuid[]) AS user_id`,
    [userIds, n.type, n.title, n.body, n.rideId, n.bookingId ?? null],
  );
}

const COLUMNS = `id, type, title, body, ride_id AS "rideId", booking_id AS "bookingId",
  read_at AS "readAt", created_at AS "createdAt"`;

export async function listNotifications(db: Db, userId: string): Promise<AppNotification[]> {
  const { rows } = await db.query<AppNotification>(
    `SELECT ${COLUMNS} FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT 100`,
    [userId],
  );
  return rows;
}

export async function countUnread(db: Db, userId: string): Promise<number> {
  const { rows } = await db.query<{ unread: number }>(
    'SELECT count(*)::int AS unread FROM notifications WHERE user_id = $1 AND read_at IS NULL',
    [userId],
  );
  return rows[0].unread;
}

/** Someone else's notification looks the same as a missing one. */
export async function markRead(db: Db, userId: string, id: string): Promise<void> {
  const { rowCount } = await db.query(
    'UPDATE notifications SET read_at = coalesce(read_at, now()) WHERE id = $1 AND user_id = $2',
    [id, userId],
  );
  if (!rowCount) throw notFound('Notification');
}

export async function markAllRead(db: Db, userId: string): Promise<void> {
  await db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [userId]);
}
