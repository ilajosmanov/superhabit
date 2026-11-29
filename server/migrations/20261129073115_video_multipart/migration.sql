CREATE TABLE `video_sweep` (
	`id` integer PRIMARY KEY,
	`cutoff` integer DEFAULT 0 NOT NULL,
	`objects_after` text DEFAULT '' NOT NULL,
	`uploads_after` text DEFAULT '' NOT NULL,
	`last_issued_at` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `video_sweep_singleton` CHECK (`id` = 1)
);
--> statement-breakpoint
INSERT INTO `video_sweep` (`id`) VALUES (
	CASE WHEN EXISTS (SELECT 1 FROM `videos` WHERE `key` GLOB 'videos/*' AND `key` NOT GLOB 'videos/*/*') THEN 0 ELSE 1 END
);
--> statement-breakpoint
ALTER TABLE `video_backups` ADD `generation` text DEFAULT '' NOT NULL;
--> statement-breakpoint
UPDATE `video_backups` SET `generation` = lower(hex(randomblob(16))) WHERE `generation` = '';
--> statement-breakpoint
DROP TABLE `video_removals`;
