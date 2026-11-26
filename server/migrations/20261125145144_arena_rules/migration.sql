CREATE TABLE `arena_invites` (
	`arena_id` text NOT NULL,
	`user_id` text NOT NULL,
	CONSTRAINT `arena_invites_pk` PRIMARY KEY(`arena_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `arena_invites_user` ON `arena_invites` (`user_id`);--> statement-breakpoint
ALTER TABLE `arenas` ADD `cancelled` text;--> statement-breakpoint
ALTER TABLE `workouts` ADD `proof_until` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `workouts` SET `proof_until` = (unixepoch(`day`, '+1 day') + 46800) * 1000 - `tz_offset_min` * 60000;--> statement-breakpoint
DELETE FROM `arena_people`;--> statement-breakpoint
DELETE FROM `arenas`;--> statement-breakpoint
DELETE FROM `nicknames` WHERE `user_id` IN (SELECT `id` FROM `user` WHERE `is_anonymous` = 1);--> statement-breakpoint
ALTER TABLE `arenas` DROP COLUMN `daily_total`;--> statement-breakpoint
ALTER TABLE `arenas` DROP COLUMN `created_at`;--> statement-breakpoint
ALTER TABLE `arenas` DROP COLUMN `cancelled_at`;--> statement-breakpoint
ALTER TABLE `arena_people` DROP COLUMN `out_on`;--> statement-breakpoint
ALTER TABLE `arena_people` DROP COLUMN `left_at`;
