CREATE TABLE `video_backups` (
	`user_id` text PRIMARY KEY NOT NULL,
	`backing_up` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `video_keepers` (
	`user_id` text PRIMARY KEY NOT NULL,
	`checked_at` integer NOT NULL,
	`pro_ended_at` integer
);
--> statement-breakpoint
CREATE TABLE `videos` (
	`user_id` text NOT NULL,
	`set_id` text NOT NULL,
	`take` integer NOT NULL,
	`type` text NOT NULL,
	`key` text NOT NULL,
	CONSTRAINT `videos_pk` PRIMARY KEY(`user_id`, `set_id`, `take`)
);
--> statement-breakpoint
CREATE INDEX `videos_key` ON `videos` (`key`);