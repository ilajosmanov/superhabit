CREATE TABLE `coach_reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`written_on` text NOT NULL,
	`profile` text NOT NULL,
	`month` text NOT NULL,
	`review` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `runs` ADD `leave_reason` text;--> statement-breakpoint
ALTER TABLE `workouts` ADD `effort` text;--> statement-breakpoint
CREATE INDEX `coach_reviews_created` ON `coach_reviews` (`user_id`,`created_at`);