CREATE TABLE `arena_people` (
	`arena_id` text NOT NULL,
	`user_id` text NOT NULL,
	`joined_at` integer NOT NULL,
	`stake` integer NOT NULL,
	`out_on` text,
	`out_day` integer,
	`left_at` integer,
	`payout` integer,
	`seen_at` integer,
	CONSTRAINT `arena_people_pk` PRIMARY KEY(`arena_id`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `arenas` (
	`id` text PRIMARY KEY,
	`owner_id` text NOT NULL,
	`code` text NOT NULL UNIQUE,
	`name` text NOT NULL,
	`plan` text NOT NULL,
	`daily_total` integer NOT NULL,
	`days` integer,
	`starts_on` text NOT NULL,
	`stake` integer NOT NULL,
	`size` integer NOT NULL,
	`created_at` integer NOT NULL,
	`cancelled_at` integer,
	`ended_on` text,
	`judged_through` integer DEFAULT 0 NOT NULL,
	`winners` integer
);
--> statement-breakpoint
CREATE TABLE `nicknames` (
	`user_id` text PRIMARY KEY,
	`name` text NOT NULL,
	`key` text NOT NULL UNIQUE,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `deletions` ADD `leaves_on` text;--> statement-breakpoint
DROP INDEX IF EXISTS `league_weeks_board`;--> statement-breakpoint
CREATE INDEX `arena_people_user` ON `arena_people` (`user_id`);--> statement-breakpoint
CREATE INDEX `arenas_owner` ON `arenas` (`owner_id`);--> statement-breakpoint
CREATE INDEX `arenas_open` ON `arenas` (`ended_on`,`starts_on`);--> statement-breakpoint
DROP TABLE `leaderboard_choices`;--> statement-breakpoint
DROP TABLE `league_closes`;--> statement-breakpoint
DROP TABLE `league_weeks`;