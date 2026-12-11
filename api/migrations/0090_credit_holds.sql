-- UP
CREATE TABLE credit_holds (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credit_type     TEXT NOT NULL REFERENCES credit_types(credit_type),
  amount          INTEGER NOT NULL CHECK (amount > 0),
  status          TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'released')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  released_at     TIMESTAMPTZ
);
CREATE UNIQUE INDEX credit_holds_one_held_uq ON credit_holds (announcement_id, credit_type) WHERE status = 'held';
CREATE INDEX credit_holds_org_idx ON credit_holds (org_id);

-- DOWN
DROP TABLE IF EXISTS credit_holds;
