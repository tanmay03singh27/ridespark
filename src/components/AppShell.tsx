/**
 * Page frame. Signed-in users get a sidebar (a drawer on small screens) with
 * navigation for their role; visitors get a slim top bar.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { Bell, CarFront, ClipboardList, LayoutDashboard, LineChart, LogOut, Menu, PlusCircle, Search, UserRound, X, Zap } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api } from '../lib/api';
import { Avatar } from './ui';

export const NOTIFICATIONS_CHANGED = 'ridespark:notifications-changed';

function useUnreadCount(enabled: boolean) {
  const [unread, setUnread] = useState(0);
  const location = useLocation();
  const refresh = useCallback(() => {
    if (!enabled) return;
    api<{ unread: number }>('/notifications/unread-count').then((res) => setUnread(res.unread)).catch(() => undefined);
  }, [enabled]);

  useEffect(() => {
    refresh();
  }, [refresh, location.pathname]);

  useEffect(() => {
    if (!enabled) return;
    // Simple polling keeps the badge fresh without websockets.
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener(NOTIFICATIONS_CHANGED, refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED, refresh);
    };
  }, [enabled, refresh]);
  return enabled ? unread : 0;
}

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 shrink-0" aria-label="RideSpark home">
      <span className="grid place-items-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl" style={{ background: 'var(--spark-soft)' }}>
        <Zap size={20} color="var(--spark)" strokeWidth={2.6} aria-hidden />
      </span>
      <span className="text-[18px] sm:text-[20px] font-extrabold tracking-[-0.05em]">RideSpark</span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const unread = useUnreadCount(Boolean(user));

  async function signOut() {
    setDrawerOpen(false);
    await logout();
    navigate('/');
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col">
        <header className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
          <div className="max-w-[1120px] mx-auto px-[clamp(16px,4vw,48px)] h-16 flex items-center justify-between gap-4">
            <Brand />
            <nav className="flex items-center gap-0.5 sm:gap-2">
              <NavLink to="/rides" className="btn btn-ghost btn-sm hidden sm:inline-flex">Find a ride</NavLink>
              <NavLink to="/login" className="btn btn-ghost btn-sm !px-3">Sign in</NavLink>
              <Link to="/register" className="btn btn-primary btn-sm !px-3.5 sm:!px-[14px]"><span className="sm:hidden">Sign up</span><span className="hidden sm:inline">Create account</span></Link>
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </div>
    );
  }

  const nav = user.role === 'driver'
    ? [
        { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { to: '/rides/new', label: 'Offer a ride', icon: PlusCircle },
        { to: '/driver/rides', label: 'My rides', icon: CarFront },
        { to: '/rides', label: 'Browse rides', icon: Search, end: true },
      ]
    : [
        { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { to: '/rides', label: 'Find a ride', icon: Search, end: true },
        { to: '/bookings', label: 'My bookings', icon: ClipboardList },
      ];
  const secondary = [
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: unread },
    { to: '/insights', label: 'Community insights', icon: LineChart },
    { to: '/profile', label: 'Profile', icon: UserRound },
  ];

  const navList = (
    <nav className="flex-1 px-3 py-2 space-y-6 overflow-y-auto" aria-label="Main">
      {[nav, secondary].map((group, i) => (
        <ul key={i} className="space-y-0.5">
          {group.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={'end' in item ? item.end : false}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] font-semibold transition-colors ${isActive ? 'bg-[var(--growth-soft)] text-[var(--text)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text)]'}`
                }
              >
                <item.icon size={18} aria-hidden />
                <span className="flex-1">{item.label}</span>
                {'badge' in item && item.badge ? (
                  <span className="num min-w-[22px] h-[22px] px-1.5 grid place-items-center rounded-full text-[12px] font-extrabold text-white" style={{ background: 'var(--spark)' }} aria-label={`${item.badge} unread`}>
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>
      ))}
    </nav>
  );

  const account = (
    <div className="px-4 py-4 border-t flex items-center gap-3" style={{ borderColor: 'var(--border-soft)' }}>
      <Avatar name={user.fullName} />
      <div className="min-w-0 flex-1">
        <div className="font-bold text-[14px] truncate">{user.fullName}</div>
        <div className="t-small t-dim">{user.role === 'driver' ? 'Driver' : 'Passenger'}</div>
      </div>
      <button onClick={() => void signOut()} className="btn btn-ghost btn-sm !px-2.5" aria-label="Sign out" title="Sign out">
        <LogOut size={17} />
      </button>
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      <div className="hidden lg:block w-64 shrink-0 border-r" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
        <aside className="flex flex-col h-screen sticky top-0">
          <div className="px-6 h-20 flex items-center"><Brand /></div>
          {navList}
          {account}
        </aside>
      </div>

      <header className="lg:hidden sticky top-0 z-30 h-16 px-4 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
        <Brand />
        <div className="flex items-center gap-1">
          <Link to="/notifications" className="btn btn-ghost btn-sm !px-2.5 relative" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
            <Bell size={19} />
            {unread > 0 && <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full" style={{ background: 'var(--spark)' }} />}
          </Link>
          <button className="btn btn-ghost btn-sm !px-2.5" onClick={() => setDrawerOpen(true)} aria-label="Open menu" aria-expanded={drawerOpen}>
            <Menu size={20} />
          </button>
        </div>
      </header>

      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0" style={{ background: 'rgba(24,49,42,.35)' }} onClick={() => setDrawerOpen(false)} />
          <div className="absolute right-0 top-0 h-full w-[min(300px,85vw)] flex flex-col" style={{ background: 'var(--surface)' }}>
            <div className="px-5 h-16 flex items-center justify-between">
              <span className="font-extrabold">Menu</span>
              <button className="btn btn-ghost btn-sm !px-2.5" onClick={() => setDrawerOpen(false)} aria-label="Close menu"><X size={20} /></button>
            </div>
            {navList}
            {account}
          </div>
        </div>
      )}

      <main className="flex-1 min-w-0">{children}</main>
    </div>
  );
}
