---
stage: plan
status: approved
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
branch: fix/dev-132-database-pool-hang
---

# Plan: The live api must not hang on dead database connections

First check that the Supabase pooler accepts a query time limit. Then write the failing tests, add the connection maximum age
and the query time limit to the api and worker pools, make a failed readiness check log what the database sees of our
connections, and write the limits and the connection budget into the deploy docs. One PR.

## Execution detail

### Files that change
- `api/src/db/pool-options.ts`, `worker/src/db/pool-options.ts` (modified): `max_lifetime` and `statement_timeout`.
- `api/src/__tests__/db-pool-options.test.ts`, `worker/src/__tests__/db-pool-options.test.ts` (modified): the new settings, defaults, 0 and bad values.
- `api/src/repositories/health.ts` (modified): `describeSessions`, the `pg_stat_activity` read through a short-lived single connection (queries live in repositories, ADR 0017).
- `api/src/lib/db-session-summary.ts` (new): turns session rows into the one log line, with no connection details.
- `api/src/routes/health.ts` (modified): add `describeSessions?` to `ReadinessDeps`; log the line when a check fails.
- `api/src/__tests__/health-ready.test.ts` (modified), `api/src/__tests__/db-session-summary.test.ts` (new).
- `api/.env.example`, `worker/.env.example` (modified): the two variables.
- `deploy/REFERENCE.md`, `deploy/RUNBOOK.md` (modified): limits, connection budget, what to save before a restart, the log line.
- `docs/work/DEV-132-database-pool-hang/review.md` (new, after review).

### Order of work
1. Check the pooler accepts a session time limit: one `SELECT current_setting('statement_timeout')` through the hosted test database's transaction pooler with the option set, from a scratch script (no data read or written). Verify: it returns the value set. If the pooler refuses or ignores it, stop and ask the owner (spec, flagged concern).
2. Write the failing tests first and commit them alone: pool-options (api, worker), session-summary, readiness log. Verify: they fail on the new behaviour.
3. Add the two settings to both `pool-options.ts` files. Verify: `npx vitest run src/__tests__/db-pool-options.test.ts` in api and worker.
4. Add `describeSessions`, the summary, and the readiness change. Verify: `health-ready.test.ts` and `db-session-summary.test.ts` pass; a failing check logs the line and the response body is unchanged.
5. Env examples and deploy docs. Verify: `env-example` check (`python3 tools/ci/check-env-example.py`) passes.
6. Typecheck, lint (ceilings 94 api, 61 worker, unchanged), format, duplicates, gitleaks in api and worker. Verify: each exits 0.
7. Set plan `status: done` in the final commit.

### Pull requests
One PR carries all steps. The failing tests are the first commit, so the `fix has test first` check passes.

### Risks and mitigations
- The pooler refuses the startup setting -> step 1 finds out first; stop and ask before building anything else.
- A time limit cuts a long worker job -> worker default is 600 seconds, changeable, 0 turns it off.
- `describeSessions` itself hangs while the database is stuck -> 5 second limit, and any failure is logged as "could not read sessions" rather than thrown.
- `pg_stat_activity` shows only our role's sessions -> said in the log line text and the runbook.

### Proof
- Tests: requirements 1 and 2 by the two pool-options tests; 4 and 5 by the summary and readiness tests (no host, user or string in the output); 3 by an existing migrate test that `migrate.ts` does not import `poolOptions`.
- Manual: the step 1 check against the hosted test database. Not walked in a browser; api and worker only. The real hang cannot be reproduced here.

## Deviations log
- 2026-12-27: the spec put the session query in `lib/db-diagnostics.ts`; the plan puts the query in `repositories/health.ts` and only the formatting in `lib/`, because ADR 0017 says repositories hold queries. Same behaviour.
