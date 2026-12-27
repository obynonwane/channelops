---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
branch: fix/dev-132-database-pool-hang
---

# Plan: The live api must not hang on dead database connections

The pooler check showed it ignores a client-set query limit, so the unit drops that part (owner's choice). Write the failing tests, add the connection maximum age
to the api and worker pools, make a failed readiness check log what the database sees of our
connections, and write the limits and the connection budget into the deploy reference. One PR.

## Execution detail

### Files that change
- `api/src/db/pool-options.ts`, `worker/src/db/pool-options.ts` (modified): `max_lifetime`.
- `api/src/__tests__/db-pool-options.test.ts`, `worker/src/__tests__/db-pool-options.test.ts` (modified): the new setting, default, override and bad value.
- `api/src/repositories/health.ts` (modified): `describeSessions`, the `pg_stat_activity` read through a short-lived single connection (queries live in repositories, ADR 0017).
- `api/src/lib/db-session-log.ts` (new): one at a time, at most once in 30 seconds.
- `api/src/lib/db-session-summary.ts` (new): turns session rows into the one log line, with no connection details.
- `api/src/routes/health.ts` (modified): add `describeSessions?` to `ReadinessDeps`; log the line when a check fails.
- `api/src/__tests__/health-ready.test.ts` (modified), `api/src/__tests__/db-session-summary.test.ts` (new).
- `api/.env.example`, `worker/.env.example` (modified): the two variables.
- `deploy/REFERENCE.md` (modified): limits, connection budget, the query limit and how to set one, the log line.
- `docs/work/DEV-132-database-pool-hang/review.md` (new, after review).

### Order of work
1. Done: the pooler ignores a client-set `statement_timeout` (reported `2min`, a 35 second sleep ran to the end). The owner chose to drop it; see Deviations.
2. Write the failing tests first and commit them alone: pool-options max age (api, worker), session-summary, readiness log. Verify: they fail on the new behaviour.
3. Add `max_lifetime` to both `pool-options.ts` files. Verify: `npx vitest run src/__tests__/db-pool-options.test.ts` in api and worker.
4. Add `describeSessions`, the summary, and the readiness change. Verify: `health-ready.test.ts` and `db-session-summary.test.ts` pass; a failing check logs the line and the response body is unchanged.
5. Env example and deploy reference. Verify: `env-example` check (`python3 tools/ci/check-env-example.py`) passes.
6. Typecheck, lint (ceilings 94 api, 61 worker, unchanged), format, duplicates, gitleaks in api and worker. Verify: each exits 0.
7. Set plan `status: done` in the final commit.

### Pull requests
One PR carries all steps. The failing tests are the first commit, so the `fix has test first` check passes.

### Risks and mitigations
- The pooler refuses the startup setting -> step 1 finds out first; stop and ask before building anything else.
- A 30 minute maximum age drops a connection mid-query -> postgres.js retires a connection only when it is idle between queries.
- `describeSessions` itself hangs while the database is stuck -> 5 second limit, and any failure is logged as "could not read sessions" rather than thrown.
- `pg_stat_activity` shows only our role's sessions -> said in the log line text and the runbook.

### Proof
- Tests: requirements 1 and 2 by the two pool-options tests; 4 and 5 by the summary and readiness tests (no host, user or string in the output).
- Manual: the step 1 check against the hosted test database (done, result above). Not walked in a browser; api and worker only. The real hang cannot be reproduced here.

## Deviations log
- 2026-12-27: the spec put the session query in `lib/db-diagnostics.ts`; the plan puts the query in `repositories/health.ts` and only the formatting in `lib/`, because ADR 0017 says repositories hold queries. Same behaviour.
- 2026-12-27: owner chose option 1 after the pooler check: the app sets no query time limit. `DB_STATEMENT_TIMEOUT_SECONDS`, the worker 600 second default and the migration note are removed from the spec and plan; the runbook gets the `ALTER ROLE` statement instead. Spec amended the same day.
- 2026-12-27: the runbook text (log line meaning, the `ALTER ROLE` statement, the connection budget) went into `deploy/REFERENCE.md`, not `deploy/RUNBOOK.md`, because the owner has an uncommitted edit to `RUNBOOK.md` that a merge would collide with. `RUNBOOK.md` is untouched.
- 2026-12-27: the readiness handler's complexity limit forced the `ready` check into the helper `logDatabaseSessions`; behaviour as specified.
- 2026-12-27: review of PR #721 found postgres.js already retires connections after 30 to 60 minutes at random, so `max_lifetime` is set only from `DB_MAX_LIFETIME_SECONDS`. The session look moved to `lib/db-session-log.ts` (one at a time, once per 30 seconds, not awaited by the response) and the extra connection is force-closed after 3 seconds. Spec amended the same day.
