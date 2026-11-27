CREATE TABLE `coach_job_joins` (
	`id` text PRIMARY KEY,
	`job_id` text NOT NULL,
	CONSTRAINT `fk_coach_job_joins_job_id_coach_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `coach_jobs`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `coach_job_joins_job` ON `coach_job_joins` (`job_id`);