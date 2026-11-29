INSERT OR IGNORE INTO presences (role_key, seat_status, locked, lock_reason, location, active_job_id, bubble_text, updated_at) VALUES ('san-xuat-2', 'idle', 0, NULL, 'desk', NULL, 'Sản xuất 2 — làn sản xuất song song (George eleven_v4, dựng trên Docker XL riêng)', 1795907800000);
--> statement-breakpoint
INSERT OR IGNORE INTO presences (role_key, seat_status, locked, lock_reason, location, active_job_id, bubble_text, updated_at) VALUES ('san-xuat-3', 'idle', 0, NULL, 'desk', NULL, 'Sản xuất 3 — làn sản xuất song song (George eleven_v4, dựng trên Docker XL riêng)', 1795907800000);
--> statement-breakpoint
INSERT OR IGNORE INTO presences (role_key, seat_status, locked, lock_reason, location, active_job_id, bubble_text, updated_at) VALUES ('bien-kich-2', 'idle', 0, NULL, 'desk', NULL, 'Biên kịch 2 — Sol 6.1 Xhigh, viết lời dẫn theo JSON của pack', 1795907800000);
--> statement-breakpoint
UPDATE jobs SET role_key = 'bien-kich-2' WHERE role_key = 'bien-kich' AND status = 'queued' AND episode_number IS NOT NULL AND episode_number >= 6 AND episode_number % 2 = 0 AND artifacts = '[]' AND progress_done IS NULL AND preview_content IS NULL AND character_count IS NULL;
