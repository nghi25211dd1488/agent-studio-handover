DELETE FROM `jobs` WHERE `id` = 10 AND `slug` = 'handoff-2-1795876494690';
--> statement-breakpoint
DELETE FROM `approvals` WHERE `id` = 2 AND `source_job_id` = 3;
--> statement-breakpoint
UPDATE `jobs` SET `status` = 'waiting_user', `qa_report` = NULL, `next_role_key` = NULL, `artifacts` = '[]' WHERE `id` = 3;
--> statement-breakpoint
UPDATE `presences` SET `active_job_id` = NULL, `seat_status` = 'idle', `bubble_text` = 'Đã bàn giao Tập 2 VI sang Sản xuất' WHERE `role_key` = 'bien-kich';
