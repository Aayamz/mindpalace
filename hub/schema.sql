-- MindPalace Cloud Hub D1 Schema (SQLite)
-- Versioned, conflict-safe storage with tombstones & exact-word approval gate.

CREATE TABLE IF NOT EXISTS memory_entries (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('global', 'project', 'selling', 'video', 'code')),
  text TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.85,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'superseded', 'archived')),
  trust TEXT NOT NULL DEFAULT 'unreviewed' CHECK (trust IN ('unreviewed', 'verified')),
  superseded_by TEXT,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_memory_scope_status ON memory_entries(scope, status);
CREATE INDEX IF NOT EXISTS idx_memory_updated_at ON memory_entries(updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  agent TEXT NOT NULL CHECK (agent IN ('jarvis', 'antigravity', 'opencode', 'instinct')),
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'claimed', 'sent', 'replied', 'failed')),
  reply TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_agent_status ON messages(agent, status);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'linkedin', 'youtube', 'agent')),
  target_ref TEXT,
  draft_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'sent')),
  approved_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status);

CREATE TABLE IF NOT EXISTS activity_events (
  cursor INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  actor TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('task.created', 'task.updated', 'task.completed', 'task.deleted', 'task.restored', 'work.submitted', 'approval.approved', 'approval.rejected', 'approval.sent')),
  summary TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_created_at ON activity_events(created_at DESC);

CREATE TABLE IF NOT EXISTS agent_heartbeats (
  agent TEXT PRIMARY KEY,
  last_seen TEXT NOT NULL,
  meta_json TEXT NOT NULL DEFAULT '{}'
);
