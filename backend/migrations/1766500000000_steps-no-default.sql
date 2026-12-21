-- Up Migration

-- Every insert must give the steps; an empty list is never filled in for it.
ALTER TABLE trip_stops ALTER COLUMN steps DROP DEFAULT;

-- Down Migration

ALTER TABLE trip_stops ALTER COLUMN steps SET DEFAULT '[]';
