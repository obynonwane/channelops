-- UP
-- A Space is joinable by any member of the organisation only when an admin marks it open. Closed by default, so no
-- existing Space changes who can get in.
ALTER TABLE spaces ADD COLUMN open_to_join BOOLEAN NOT NULL DEFAULT false;

-- DOWN
ALTER TABLE spaces DROP COLUMN IF EXISTS open_to_join;
