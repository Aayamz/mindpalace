-- 0001: allow approval.* activity events and Instinct messages.
-- SQLite cannot alter CHECK constraints in place, so both tables are rebuilt with existing rows copied.

CREATE TABLE activity_events_new (
  cursor INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  actor TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN (
    'task.created', 'task.updated', 'task.completed', 'task.deleted', 'task.restored', 'work.submitted',
    'approval.approved', 'approval.rejected', 'approval.sent'
  )),
  summary TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

INSERT INTO activity_events_new (cursor, id, actor, type, summary, entity_type, entity_id, payload_json, created_at)
  SELECT cursor, id, actor, type, summary, entity_type, entity_id, payload_json, created_at FROM activity_events;

DROP TABLE activity_events;
ALTER TABLE activity_events_new RENAME TO activity_events;
CREATE INDEX IF NOT EXISTS idx_activity_created_at ON activity_events(created_at DESC);

CREATE TABLE messages_new (
  id TEXT PRIMARY KEY,
  agent TEXT NOT NULL CHECK (agent IN ('jarvis', 'antigravity', 'opencode', 'instinct')),
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'claimed', 'sent', 'replied', 'failed')),
  reply TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO messages_new (id, agent, text, status, reply, created_at, updated_at)
  SELECT id, agent, text, status, reply, created_at, updated_at FROM messages;

DROP TABLE messages;
ALTER TABLE messages_new RENAME TO messages;
CREATE INDEX IF NOT EXISTS idx_messages_agent_status ON messages(agent, status);
