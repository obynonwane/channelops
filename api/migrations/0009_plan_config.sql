-- UP

ALTER TABLE orgs
  ADD COLUMN plan_override_channels INTEGER,
  ADD COLUMN plan_override_seats     INTEGER,
  ADD COLUMN plan_override_spaces    INTEGER;

-- DOWN

ALTER TABLE orgs
  DROP COLUMN plan_override_channels,
  DROP COLUMN plan_override_seats,
  DROP COLUMN plan_override_spaces;
