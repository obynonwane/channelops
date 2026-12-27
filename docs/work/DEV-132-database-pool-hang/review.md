# Review: DEV-132

## PR #721 (`/code-review high`)

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | The diagnostic connection can leak when the database is stuck | Fixed: a 3 second timer force-closes it |
| 2 | Every failing probe opens a new connection | Fixed: one look at a time, at most once per 30 seconds (`createSessionLogger`) |
| 3 | The 503 now waits on the session look | Fixed: the look is not awaited |
| 4 | A fixed `max_lifetime` removes postgres.js's jitter; it already retires at 30 to 60 minutes | Fixed: set only from `DB_MAX_LIFETIME_SECONDS`. The intent's claim was wrong; spec amended |
| 5 | `longest running` mislabelled for idle-in-transaction; NULL-state noise | Fixed: `state_change` for open transactions, NULL-state rows left out |
| 6 | Default `describeSessions` untested; spies not restored | Fixed: test reads the local database; spies restored. Accepted: no test that a hung query is cut off (needs a database that hangs) |
| 7 | Spec and intent no longer match the code | Fixed: spec amended with the changes; the intent's retired claims are noted in the spec |
| 8 | `.env.example` says nothing about `DB_MAX_LIFETIME_SECONDS` | Fixed |
