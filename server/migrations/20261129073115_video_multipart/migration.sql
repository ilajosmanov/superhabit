CREATE TABLE `video_sweep` (
	`id` integer PRIMARY KEY,
	`cutoff` integer DEFAULT 0 NOT NULL,
	`objects_after` text DEFAULT '' NOT NULL,
	`uploads_after` text DEFAULT '' NOT NULL,
	`legacy_after` text DEFAULT '' NOT NULL,
	`legacy_phase` integer DEFAULT 0 NOT NULL,
	`last_issued_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE `video_backups` ADD `generation` text DEFAULT '' NOT NULL;
--> statement-breakpoint
UPDATE `video_backups` SET `generation` = lower(hex(randomblob(16))) WHERE `generation` = '';
--> statement-breakpoint
INSERT INTO `video_sweep` (`id`) VALUES (1);
