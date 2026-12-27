import { createContext, useContext } from 'react';
import type { Me } from '../../shared/types';

export interface Session {
  /** Null when signed out. */
  user: Me | null;
  setUser(user: Me | null): void;
  signOut(): Promise<void>;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}
