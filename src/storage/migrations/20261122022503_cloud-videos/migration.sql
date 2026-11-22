CREATE TABLE `cloud_videos` (
	`set_id` text NOT NULL,
	`take` integer NOT NULL,
	`type` text NOT NULL,
	CONSTRAINT `cloud_videos_pk` PRIMARY KEY(`set_id`, `take`)
);
