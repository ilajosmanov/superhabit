CREATE TABLE `video_uploads` (
	`key` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`set_id` text NOT NULL,
	`take` integer NOT NULL,
	`type` text NOT NULL,
	`pending` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `video_uploads_take` ON `video_uploads` (`user_id`,`set_id`,`take`,`type`);--> statement-breakpoint
CREATE INDEX `video_uploads_expiry` ON `video_uploads` (`expires_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `video_uploads_pending` ON `video_uploads` (`user_id`,`set_id`,`take`,`type`) WHERE "video_uploads"."pending" = 1;