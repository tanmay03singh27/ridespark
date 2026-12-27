CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 80),
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  phone         text NOT NULL,
  role          text NOT NULL CHECK (role IN ('driver', 'passenger')),
  vehicle       text,
  plate         text,
  -- Bumped on password change so older sessions stop working.
  token_version integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (role = 'passenger' OR (vehicle IS NOT NULL AND plate IS NOT NULL))
);

CREATE TABLE rides (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  origin_label    text NOT NULL,
  origin_lat      double precision NOT NULL CHECK (origin_lat BETWEEN -90 AND 90),
  origin_lng      double precision NOT NULL CHECK (origin_lng BETWEEN -180 AND 180),
  dest_label      text NOT NULL,
  dest_lat        double precision NOT NULL CHECK (dest_lat BETWEEN -90 AND 90),
  dest_lng        double precision NOT NULL CHECK (dest_lng BETWEEN -180 AND 180),
  departure_time  timestamptz NOT NULL,
  seats_total     integer NOT NULL CHECK (seats_total BETWEEN 1 AND 8),
  seats_available integer NOT NULL,
  price           integer NOT NULL CHECK (price BETWEEN 0 AND 10000),
  -- Set by the first confirmation and never cleared.
  price_locked    boolean NOT NULL DEFAULT false,
  notes           text NOT NULL DEFAULT '' CHECK (length(notes) <= 500),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  -- NULL means the route service could not tell us.
  distance_km     double precision CHECK (distance_km >= 0),
  duration_min    integer CHECK (duration_min >= 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rides_seats_available_check CHECK (seats_available BETWEEN 0 AND seats_total)
);

CREATE INDEX rides_driver_idx ON rides (driver_id, departure_time);
CREATE INDEX rides_search_idx ON rides (departure_time) WHERE status = 'active';
CREATE INDEX rides_origin_idx ON rides (origin_lat, origin_lng) WHERE status = 'active';

CREATE TABLE bookings (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id      uuid NOT NULL REFERENCES rides (id) ON DELETE CASCADE,
  passenger_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  seats        integer NOT NULL CHECK (seats BETWEEN 1 AND 8),
  message      text NOT NULL DEFAULT '' CHECK (length(message) <= 300),
  status       text NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX bookings_one_open_per_passenger
  ON bookings (ride_id, passenger_id) WHERE status IN ('pending', 'accepted');
CREATE INDEX bookings_ride_idx ON bookings (ride_id, status);
CREATE INDEX bookings_passenger_idx ON bookings (passenger_id, created_at DESC);

CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type       text NOT NULL CHECK (type IN (
               'booking_requested', 'booking_accepted', 'booking_rejected',
               'booking_cancelled', 'ride_updated', 'ride_cancelled')),
  title      text NOT NULL,
  body       text NOT NULL,
  ride_id    uuid REFERENCES rides (id) ON DELETE CASCADE,
  booking_id uuid REFERENCES bookings (id) ON DELETE CASCADE,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;
