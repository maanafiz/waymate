-- Up Migration

-- Mate's short-term memory: what was said in each chat. Holds what people typed, so it is personal data.
CREATE TABLE chat_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- Chosen by the client, one per conversation.
  conversation_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX chat_messages_conversation_idx ON chat_messages (user_id, conversation_id, id);

-- Down Migration

DROP TABLE chat_messages;
