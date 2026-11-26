DROP TABLE `arena_invites`;--> statement-breakpoint
DROP TABLE `arena_people`;--> statement-breakpoint
CREATE TABLE `arena_people` (
	`arena_id` text NOT NULL,
	`user_id` text NOT NULL,
	`joined_at` integer NOT NULL,
	`joined_on` text NOT NULL,
	`alias` integer NOT NULL,
	`stake` integer NOT NULL,
	`out_day` integer,
	`payout` integer,
	`seen_at` integer,
	CONSTRAINT `arena_people_pk` PRIMARY KEY(`arena_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `arena_people_user` ON `arena_people` (`user_id`);--> statement-breakpoint
DROP TABLE `arenas`;--> statement-breakpoint
CREATE TABLE `arenas` (
	`id` text PRIMARY KEY,
	`owner_id` text NOT NULL,
	`code` text NOT NULL UNIQUE,
	`name` text NOT NULL,
	`plan` text NOT NULL,
	`days` integer NOT NULL,
	`daily_total` integer NOT NULL,
	`endless` integer NOT NULL,
	`public` integer DEFAULT true NOT NULL,
	`starts_on` text NOT NULL,
	`stake` integer NOT NULL,
	`size` integer NOT NULL,
	`cancelled` text,
	`ended_on` text,
	`judged_through` integer DEFAULT 0 NOT NULL,
	`winners` integer
);
--> statement-breakpoint
CREATE INDEX `arenas_owner` ON `arenas` (`owner_id`);--> statement-breakpoint
CREATE INDEX `arenas_open` ON `arenas` (`ended_on`,`starts_on`);--> statement-breakpoint
CREATE INDEX `arenas_listed` ON `arenas` (`public`,`ended_on`,`starts_on`);
