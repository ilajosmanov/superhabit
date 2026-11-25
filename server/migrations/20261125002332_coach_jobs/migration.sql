CREATE TABLE `coach_jobs` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`review_id` integer,
	`created_at` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `coach_jobs_created` ON `coach_jobs` (`user_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `coach_jobs_running` ON `coach_jobs` (`user_id`) WHERE "coach_jobs"."status" = 'running';--> statement-breakpoint
ALTER TABLE `coach_reviews` DROP COLUMN `next_asked`;