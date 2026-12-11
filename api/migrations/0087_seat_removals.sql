-- UP
-- An admin removes a seat; it takes effect at the end of the paid period (or at once when nothing is paid yet). Until
-- then the person stays in the team. One pending removal per person.
CREATE TABLE seat_removals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  take_effect_at  TIMESTAMPTZ NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'cancelled')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at    TIMESTAMPTZ
);

CREATE UNIQUE INDEX seat_removals_one_pending_uq ON seat_removals (org_id, user_id) WHERE status = 'pending';
CREATE INDEX seat_removals_due_idx ON seat_removals (take_effect_at) WHERE status = 'pending';

-- DOWN
DROP TABLE IF EXISTS seat_removals;
