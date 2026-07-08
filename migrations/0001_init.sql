-- AtlasChat D1 schema — opt-in server-side conversation sync.
-- Local-first is the default (browser IndexedDB); this store is only written
-- when a client opts into sync. No PII beyond a client-generated session id.

CREATE TABLE IF NOT EXISTS conversations (
  id            TEXT PRIMARY KEY,          -- client-generated uuid
  session_id    TEXT NOT NULL,             -- opaque per-browser id
  title         TEXT NOT NULL DEFAULT 'New chat',
  model         TEXT NOT NULL,
  created_at    INTEGER NOT NULL,          -- epoch ms
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conversations_session ON conversations (session_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id              TEXT PRIMARY KEY,        -- client-generated uuid
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  role            TEXT NOT NULL,           -- 'user' | 'assistant' | 'system'
  content         TEXT NOT NULL,
  reasoning       TEXT,                    -- optional <think> trace (assistant)
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages (conversation_id, created_at ASC);
