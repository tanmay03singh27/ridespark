-- RideSpark core schema: users, rides, bookings, notifications, search events.
-- Integrity rules live in the database (CHECK constraints, foreign keys, a partial
-- unique index) so they hold even if application code has a bug.

CREATE TYPE user_role AS ENUM ('passenger', 'driver');
CREATE TYPE ride_status AS ENUM ('active', 'cancelled');
CREATE TYPE booking_status AS ENUM ('pending', 'accepted', 'rejected', 'cancelled', 'ride_cancelled');

CREATE TABLE users (
  id             BIGSERIAL PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash  TEXT NOT NULL,
  full_name      TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 80),
  phone          TEXT,
  bio            TEXT CHECK (bio IS NULL OR char_length(bio) <= 280),
  role           user_role NOT NULL DEFAULT 'passenger',
  -- A driver's default vehicle, used to prefill the "offer a ride" form.
  vehicle_model  TEXT,
  vehicle_color  TEXT,
  vehicle_plate  TEXT,
  -- Bumped on password change; sessions carrying an older value are rejected.
  token_version  INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Great-circle distance in kilometres (haversine). Good enough for "within N km"
-- filtering at this scale; PostGIS would be the upgrade path for large datasets.
CREATE FUNCTION km_between(lat1 DOUBLE PRECISION, lng1 DOUBLE PRECISION, lat2 DOUBLE PRECISION, lng2 DOUBLE PRECISION)
RETURNS DOUBLE PRECISION LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
  SELECT 2 * 6371.0088 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ))
$$;

CREATE TABLE rides (
  id                BIGSERIAL PRIMARY KEY,
  driver_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin_label      TEXT NOT NULL,
  origin_lat        DOUBLE PRECISION NOT NULL CHECK (origin_lat BETWEEN -90 AND 90),
  origin_lng        DOUBLE PRECISION NOT NULL CHECK (origin_lng BETWEEN -180 AND 180),
  dest_label        TEXT NOT NULL,
  dest_lat          DOUBLE PRECISION NOT NULL CHECK (dest_lat BETWEEN -90 AND 90),
  dest_lng          DOUBLE PRECISION NOT NULL CHECK (dest_lng BETWEEN -180 AND 180),
  pickup_notes      TEXT,
  departure_at      TIMESTAMPTZ NOT NULL,
  seats_total       SMALLINT NOT NULL CHECK (seats_total BETWEEN 1 AND 8),
  -- Seats still bookable. Decremented only when a driver ACCEPTS a booking.
  seats_available   SMALLINT NOT NULL,
  price_per_seat    INTEGER NOT NULL CHECK (price_per_seat BETWEEN 0 AND 100000), -- whole rupees
  vehicle_model     TEXT NOT NULL,
  vehicle_color     TEXT,
  vehicle_plate     TEXT,
  notes             TEXT CHECK (notes IS NULL OR char_length(notes) <= 500),
  -- Road distance/duration from the routing provider; NULL when it was unavailable.
  distance_m        INTEGER CHECK (distance_m IS NULL OR distance_m >= 0),
  duration_s        INTEGER CHECK (duration_s IS NULL OR duration_s >= 0),
  route_geojson     JSONB,
  status            ride_status NOT NULL DEFAULT 'active',
  cancelled_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- The last line of defence against overbooking.
  CONSTRAINT seats_available_in_range CHECK (seats_available BETWEEN 0 AND seats_total)
);

CREATE INDEX rides_departure_idx ON rides (departure_at) WHERE status = 'active';
CREATE INDEX rides_driver_idx ON rides (driver_id, departure_at DESC);

CREATE TABLE bookings (
  id            BIGSERIAL PRIMARY KEY,
  ride_id       BIGINT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  passenger_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seats         SMALLINT NOT NULL CHECK (seats BETWEEN 1 AND 8),
  message       TEXT CHECK (message IS NULL OR char_length(message) <= 300),
  status        booking_status NOT NULL DEFAULT 'pending',
  decided_at    TIMESTAMPTZ,
  cancelled_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One live request per passenger per ride (rejected/cancelled ones don't count).
CREATE UNIQUE INDEX bookings_one_live_per_passenger
  ON bookings (ride_id, passenger_id)
  WHERE status IN ('pending', 'accepted');
CREATE INDEX bookings_passenger_idx ON bookings (passenger_id, created_at DESC);
CREATE INDEX bookings_ride_idx ON bookings (ride_id);

CREATE TABLE notifications (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  ride_id     BIGINT REFERENCES rides(id) ON DELETE CASCADE,
  booking_id  BIGINT REFERENCES bookings(id) ON DELETE CASCADE,
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

-- Anonymous record of ride searches, used by Insights to show unmet demand.
-- No user id is stored; coordinates are rounded to ~1 km before insert.
CREATE TABLE search_events (
  id            BIGSERIAL PRIMARY KEY,
  origin_label  TEXT,
  dest_label    TEXT,
  origin_lat    DOUBLE PRECISION,
  origin_lng    DOUBLE PRECISION,
  dest_lat      DOUBLE PRECISION,
  dest_lng      DOUBLE PRECISION,
  result_count  INTEGER NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX search_events_created_idx ON search_events (created_at DESC);
