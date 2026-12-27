import { type ReactNode, useEffect, useMemo, useState } from 'react';
import type { Me } from '../../shared/types';
import { ApiError, api, setSessionLostHandler } from '../lib/api';
import { type Session, SessionContext } from '../lib/session';
import { ErrorState, Loading } from './ui';

export function SessionProvider({ children }: { children: ReactNode }) {
  // undefined: not known yet.
  const [user, setUser] = useState<Me | null | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setSessionLostHandler(() => setUser(null));
    api
      .get<Me>('/auth/me')
      .then(setUser)
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) setUser(null);
        else setError(e);
      });
  }, [attempt]);

  const session = useMemo<Session>(
    () => ({
      user: user ?? null,
      setUser,
      async signOut() {
        await api.post('/auth/logout');
        setUser(null);
      },
    }),
    [user],
  );

  if (error) {
    const retry = () => {
      setError(null);
      setAttempt((n) => n + 1);
    };
    return (
      <main className="p-6">
        <ErrorState error={error} onRetry={retry} />
      </main>
    );
  }
  if (user === undefined) return <Loading />;
  return <SessionContext value={session}>{children}</SessionContext>;
}
