CREATE TABLE `waitlist` (
	`email` text NOT NULL,
	`platform` text NOT NULL,
	`joined_at` integer NOT NULL,
	CONSTRAINT `waitlist_pk` PRIMARY KEY(`email`, `platform`),
	CONSTRAINT "waitlist_platform" CHECK("platform" in ('android', 'ios'))
);
