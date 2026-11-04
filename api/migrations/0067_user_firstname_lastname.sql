-- UP
-- Add first_name and last_name to Better Auth's user table
ALTER TABLE "user"
  ADD COLUMN first_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN last_name  TEXT NOT NULL DEFAULT '';

-- Add first_name and last_name to our application users table
ALTER TABLE users
  ADD COLUMN first_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN last_name  TEXT NOT NULL DEFAULT '';

-- DOWN
ALTER TABLE "user"
  DROP COLUMN IF EXISTS first_name,
  DROP COLUMN IF EXISTS last_name;

ALTER TABLE users
  DROP COLUMN IF EXISTS first_name,
  DROP COLUMN IF EXISTS last_name;
