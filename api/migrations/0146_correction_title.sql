-- UP
ALTER TABLE correction_log ADD COLUMN corrected_title TEXT;

-- DOWN
ALTER TABLE correction_log DROP COLUMN IF EXISTS corrected_title;
