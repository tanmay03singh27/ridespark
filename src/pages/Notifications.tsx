import { useState } from 'react';
import { Link } from 'react-router';
import type { AppNotification } from '../../shared/types';
import { Async, Button, EmptyState, FormError, Page } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useApi } from '../lib/useApi';

export function Notifications() {
  const notifications = useApi<AppNotification[]>('/notifications');
  const [error, setError] = useState<string | null>(null);

  async function mark(path: string) {
    setError(null);
    try {
      await api.post(path);
      notifications.reload();
      window.dispatchEvent(new Event('notifications-changed'));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Page
      title="Notifications"
      actions={
        notifications.data?.some((n) => !n.readAt) && (
          <Button variant="secondary" onClick={() => void mark('/notifications/read-all')}>
            Mark all as read
          </Button>
        )
      }
    >
      <FormError message={error} />
      <Async state={notifications}>
        {(list) =>
          list.length ? (
            <ul className="space-y-3">
              {list.map((n) => (
                <li key={n.id} className="panel p-5 flex flex-wrap items-start justify-between gap-3" style={n.readAt ? undefined : { borderColor: 'var(--growth)' }}>
                  <div className="min-w-0">
                    <p className="text-[15.5px] font-extrabold">
                      {n.title}
                      {!n.readAt && <span className="badge badge-good ml-2">New</span>}
                    </p>
                    <p className="text-[14.5px] leading-relaxed mt-1 [overflow-wrap:anywhere]">{n.body}</p>
                    <p className="muted text-[13px] mt-2">
                      {formatDateTime(n.createdAt)}
                      {n.rideId && (
                        <Link
                          to={`/rides/${n.rideId}`}
                          className="link focus-ring ml-4"
                          onClick={() => {
                            if (!n.readAt) void mark(`/notifications/${n.id}/read`);
                          }}
                        >
                          View ride
                        </Link>
                      )}
                    </p>
                  </div>
                  {!n.readAt && (
                    <Button variant="secondary" aria-label={`Mark as read: ${n.title}`} onClick={() => void mark(`/notifications/${n.id}/read`)}>
                      Mark as read
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nothing yet">Requests, confirmations and changes to your rides will show up here.</EmptyState>
          )
        }
      </Async>
    </Page>
  );
}
