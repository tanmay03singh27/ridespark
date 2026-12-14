/** Shapes returned by the RideSpark API. Shared by server serialisers and the React client. */

export type Role = 'passenger' | 'driver';
export type RideStatus = 'active' | 'cancelled';
export type BookingStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'ride_cancelled';

export interface User {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  bio: string | null;
  role: Role;
  vehicleModel: string | null;
  vehicleColor: string | null;
  vehiclePlate: string | null;
  createdAt: string;
}

export interface PublicDriver {
  id: number;
  fullName: string;
  memberSince: string;
  ridesOffered: number;
  /** Only present for the driver themself or a passenger with an accepted booking. */
  phone?: string | null;
}

export interface PlaceDTO {
  label: string;
  lat: number;
  lng: number;
}

export interface Ride {
  id: number;
  driver: PublicDriver;
  origin: PlaceDTO;
  destination: PlaceDTO;
  pickupNotes: string | null;
  departureAt: string;
  seatsTotal: number;
  seatsAvailable: number;
  pricePerSeat: number;
  vehicleModel: string;
  vehicleColor: string | null;
  /** Only present for the driver themself or a passenger with an accepted booking. */
  vehiclePlate?: string | null;
  notes: string | null;
  distanceM: number | null;
  durationS: number | null;
  /** GeoJSON LineString coordinates ([lng, lat] pairs) from the routing provider, if available. */
  routeCoordinates: [number, number][] | null;
  status: RideStatus;
  isPast: boolean;
  createdAt: string;
  /** Present when the caller is logged in and has a live (pending/accepted) booking on this ride. */
  myBooking?: { id: number; status: BookingStatus; seats: number } | null;
  /** Driver-only summary counts. */
  bookingCounts?: { pending: number; accepted: number };
}

export interface BookingPassenger {
  id: number;
  fullName: string;
  /** Only shared with the driver once the booking is accepted. */
  phone: string | null;
}

export interface Booking {
  id: number;
  rideId: number;
  seats: number;
  message: string | null;
  status: BookingStatus;
  createdAt: string;
  decidedAt: string | null;
  cancelledAt: string | null;
  passenger: BookingPassenger;
  /** Included when listing a passenger's own bookings. */
  ride?: Ride;
}

export interface Notification {
  id: number;
  type: string;
  title: string;
  body: string;
  rideId: number | null;
  bookingId: number | null;
  readAt: string | null;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface DriverDashboard {
  counts: {
    upcomingRides: number;
    pastRides: number;
    cancelledRides: number;
    pendingRequests: number;
    acceptedPassengers: number;
    seatsFilledUpcoming: number;
    seatsOfferedUpcoming: number;
  };
  upcomingRides: Ride[];
  pendingRequests: (Booking & { ride: Ride })[];
  recentRides: Ride[];
  monthly: { month: string; rides: number; passengers: number }[];
}

export interface PassengerDashboard {
  counts: {
    upcoming: number;
    pending: number;
    completed: number;
    cancelled: number;
  };
  upcoming: Booking[];
  history: Booking[];
}

export interface Insights {
  totals: {
    activeUpcomingRides: number;
    seatsOffered: number;
    seatsBooked: number;
    bookingRequests: number;
    acceptanceRate: number | null;
    searches30d: number;
    searchesWithNoResults30d: number;
  };
  corridors: {
    origin: string;
    destination: string;
    rides: number;
    seatsOffered: number;
    seatsRequested: number;
    seatsBooked: number;
  }[];
  unmetSearches: { origin: string; destination: string; searches: number }[];
  departureHours: { hour: number; rides: number }[];
  weekdays: { day: string; rides: number }[];
}

export interface GeoPlace {
  label: string;
  lat: number;
  lng: number;
  type?: string;
}

export interface GeoRoute {
  distanceM: number;
  durationS: number;
  coordinates: [number, number][];
}

export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}
