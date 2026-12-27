import type { NotificationType } from '../../../shared/types.ts';
import type { Db } from '../lib/db.ts';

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
