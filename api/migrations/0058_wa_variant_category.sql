-- UP

ALTER TABLE variants     ADD COLUMN wa_category TEXT;
ALTER TABLE delivery_log ADD COLUMN wa_credits_charged INTEGER;

INSERT INTO schema_migrations (version, applied_by) VALUES ('0058_wa_variant_category', 'migration');

-- DOWN

ALTER TABLE delivery_log DROP COLUMN IF EXISTS wa_credits_charged;
ALTER TABLE variants     DROP COLUMN IF EXISTS wa_category;
DELETE FROM schema_migrations WHERE version = '0058_wa_variant_category';
