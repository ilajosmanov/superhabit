PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_consents` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`policy_version` text NOT NULL,
	`granted_at` integer NOT NULL,
	`withdrawn_at` integer,
	CONSTRAINT "consents_kind" CHECK("kind" in ('traces', 'video', 'ads'))
);
--> statement-breakpoint
INSERT INTO `__new_consents`(`id`, `user_id`, `kind`, `policy_version`, `granted_at`, `withdrawn_at`) SELECT `id`, `user_id`, `kind`, `policy_version`, `granted_at`, `withdrawn_at` FROM `consents`;--> statement-breakpoint
DROP TABLE `consents`;--> statement-breakpoint
ALTER TABLE `__new_consents` RENAME TO `consents`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `consents_in_force` ON `consents` (`user_id`,`kind`) WHERE "consents"."withdrawn_at" is null;