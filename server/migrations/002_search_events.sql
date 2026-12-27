-- Anonymous search log. There is deliberately no user id, and numeric(5,2) rounds
-- coordinates to about 1 km no matter what the application sends.
CREATE TABLE search_events (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  origin_lat   numeric(5, 2),
  origin_lng   numeric(5, 2),
  dest_lat     numeric(5, 2),
  dest_lng     numeric(5, 2),
  result_count integer NOT NULL CHECK (result_count >= 0),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX search_events_unmet_idx ON search_events (created_at) WHERE result_count = 0;
