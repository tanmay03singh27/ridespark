/** Response shapes, imported by the server that builds them and the client that reads them. */

export type Role = 'driver' | 'passenger';
export type RideStatus = 'active' | 'cancelled';
export type BookingStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

export interface Me {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  vehicle: string | null;
  plate: string | null;
}

export interface Place {
  label: string;
  lat: number;
  lng: number;
}

export interface RideSummary {
  id: string;
  driver: { id: string; name: string; vehicle: string | null };
  origin: Place;
  destination: Place;
  departureTime: string;
  seatsTotal: number;
  seatsAvailable: number;
  price: number;
  notes: string;
  status: RideStatus;
  distanceKm: number | null;
  durationMin: number | null;
}

/** Private contact details. Null unless the viewer is on the other side of an accepted booking. */
export interface DriverContact {
  phone: string;
  plate: string;
}

export interface MyBookingOnRide {
  id: string;
  seats: number;
  status: BookingStatus;
}

export interface RideDetails extends RideSummary {
  priceLocked: boolean;
  isOwner: boolean;
  myBooking: MyBookingOnRide | null;
  driverContact: DriverContact | null;
}

export interface MyRide extends RideSummary {
  priceLocked: boolean;
  pendingRequests: number;
}

export interface SearchResult {
  rides: RideSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RideRequest {
  id: string;
  seats: number;
  message: string;
  status: BookingStatus;
  createdAt: string;
  passenger: { id: string; name: string; phone: string | null };
}

export interface MyBooking {
  id: string;
  seats: number;
  message: string;
  status: BookingStatus;
  createdAt: string;
  ride: RideSummary;
  driverContact: DriverContact | null;
}

export type NotificationType =
  | 'booking_requested'
  | 'booking_accepted'
  | 'booking_rejected'
  | 'booking_cancelled'
  | 'ride_updated'
  | 'ride_cancelled';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  rideId: string | null;
  bookingId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface DriverDashboard {
  upcomingRides: number;
  seatsOffered: number;
  seatsConfirmed: number;
  pendingRequests: number;
  agreedTotal: number;
  nextRides: MyRide[];
}

export interface PassengerDashboard {
  upcomingTrips: number;
  pendingRequests: number;
  completedTrips: number;
  agreedTotal: number;
  /** Sum over completed trips whose distance is known. */
  distanceKm: number;
  tripsWithUnknownDistance: number;
  nextTrips: MyBooking[];
}

export interface Insights {
  totals: { rides: number; searches: number; searchesWithNoRide: number };
  busiestRoutes: { origin: string; destination: string; rides: number; seatsConfirmed: number }[];
  unmetSearches: {
    originLat: number | null;
    originLng: number | null;
    destLat: number | null;
    destLng: number | null;
    searches: number;
  }[];
  departuresByHour: { hour: number; rides: number }[];
}

export interface RouteInfo {
  distanceKm: number;
  durationMin: number;
  /** [lat, lng] pairs. */
  path: [number, number][];
}

export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}
