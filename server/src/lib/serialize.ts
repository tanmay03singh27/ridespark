/**
 * Converts database rows into API shapes. This is also where field-level privacy
 * is enforced: phone numbers and number plates are only included for people who
 * are entitled to see them.
 */
import type { Booking, BookingStatus, Notification, Ride, User } from '../../../shared/types.ts';

export interface UserRow {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  bio: string | null;
  role: 'passenger' | 'driver';
  vehicle_model: string | null;
  vehicle_color: string | null;
  vehicle_plate: string | null;
  token_version: number;
  created_at: Date;
}

export function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    bio: row.bio,
    role: row.role,
    vehicleModel: row.vehicle_model,
    vehicleColor: row.vehicle_color,
    vehiclePlate: row.vehicle_plate,
    createdAt: row.created_at.toISOString(),
  };
}

/** Columns produced by RIDE_SELECT in services/rides.ts. */
export interface RideRow {
  id: number;
  driver_id: number;
  origin_label: string;
  origin_lat: number;
  origin_lng: number;
  dest_label: string;
  dest_lat: number;
  dest_lng: number;
  pickup_notes: string | null;
  departure_at: Date;
  seats_total: number;
  seats_available: number;
  price_per_seat: number;
  vehicle_model: string;
  vehicle_color: string | null;
  vehicle_plate: string | null;
  notes: string | null;
  distance_m: number | null;
  duration_s: number | null;
  route_geojson: { type: 'LineString'; coordinates: [number, number][] } | null;
  status: 'active' | 'cancelled';
  created_at: Date;
  is_past: boolean;
  driver_name: string;
  driver_phone: string | null;
  driver_since: Date;
  driver_rides: number;
  my_booking_id: number | null;
  my_booking_status: BookingStatus | null;
  my_booking_seats: number | null;
  pending_count?: number;
  accepted_count?: number;
  pickup_km?: number | null;
  dropoff_km?: number | null;
}

export function toRide(row: RideRow, viewerId: number | null): Ride & { match?: { pickupKm: number | null; dropoffKm: number | null } } {
  const isDriver = viewerId !== null && viewerId === row.driver_id;
  const isConfirmedPassenger = row.my_booking_status === 'accepted';
  const canSeeContact = isDriver || isConfirmedPassenger;

  const ride: Ride & { match?: { pickupKm: number | null; dropoffKm: number | null } } = {
    id: row.id,
    driver: {
      id: row.driver_id,
      fullName: row.driver_name,
      memberSince: row.driver_since.toISOString(),
      ridesOffered: row.driver_rides,
      ...(canSeeContact ? { phone: row.driver_phone } : {}),
    },
    origin: { label: row.origin_label, lat: row.origin_lat, lng: row.origin_lng },
    destination: { label: row.dest_label, lat: row.dest_lat, lng: row.dest_lng },
    pickupNotes: row.pickup_notes,
    departureAt: row.departure_at.toISOString(),
    seatsTotal: row.seats_total,
    seatsAvailable: row.seats_available,
    pricePerSeat: row.price_per_seat,
    vehicleModel: row.vehicle_model,
    vehicleColor: row.vehicle_color,
    ...(canSeeContact ? { vehiclePlate: row.vehicle_plate } : {}),
    notes: row.notes,
    distanceM: row.distance_m,
    durationS: row.duration_s,
    routeCoordinates: row.route_geojson?.coordinates ?? null,
    status: row.status,
    isPast: row.is_past,
    createdAt: row.created_at.toISOString(),
    myBooking: row.my_booking_id
      ? { id: row.my_booking_id, status: row.my_booking_status as BookingStatus, seats: row.my_booking_seats as number }
      : null,
  };
  if (isDriver && row.pending_count !== undefined) {
    ride.bookingCounts = { pending: row.pending_count ?? 0, accepted: row.accepted_count ?? 0 };
  }
  if (row.pickup_km !== undefined || row.dropoff_km !== undefined) {
    ride.match = { pickupKm: row.pickup_km ?? null, dropoffKm: row.dropoff_km ?? null };
  }
  return ride;
}

export interface BookingRow {
  id: number;
  ride_id: number;
  passenger_id: number;
  seats: number;
  message: string | null;
  status: BookingStatus;
  created_at: Date;
  decided_at: Date | null;
  cancelled_at: Date | null;
  passenger_name: string;
  passenger_phone: string | null;
}

export function toBooking(row: BookingRow, ride?: Ride): Booking {
  return {
    id: row.id,
    rideId: row.ride_id,
    seats: row.seats,
    message: row.message,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    decidedAt: row.decided_at?.toISOString() ?? null,
    cancelledAt: row.cancelled_at?.toISOString() ?? null,
    passenger: {
      id: row.passenger_id,
      fullName: row.passenger_name,
      // A driver only gets a passenger's number once they have accepted them.
      phone: row.status === 'accepted' ? row.passenger_phone : null,
    },
    ...(ride ? { ride } : {}),
  };
}

export interface NotificationRow {
  id: number;
  type: string;
  title: string;
  body: string;
  ride_id: number | null;
  booking_id: number | null;
  read_at: Date | null;
  created_at: Date;
}

export function toNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    rideId: row.ride_id,
    bookingId: row.booking_id,
    readAt: row.read_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
  };
}
