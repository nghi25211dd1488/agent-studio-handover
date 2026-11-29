CREATE TABLE IF NOT EXISTS videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  episode_number INTEGER NOT NULL UNIQUE,
  title TEXT NOT NULL,
  drive_file_id TEXT NOT NULL,
  drive_url TEXT NOT NULL,
  duration_sec INTEGER,
  size_bytes INTEGER,
  loudness_lufs REAL,
  completed_at INTEGER,
  job_id INTEGER,
  created_at INTEGER NOT NULL DEFAULT 1795905300000,
  updated_at INTEGER NOT NULL DEFAULT 1795905300000
);
--> statement-breakpoint
INSERT OR IGNORE INTO videos (episode_number, title, drive_file_id, drive_url, duration_sec, size_bytes, loudness_lufs, completed_at, job_id, created_at, updated_at) VALUES (1, 'What an Ordinary Day Looked Like for a Roman Baker', '15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V', 'https://drive.google.com/file/d/15ds-FDfQlFN7-yzidgbiWHulIdaNoZ0V/view', 2000, 220250107, -17.16, 1795905300000, 223, 1795905300000, 1795905300000);
