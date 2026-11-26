ALTER TABLE `coach_reviews` ADD `next` text;--> statement-breakpoint
ALTER TABLE `coach_reviews` ADD `next_asked` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `coach_reviews` DROP COLUMN `profile`;