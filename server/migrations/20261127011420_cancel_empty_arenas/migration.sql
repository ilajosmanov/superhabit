UPDATE `arenas` SET `cancelled` = 'tooFew', `ended_on` = date('now'), `winners` = 0 WHERE `ended_on` IS NULL AND NOT EXISTS (SELECT 1 FROM `arena_people` p WHERE p.`arena_id` = `arenas`.`id`);
