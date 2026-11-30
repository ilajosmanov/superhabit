CREATE TABLE `consent_deliveries` (
	`user_id` text NOT NULL,
	`install_id` text NOT NULL,
	`kind` text NOT NULL,
	`sequence` integer NOT NULL,
	CONSTRAINT `consent_deliveries_pk` PRIMARY KEY(`user_id`, `install_id`, `kind`),
	CONSTRAINT `fk_consent_deliveries_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
