-- M10 · CRMAI AI 对话与记忆（design/mockup-ai-chat.html v1.0）
-- 幂等：IF NOT EXISTS / INSERT OR IGNORE

CREATE TABLE IF NOT EXISTS ai_session (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES sys_user(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '新对话',
  pinned INTEGER NOT NULL DEFAULT 0,
  model TEXT,
  msg_count INTEGER NOT NULL DEFAULT 0,
  last_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_aisess_user ON ai_session(user_id, pinned DESC, last_at DESC);

CREATE TABLE IF NOT EXISTS ai_message (
  id INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES ai_session(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  tokens INTEGER NOT NULL DEFAULT 0,
  cites TEXT,
  memories_used INTEGER NOT NULL DEFAULT 0,
  memorized INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_aimsg_sess ON ai_message(session_id, id);

CREATE TABLE IF NOT EXISTS ai_summary (
  id INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES ai_session(id) ON DELETE CASCADE,
  upto_msg_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_aisum_sess ON ai_summary(session_id, upto_msg_id);

CREATE TABLE IF NOT EXISTS ai_memory (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES sys_user(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'pref' CHECK (kind IN ('pref','fact')),
  content TEXT NOT NULL,
  refs TEXT,
  hits INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  source_session INTEGER,
  source_msg INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_aimem_uniq ON ai_memory(user_id, content);
CREATE INDEX IF NOT EXISTS ix_aimem_user ON ai_memory(user_id, enabled, hits DESC);

INSERT OR IGNORE INTO sys_param(key,value,updated_by) VALUES
 ('ai_enabled','1','system'),
 ('ai_window_rounds','8','system'),
 ('ai_summary_max','3','system'),
 ('ai_memory_enabled','1','system'),
 ('ai_memory_cap','50','system'),
 ('ai_ctx_budget','2000','system');
