-- Up Migration

-- A trip Mate is still planning in a chat: one draft per conversation, kept in trips with status 'draft'.
-- Everything about a draft is in `draft` (jsonb); it gets its route columns and stops only when the person starts it.
ALTER TABLE trips DROP CONSTRAINT trips_status_check;
ALTER TABLE trips
  ADD CONSTRAINT trips_status_check CHECK (status IN ('draft', 'in_progress', 'completed', 'cancelled')),
  ADD COLUMN conversation_id uuid,
  ADD COLUMN draft jsonb,
  ALTER COLUMN client_request_id DROP NOT NULL,
  ALTER COLUMN name DROP NOT NULL,
  ALTER COLUMN trip_date DROP NOT NULL,
  ALTER COLUMN departed_at DROP NOT NULL,
  ALTER COLUMN total_km DROP NOT NULL,
  ALTER COLUMN total_minutes DROP NOT NULL,
  ALTER COLUMN path_encoded DROP NOT NULL,
  ALTER COLUMN route_source DROP NOT NULL,
  -- A started trip still has every column it always had.
  ADD CONSTRAINT trips_live_complete CHECK (
    status = 'draft' OR (
      client_request_id IS NOT NULL AND name IS NOT NULL AND trip_date IS NOT NULL AND departed_at IS NOT NULL
      AND total_km IS NOT NULL AND total_minutes IS NOT NULL AND path_encoded IS NOT NULL AND route_source IS NOT NULL
    )
  ),
  -- A draft has its content and its conversation; nothing else has either.
  ADD CONSTRAINT trips_draft_content CHECK ((status = 'draft') = (draft IS NOT NULL) AND (status = 'draft') = (conversation_id IS NOT NULL));

CREATE UNIQUE INDEX trips_draft_per_conversation ON trips (user_id, conversation_id) WHERE status = 'draft';

DROP INDEX trips_history_idx;
CREATE INDEX trips_history_idx
  ON trips (user_id, trip_date DESC, departed_at DESC, id DESC)
  WHERE deleted_at IS NULL AND status <> 'draft';

-- Every trip the API shows: drafts are never in it. The check option stops an update through it from making a draft.
CREATE VIEW live_trips AS SELECT * FROM trips WHERE status <> 'draft' WITH LOCAL CHECK OPTION;

-- Down Migration

DROP VIEW live_trips;
DELETE FROM trips WHERE status = 'draft';
DROP INDEX trips_draft_per_conversation;
DROP INDEX trips_history_idx;
CREATE INDEX trips_history_idx
  ON trips (user_id, trip_date DESC, departed_at DESC, id DESC)
  WHERE deleted_at IS NULL;
ALTER TABLE trips
  DROP CONSTRAINT trips_draft_content,
  DROP CONSTRAINT trips_live_complete,
  ALTER COLUMN client_request_id SET NOT NULL,
  ALTER COLUMN name SET NOT NULL,
  ALTER COLUMN trip_date SET NOT NULL,
  ALTER COLUMN departed_at SET NOT NULL,
  ALTER COLUMN total_km SET NOT NULL,
  ALTER COLUMN total_minutes SET NOT NULL,
  ALTER COLUMN path_encoded SET NOT NULL,
  ALTER COLUMN route_source SET NOT NULL,
  DROP COLUMN draft,
  DROP COLUMN conversation_id,
  DROP CONSTRAINT trips_status_check,
  ADD CONSTRAINT trips_status_check CHECK (status IN ('in_progress', 'completed', 'cancelled'));
