import { Route, Routes } from 'react-router';
import { RequireAuth } from './auth/RequireAuth';
import { AppShell } from './components/AppShell';
import { EmptyState, LinkButton } from './components/ui';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { BookingsPage } from './pages/BookingsPage';
import { DashboardPage } from './pages/DashboardPage';
import { ManageRidePage, MyRidesPage } from './pages/DriverPages';
import { FindRidesPage } from './pages/FindRidesPage';
import { HomePage } from './pages/HomePage';
import { InsightsPage } from './pages/InsightsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { RideDetailPage } from './pages/RideDetailPage';
import { RideFormPage } from './pages/RideFormPage';

export default function App() {
  return (
    <AppShell>
      <Routes>
        {/* Public */}
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/rides" element={<FindRidesPage />} />
        <Route path="/rides/:id" element={<RideDetailPage />} />

        {/* Any signed-in user */}
        <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
        <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
        <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
        <Route path="/insights" element={<RequireAuth><InsightsPage /></RequireAuth>} />

        {/* Drivers */}
        <Route path="/rides/new" element={<RequireAuth role="driver"><RideFormPage /></RequireAuth>} />
        <Route path="/rides/:id/edit" element={<RequireAuth role="driver"><RideFormPage /></RequireAuth>} />
        <Route path="/driver/rides" element={<RequireAuth role="driver"><MyRidesPage /></RequireAuth>} />
        <Route path="/driver/rides/:id" element={<RequireAuth role="driver"><ManageRidePage /></RequireAuth>} />

        {/* Passengers */}
        <Route path="/bookings" element={<RequireAuth role="passenger"><BookingsPage /></RequireAuth>} />

        <Route path="*" element={<div className="page page-narrow"><EmptyState title="Page not found" action={<LinkButton to="/">Go home</LinkButton>}>The link may be broken or the page may have moved.</EmptyState></div>} />
      </Routes>
    </AppShell>
  );
}
