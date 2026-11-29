CREATE TABLE `video_uploads` (
	`key` text PRIMARY KEY,
	`user_id` text,
	`set_id` text NOT NULL,
	`take` integer NOT NULL,
	`type` text NOT NULL,
	`pending` integer NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT `fk_video_uploads_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE INDEX `video_uploads_take` ON `video_uploads` (`user_id`,`set_id`,`take`,`type`);--> statement-breakpoint
CREATE INDEX `video_uploads_expiry` ON `video_uploads` (`expires_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `video_uploads_pending` ON `video_uploads` (`user_id`,`set_id`,`take`,`type`) WHERE "video_uploads"."pending" = 1;