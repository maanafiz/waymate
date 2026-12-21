-- Up Migration

-- One row per chat turn that reached the model: cost, speed and how it ended. No message text and no places.
CREATE TABLE agent_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  prompt_version text NOT NULL,
  model text NOT NULL,
  -- Calls to the model.
  rounds integer NOT NULL,
  -- [{ name, ok, ms }], in order. No arguments and no results.
  tool_calls jsonb NOT NULL,
  input_tokens integer NOT NULL,
  output_tokens integer NOT NULL,
  latency_ms integer NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('answered', 'asked', 'proposed', 'timeout', 'cancelled', 'limit', 'bad_args', 'model_error', 'error')),
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX agent_runs_user_idx ON agent_runs (user_id, created_at);

-- Down Migration

DROP TABLE agent_runs;
