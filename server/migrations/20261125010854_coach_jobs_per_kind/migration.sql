DROP INDEX IF EXISTS `coach_jobs_running`;--> statement-breakpoint
CREATE UNIQUE INDEX `coach_jobs_running_kind` ON `coach_jobs` (`user_id`,`kind`) WHERE "coach_jobs"."status" = 'running';