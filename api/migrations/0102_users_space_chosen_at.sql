-- UP
ALTER TABLE users ADD COLUMN space_chosen_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE users ALTER COLUMN space_chosen_at DROP DEFAULT;

-- DOWN
ALTER TABLE users DROP COLUMN space_chosen_at;
