CREATE TABLE `stake_refunds` (
	`user_id` text NOT NULL,
	`staked_on` text NOT NULL,
	`stake` integer NOT NULL,
	`refunded_on` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `stake_refunds_user` ON `stake_refunds` (`user_id`);