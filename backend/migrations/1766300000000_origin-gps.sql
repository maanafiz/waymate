-- Up Migration

-- True when the trip started from the device's GPS fix. The origin label is now the
-- street address of that fix, so the label can no longer tell the two apart.
ALTER TABLE trips ADD COLUMN origin_gps boolean NOT NULL DEFAULT false;

-- Trips saved before this column used the label "Current location" for a GPS start.
UPDATE trips SET origin_gps = true WHERE origin_label = 'Current location';

-- Down Migration

ALTER TABLE trips DROP COLUMN origin_gps;
