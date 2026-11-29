UPDATE jobs SET role_key = 'kiem-duyet' WHERE role_key = 'nghien-cuu';
--> statement-breakpoint
UPDATE jobs SET role_key = 'phan-xu' WHERE role_key = 'neon';
--> statement-breakpoint
UPDATE jobs SET next_role_key = 'kiem-duyet' WHERE next_role_key = 'nghien-cuu';
--> statement-breakpoint
UPDATE jobs SET next_role_key = 'phan-xu' WHERE next_role_key = 'neon';
--> statement-breakpoint
UPDATE jobs SET next_role_key = 'kiem-duyet' WHERE role_key = 'bien-kich' AND next_role_key = 'san-xuat';
--> statement-breakpoint
UPDATE dispatches SET role_key = 'kiem-duyet' WHERE role_key = 'nghien-cuu';
--> statement-breakpoint
UPDATE dispatches SET role_key = 'phan-xu' WHERE role_key = 'neon';
--> statement-breakpoint
UPDATE dispatches SET next_role_key = 'kiem-duyet' WHERE next_role_key = 'nghien-cuu';
--> statement-breakpoint
UPDATE dispatches SET next_role_key = 'phan-xu' WHERE next_role_key = 'neon';
--> statement-breakpoint
UPDATE approvals SET from_role_key = 'kiem-duyet' WHERE from_role_key = 'nghien-cuu';
--> statement-breakpoint
UPDATE approvals SET from_role_key = 'phan-xu' WHERE from_role_key = 'neon';
--> statement-breakpoint
UPDATE approvals SET suggested_next_role_key = 'kiem-duyet' WHERE suggested_next_role_key = 'nghien-cuu';
--> statement-breakpoint
UPDATE approvals SET suggested_next_role_key = 'phan-xu' WHERE suggested_next_role_key = 'neon';
--> statement-breakpoint
UPDATE questions SET from_role_key = 'kiem-duyet' WHERE from_role_key = 'nghien-cuu';
--> statement-breakpoint
UPDATE questions SET from_role_key = 'phan-xu' WHERE from_role_key = 'neon';
--> statement-breakpoint
UPDATE job_messages SET role_key = 'kiem-duyet' WHERE role_key = 'nghien-cuu';
--> statement-breakpoint
UPDATE job_messages SET role_key = 'phan-xu' WHERE role_key = 'neon';
--> statement-breakpoint
UPDATE presences SET role_key = 'kiem-duyet' WHERE role_key = 'nghien-cuu';
--> statement-breakpoint
UPDATE presences SET role_key = 'phan-xu' WHERE role_key = 'neon';
--> statement-breakpoint
UPDATE presences SET bubble_text = 'Kiểm duyệt DeepSeek V4.1 Flash — soát kịch bản ngay sau khi Sol viết xong' WHERE role_key = 'kiem-duyet';
--> statement-breakpoint
UPDATE presences SET locked = 0, lock_reason = NULL, seat_status = 'working', bubble_text = 'Phán Xử Jev — đang phán quyết tại mọi cổng chuyển giao (TypeSafe chính thức)' WHERE role_key = 'phan-xu';
--> statement-breakpoint
UPDATE resources SET quota_summary = 'Pool free 1M token/ngày: DeepSeek V4.1 Flash (ghế Kiểm duyệt) + GPT-6 Luna · Jev (ghế Phán Xử) tính credits riêng' WHERE id = 'res-01-experiential';
--> statement-breakpoint
UPDATE resources SET quota_summary = 'Quota Free Tier theo ngày' WHERE id = 'res-04-gemini';
