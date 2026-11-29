DELETE FROM job_messages WHERE job_id IN (SELECT id FROM jobs WHERE slug LIKE 'dispatch-%' AND EXISTS (SELECT 1 FROM jobs p WHERE p.slug LIKE 'ep-%-en' AND substr(p.title, 1, 9) = substr(jobs.title, 1, 9)));
--> statement-breakpoint
DELETE FROM approvals WHERE source_job_id IN (SELECT id FROM jobs WHERE slug LIKE 'dispatch-%' AND EXISTS (SELECT 1 FROM jobs p WHERE p.slug LIKE 'ep-%-en' AND substr(p.title, 1, 9) = substr(jobs.title, 1, 9)));
--> statement-breakpoint
DELETE FROM questions WHERE job_id IN (SELECT id FROM jobs WHERE slug LIKE 'dispatch-%' AND EXISTS (SELECT 1 FROM jobs p WHERE p.slug LIKE 'ep-%-en' AND substr(p.title, 1, 9) = substr(jobs.title, 1, 9)));
--> statement-breakpoint
DELETE FROM jobs WHERE slug LIKE 'dispatch-%' AND EXISTS (SELECT 1 FROM jobs p WHERE p.slug LIKE 'ep-%-en' AND substr(p.title, 1, 9) = substr(jobs.title, 1, 9));
