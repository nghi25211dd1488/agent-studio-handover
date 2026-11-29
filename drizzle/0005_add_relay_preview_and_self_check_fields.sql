ALTER TABLE `jobs` ADD COLUMN `preview_content` text;
--> statement-breakpoint
ALTER TABLE `jobs` ADD COLUMN `preview_chapter_title` text;
--> statement-breakpoint
ALTER TABLE `jobs` ADD COLUMN `character_count` integer;
--> statement-breakpoint
ALTER TABLE `jobs` ADD COLUMN `preview_duration_sec` integer;
--> statement-breakpoint
ALTER TABLE `jobs` ADD COLUMN `voice_meta` text;
--> statement-breakpoint
ALTER TABLE `jobs` ADD COLUMN `self_checks` text;
--> statement-breakpoint
ALTER TABLE `jobs` ADD COLUMN `next_role_key` text;
--> statement-breakpoint
ALTER TABLE `dispatches` ADD COLUMN `next_role_key` text;
