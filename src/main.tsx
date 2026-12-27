import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import './index.css'
import { Layout, RequireAuth } from './components/Layout'
import { SessionProvider } from './components/SessionProvider'
import { ErrorState, Loading } from './components/ui'
import { DriverDashboard, PassengerDashboard } from './pages/Dashboards'
import { FindRides } from './pages/FindRides'
import { Home } from './pages/Home'
import { InsightsPage, LabApp } from './pages/lazy'
import { MyBookings } from './pages/MyBookings'
import { MyRides } from './pages/MyRides'
import { NotFound } from './pages/NotFound'
import { Notifications } from './pages/Notifications'
import { Profile } from './pages/Profile'
import { RideDetailsPage } from './pages/RideDetailsPage'
import { EditRide, OfferRide } from './pages/RideForm'
import { SignIn } from './pages/SignIn'
import { SignUp } from './pages/SignUp'

const crash = (
  <main className="p-6">
    <ErrorState error={new Error('This page could not be shown.')} onRetry={() => location.reload()} />
  </main>
)

const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: crash,
    children: [
      { path: '/', element: <Home /> },
      { path: '/signup', element: <SignUp /> },
      { path: '/signin', element: <SignIn /> },
      { path: '/rides', element: <FindRides /> },
      { path: '/rides/:id', element: <RideDetailsPage /> },
      {
        element: <RequireAuth />,
        children: [
          { path: '/rides/new', element: <OfferRide /> },
          { path: '/rides/:id/edit', element: <EditRide /> },
          { path: '/my/rides', element: <MyRides /> },
          { path: '/my/bookings', element: <MyBookings /> },
          { path: '/dashboard/driver', element: <DriverDashboard /> },
          { path: '/dashboard/passenger', element: <PassengerDashboard /> },
          { path: '/notifications', element: <Notifications /> },
          { path: '/profile', element: <Profile /> },
          { path: '/insights', element: <Suspense fallback={<Loading />}><InsightsPage /></Suspense> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
  { path: '/lab/:page?', element: <Suspense fallback={<Loading />}><LabApp /></Suspense>, errorElement: crash },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  </StrictMode>,
)
