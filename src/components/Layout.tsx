import { Bell, Menu, X, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useApi } from '../lib/useApi';
import { useSession } from '../lib/session';
import { Button, ButtonLink } from './ui';

const POLL_MS = 30_000;

function useUnreadCount(signedIn: boolean) {
  const { pathname } = useLocation();
  const { data, reload } = useApi<{ unread: number }>(signedIn ? '/notifications/unread-count' : null);
  useEffect(() => {
    if (!signedIn) return;
    reload();
    const timer = setInterval(() => {
      if (!document.hidden) reload();
    }, POLL_MS);
    // Sent by the notifications page as soon as something is marked read.
    window.addEventListener('notifications-changed', reload);
    return () => {
      clearInterval(timer);
      window.removeEventListener('notifications-changed', reload);
    };
  }, [signedIn, pathname, reload]);
  return data?.unread ?? 0;
}

export function Layout() {
  const { user, signOut } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const unread = useUnreadCount(user !== null);
  const [openAt, setOpenAt] = useState<string | null>(null);
  const main = useRef<HTMLElement>(null);
  const lastPath = useRef(location.pathname);

  // The menu belongs to the page it was opened on, so navigating closes it.
  const menuOpen = openAt === location.key;

  // Screen reader users should hear the new page, not stay on the link they pressed.
  useEffect(() => {
    if (lastPath.current === location.pathname) return;
    lastPath.current = location.pathname;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  const links = [
    { to: '/rides', label: 'Find a ride', end: true },
    ...(user?.role === 'driver'
      ? [
          { to: '/rides/new', label: 'Offer a ride' },
          { to: '/my/rides', label: 'My rides' },
        ]
      : []),
    ...(user
      ? [
          { to: '/my/bookings', label: 'My bookings' },
          { to: `/dashboard/${user.role}`, label: 'Dashboard' },
          { to: '/insights', label: 'Insights' },
        ]
      : []),
    { to: '/lab', label: 'Lab' },
  ];

  const navLink = ({ isActive }: { isActive: boolean }) =>
    `focus-ring rounded-full px-3 py-2.5 text-[14px] font-bold whitespace-nowrap ${isActive ? 'badge-good' : 'muted hover:underline'}`;

  const account = user ? (
    <>
      <NavLink to="/profile" className={navLink}>
        Profile
      </NavLink>
      <Button variant="secondary" onClick={() => void signOut().then(() => navigate('/'))}>
        Sign out
      </Button>
    </>
  ) : (
    <>
      <NavLink to="/signin" className={navLink}>
        Sign in
      </NavLink>
      <ButtonLink to="/signup">Sign up</ButtonLink>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="border-b sticky top-0 z-[1100]" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center gap-2">
          <Link to="/" className="focus-ring rounded-lg flex items-center gap-2 mr-auto lg:mr-4">
            <Zap size={24} color="var(--spark)" strokeWidth={2.6} aria-hidden />
            <span className="text-[20px] font-extrabold tracking-[-0.05em]">RideSpark</span>
          </Link>
          <nav aria-label="Main" className="hidden lg:flex items-center gap-1 mr-auto">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={navLink}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          {user && (
            <Link
              to="/notifications"
              className="focus-ring relative grid place-items-center w-11 h-11 rounded-full"
              aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
            >
              <Bell size={20} aria-hidden />
              {unread > 0 && (
                <span
                  aria-hidden
                  className="absolute top-0.5 right-0 min-w-5 h-5 px-1 rounded-full grid place-items-center text-[11px] font-extrabold text-white"
                  style={{ background: 'var(--danger-text)' }}
                >
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </Link>
          )}
          <div className="hidden lg:flex items-center gap-2">{account}</div>
          <button
            type="button"
            className="focus-ring lg:hidden grid place-items-center w-11 h-11 rounded-full"
            aria-expanded={menuOpen}
            aria-controls="menu"
            aria-label="Menu"
            onClick={() => setOpenAt(menuOpen ? null : location.key)}
          >
            {menuOpen ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
          </button>
        </div>
        {menuOpen && (
          <nav id="menu" aria-label="Main" className="lg:hidden border-t px-4 py-4 flex flex-col gap-1" style={{ borderColor: 'var(--border)' }}>
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={navLink}>
                {l.label}
              </NavLink>
            ))}
            {account}
          </nav>
        )}
      </header>
      <main id="main" ref={main} tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <footer className="muted border-t px-6 py-6 text-center text-[13px]" style={{ borderColor: 'var(--border)' }}>
        RideSpark matches trips people are already making. Drivers and passengers settle costs between themselves.
      </footer>
    </div>
  );
}

/** Wraps routes that need an account, and returns the visitor to the same page after sign-in. */
export function RequireAuth() {
  const { user } = useSession();
  const { pathname, search } = useLocation();
  if (!user) return <Navigate to="/signin" replace state={{ from: pathname + search }} />;
  return <Outlet />;
}
