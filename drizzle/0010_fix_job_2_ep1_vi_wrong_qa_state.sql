UPDATE jobs
SET status = 'running',
    progress_done = 1,
    qa_report = NULL
WHERE id = 2
  AND slug = 'ep1-vi-produce'
  AND role_key = 'san-xuat'
  AND episode_number = 1
  AND status = 'waiting_qa'
  AND progress_done = 2
  AND progress_total = 5
  AND progress_label = 'mốc'
  AND qa_report IS NOT NULL;
