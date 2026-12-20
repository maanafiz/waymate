-- Up Migration

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- Sent by the client with every retry of the same "add trip" request.
  client_request_id uuid NOT NULL,
  name text NOT NULL,
  -- Local date and time as the user saw them, so there is no time zone maths.
  trip_date date NOT NULL,
  departed_at time NOT NULL,
  arrive_by time,
  -- Start of the trip. All three are NULL when the trip starts from the current location.
  origin_label text,
  origin_lat double precision,
  origin_lng double precision,
  total_km double precision NOT NULL,
  total_minutes integer NOT NULL,
  -- Encoded polyline, always precision 5, whichever provider produced the route.
  path_encoded text NOT NULL,
  route_source text NOT NULL,
  status text NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'completed', 'cancelled')),
  ended_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, client_request_id),
  CHECK ((origin_label IS NULL) = (origin_lat IS NULL) AND (origin_lat IS NULL) = (origin_lng IS NULL))
);

CREATE INDEX trips_history_idx
  ON trips (user_id, trip_date DESC, departed_at DESC, id DESC)
  WHERE deleted_at IS NULL;

-- Every place after the start, in order. The last one is the destination.
CREATE TABLE trip_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  kind text NOT NULL CHECK (kind IN ('stop', 'destination')),
  label text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  -- The drive from the previous point to this one.
  leg_km double precision NOT NULL,
  leg_minutes integer NOT NULL,
  steps jsonb NOT NULL DEFAULT '[]',
  arrived_at timestamptz,
  UNIQUE (trip_id, position)
);

-- At most one destination per trip. The code makes it the last position.
CREATE UNIQUE INDEX trip_stops_one_destination_idx
  ON trip_stops (trip_id) WHERE kind = 'destination';

-- Down Migration

DROP TABLE trip_stops;
DROP TABLE trips;
DROP TABLE users;
