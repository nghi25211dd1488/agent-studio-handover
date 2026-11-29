CREATE TABLE job_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL,
  sender TEXT NOT NULL,
  role_key TEXT,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  answered_at INTEGER
);
--> statement-breakpoint
INSERT INTO job_messages (job_id, sender, role_key, body, status, created_at, answered_at)
SELECT 8, 'coordinator', NULL, 'Ghế Biên kịch đã sẵn sàng. Anh cho em chủ đề của tập 3, em kích hoạt Sol viết ngay và cập nhật tiến độ tại thẻ việc này.', 'replied', (strftime('%s', 'now') * 1000), NULL
WHERE EXISTS (SELECT 1 FROM jobs WHERE id = 8 AND title = 'Viết kịch bản tập 3 đi')
  AND NOT EXISTS (SELECT 1 FROM job_messages);
