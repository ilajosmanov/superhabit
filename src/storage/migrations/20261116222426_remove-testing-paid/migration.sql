-- The old dev-only Paid switch stored a boolean, never a store entitlement.
DELETE FROM `settings` WHERE `key` = 'paid' AND json_type(`value`) = 'true';
