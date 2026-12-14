import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import type { Role } from '../../shared/types';
import { EmptyState, LinkButton, SkeletonRows } from '../components/ui';
import { useAuth } from './AuthContext';

/**
 * Route guard. Sends visitors to sign in (remembering where they were going) and
 * explains role mismatches. The API enforces the same rules; this is for UX.
 */
export function RequireAuth({ role, children }: { role?: Role; children: ReactNode }) {
  const { user, checking } = useAuth();
  const location = useLocation();
  if (checking) return <div className="page"><SkeletonRows /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  if (role && user.role !== role) {
    return (
      <div className="page page-narrow">
        <EmptyState
          title={role === 'driver' ? 'This page is for drivers' : 'This page is for passengers'}
          action={<LinkButton to="/profile" variant="secondary">Change account type in your profile</LinkButton>}
        >
          {role === 'driver' ? 'Switch your account to a driver profile to offer and manage rides.' : 'Switch your account to a passenger profile to book seats.'}
        </EmptyState>
      </div>
    );
  }
  return <>{children}</>;
}
