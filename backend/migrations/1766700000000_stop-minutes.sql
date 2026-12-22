-- Up Migration

-- How long the person plans to stay at a stop, so the arrival time can include it. Null when not given.
-- The destination never has one: the trip ends there.
ALTER TABLE trip_stops
  ADD COLUMN planned_minutes integer CHECK (planned_minutes BETWEEN 0 AND 240),
  ADD CONSTRAINT trip_stops_destination_no_minutes CHECK (kind = 'stop' OR planned_minutes IS NULL);

-- Down Migration

ALTER TABLE trip_stops
  DROP CONSTRAINT trip_stops_destination_no_minutes,
  DROP COLUMN planned_minutes;
