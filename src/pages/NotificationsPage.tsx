import { useEffect } from 'react';
import { Link } from 'react-router';
import { BellOff } from 'lucide-react';
import type { Notification } from '../../shared/types';
import { useAuth } from '../auth/AuthContext';
import { NOTIFICATIONS_CHANGED } from '../components/AppShell';
import { Button, EmptyState, ErrorState, PageHeader, SkeletonRows } from '../components/ui';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';
import { useApi } from '../lib/useApi';

const TONE: Record<string, string> = {
  booking_requested: 'var(--spark)',
  booking_accepted: 'var(--growth)',
  booking_rejected: 'var(--danger)',
  booking_cancelled: 'var(--text-dim)',
  ride_cancelled: 'var(--danger)',
  ride_updated: 'var(--warn)',
};

export function NotificationsPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi<{ items: Notification[]; unread: number }>('/notifications');

  useEffect(() => {
    window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
  }, [data]);

  async function markAll() {
    await api('/notifications/read-all', { method: 'POST' });
    reload();
  }

  async function open(notification: Notification) {
    if (!notification.readAt) await api(`/notifications/${notification.id}/read`, { method: 'POST' }).catch(() => undefined);
  }

  // Drivers manage a ride from its management page; passengers view the ride itself.
  const linkFor = (n: Notification) => (n.rideId ? (user?.role === 'driver' ? `/driver/rides/${n.rideId}` : `/rides/${n.rideId}`) : '#');

  return (
    <div className="page page-narrow">
      <PageHeader title="Notifications" actions={data && data.unread > 0 ? <Button variant="secondary" size="sm" onClick={() => void markAll()}>Mark all as read</Button> : undefined} />
      {loading ? <SkeletonRows rows={4} height={72} /> : error ? <ErrorState message={error.message} onRetry={reload} /> : !data?.items.length ? (
        <EmptyState icon={<BellOff size={22} />} title="No notifications yet">You’ll hear about seat requests, confirmations and ride changes here.</EmptyState>
      ) : (
        <ul className="panel divided">
          {data.items.map((n) => (
            <li key={n.id}>
              <Link to={linkFor(n)} onClick={() => void open(n)} className="flex gap-4 px-5 py-4 hover:bg-[var(--surface-hover)]" style={{ background: n.readAt ? undefined : 'var(--bg-raised)' }}>
                <span className="mt-2 w-2 h-2 rounded-full shrink-0" style={{ background: TONE[n.type] ?? 'var(--text-dim)' }} aria-hidden />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={n.readAt ? 'font-semibold' : 'font-extrabold'}>{n.title}{!n.readAt && <span className="sr-only"> (unread)</span>}</span>
                    <span className="t-small t-dim shrink-0">{timeAgo(n.createdAt)}</span>
                  </div>
                  <p className="t-small t-muted mt-0.5">{n.body}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
