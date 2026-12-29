# Review: DEV-132

## PR #721 (`/code-review high`)

+---+-------------------------------------+----------------------------------------------------------------------------+
| # | Finding                             | Disposition                                                                |
+===+=====================================+============================================================================+
| 1 | The diagnostic connection can leak  | Fixed: a 3 second timer force-closes it                                    |
|   | when the database is stuck          |                                                                            |
+---+-------------------------------------+----------------------------------------------------------------------------+
| 2 | Every failing probe opens a new     | Fixed: one look at a time, at most once per 30 seconds                     |
|   | connection                          | (`createSessionLogger`)                                                    |
+---+-------------------------------------+----------------------------------------------------------------------------+
| 3 | The 503 now waits on the session    | Fixed: the look is not awaited                                             |
|   | look                                |                                                                            |
+---+-------------------------------------+----------------------------------------------------------------------------+
| 4 | A fixed `max_lifetime` removes      | Fixed: set only from `DB_MAX_LIFETIME_SECONDS`. The intent's claim was     |
|   | postgres.js's jitter; it already    | wrong; spec amended                                                        |
|   | retires at 30 to 60 minutes         |                                                                            |
+---+-------------------------------------+----------------------------------------------------------------------------+
| 5 | `longest running` mislabelled for   | Fixed: `state_change` for open transactions, NULL-state rows left out      |
|   | idle-in-transaction; NULL-state     |                                                                            |
|   | noise                               |                                                                            |
+---+-------------------------------------+----------------------------------------------------------------------------+
| 6 | Default `describeSessions`          | Fixed: test reads the local database; spies restored. Accepted: no test    |
|   | untested; spies not restored        | that a hung query is cut off (needs a database that hangs)                 |
+---+-------------------------------------+----------------------------------------------------------------------------+
| 7 | Spec and intent no longer match the | Fixed: spec amended with the changes; the intent's retired claims are      |
|   | code                                | noted in the spec                                                          |
+---+-------------------------------------+----------------------------------------------------------------------------+
| 8 | `.env.example` says nothing about   | Fixed                                                                      |
|   | `DB_MAX_LIFETIME_SECONDS`           |                                                                            |
+---+-------------------------------------+----------------------------------------------------------------------------+
