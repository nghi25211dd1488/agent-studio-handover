ALTER TABLE jobs ADD COLUMN episode_number INTEGER;
--> statement-breakpoint
ALTER TABLE jobs ADD COLUMN language TEXT;
--> statement-breakpoint
ALTER TABLE jobs ADD COLUMN parent_job_id INTEGER;
--> statement-breakpoint
ALTER TABLE jobs ADD COLUMN revision_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE jobs ADD COLUMN active_question_id INTEGER;
--> statement-breakpoint
ALTER TABLE jobs ADD COLUMN artifacts TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE jobs ADD COLUMN qa_report TEXT;
--> statement-breakpoint
ALTER TABLE jobs ADD COLUMN handoff_meta TEXT;
--> statement-breakpoint
CREATE TABLE approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_job_id INTEGER NOT NULL,
  from_role_key TEXT NOT NULL,
  suggested_next_role_key TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  suggested_next_brief TEXT NOT NULL DEFAULT '',
  artifact_ids TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  revision_note TEXT,
  needs_push INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
--> statement-breakpoint
CREATE TABLE questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL,
  from_role_key TEXT NOT NULL,
  question TEXT NOT NULL,
  quick_options TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'open',
  boss_reply TEXT,
  resume_context TEXT,
  needs_push INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  answered_at INTEGER
);
--> statement-breakpoint
CREATE TABLE presences (
  role_key TEXT PRIMARY KEY,
  seat_status TEXT NOT NULL DEFAULT 'idle',
  locked INTEGER NOT NULL DEFAULT 0,
  lock_reason TEXT,
  location TEXT NOT NULL DEFAULT 'desk',
  active_job_id INTEGER,
  bubble_text TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE resources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  quota_summary TEXT NOT NULL DEFAULT '',
  health_status TEXT NOT NULL DEFAULT 'healthy',
  last_verified_at INTEGER,
  expires_at INTEGER,
  warning_note TEXT,
  commercial_allowed INTEGER NOT NULL DEFAULT 0,
  allowed_for_final_output INTEGER NOT NULL DEFAULT 0,
  vault_secret_ref TEXT,
  neon_quota INTEGER
);
