UPDATE jobs
SET progress_total = 5,
    progress_done = 1,
    progress_label = 'mốc'
WHERE id = 9
  AND slug = 'handoff-1-1795873744432'
  AND role_key = 'san-xuat'
  AND parent_job_id = 1
  AND progress_total IS NULL
  AND progress_done IS NULL
  AND progress_label IS NULL;
--> statement-breakpoint
UPDATE jobs
SET progress_total = 5,
    progress_done = 1,
    progress_label = 'mốc'
WHERE id = 2
  AND slug = 'ep1-vi-produce'
  AND role_key = 'san-xuat'
  AND episode_number = 1
  AND progress_total IS NULL
  AND progress_done IS NULL
  AND progress_label IS NULL;
