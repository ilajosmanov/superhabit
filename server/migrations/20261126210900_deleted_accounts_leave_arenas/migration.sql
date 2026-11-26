DELETE FROM `arena_people` WHERE `arena_id` IN (SELECT `id` FROM `arenas` WHERE `ended_on` IS NULL) AND `out_day` IS NULL AND `user_id` NOT IN (SELECT `id` FROM `user`);--> statement-breakpoint
DELETE FROM `nicknames` WHERE `user_id` NOT IN (SELECT `id` FROM `user`);--> statement-breakpoint
CREATE TABLE `tombstones` AS SELECT DISTINCT `user_id` AS `old`, '' AS `new` FROM `arena_people` WHERE `user_id` LIKE 'deleted:%' UNION SELECT `owner_id`, '' FROM `arenas` WHERE `owner_id` LIKE 'deleted:%';--> statement-breakpoint
UPDATE `tombstones` SET `new` = 'deleted:' || lower(hex(randomblob(16)));--> statement-breakpoint
UPDATE `arena_people` SET `user_id` = t.`new` FROM `tombstones` t WHERE `arena_people`.`user_id` = t.`old`;--> statement-breakpoint
UPDATE `arenas` SET `owner_id` = t.`new` FROM `tombstones` t WHERE `arenas`.`owner_id` = t.`old`;--> statement-breakpoint
DROP TABLE `tombstones`;
