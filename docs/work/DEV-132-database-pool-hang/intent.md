---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-27
branch: fix/dev-132-database-pool-hang
adr: none
implements: []
external_refs: ["#451", "DEV-132"]
---

# Intent: The live api must not hang on dead database connections

## Problem
On 2026-12-21 the live api stopped answering sign-in (504 from the proxy). `/health/ready` returned 503 with the database check
failing, and requests started and never finished. The container was up, and restarting it fixed it at once, so connections
in the pool were stuck, not refused. The log from before the restart was not kept, so the cause is not known: the pooler
dropping idle connections, a connection limit, or a query that never finished.

A first fix already shipped (commit a197e7c2): idle connections close after 20 seconds and connecting is bounded to 10
seconds, in the api and the worker. An alert already exists: `ServiceDown` fires when `/health/ready` has not answered
for 2 minutes. What is still open from the issue:
- a connection has no maximum age, and no query has a time limit, so one blocked query can still hold a connection for good;
- when the readiness check fails, nothing is logged about the pool, so next time we cannot tell a full pool from a dead one;
- the number of connections the api, its tenant pool and the worker can open together has not been checked against the
  Supabase pooler limit.

## Proposed outcome
- A connection is retired after a set age, and a query that runs too long is stopped by the database, so neither can hold
  the api up indefinitely. Both limits can be changed by environment variable, with safe defaults.
- When readiness fails, the log says how many connections are open and how many queries are waiting.
- The total connections ChannelOps can open is written down next to the pooler limit, so the owner can see the headroom.
- If it happens again, the owner has what is needed to tell the causes apart.

## Affected users and systems
- Users: everyone using the live app (sign-in and every page); the owner on call.
- Systems: api and worker (`src/db/pool-options.ts`, `client.ts`), `api/src/routes/health.ts`, both `.env.example` files,
  `deploy/REFERENCE.md` and `deploy/RUNBOOK.md`. No migration, no UI, no change to the alert rule expected.
- Governing ADRs: 0017 (layers), 0035 (migrations opt-out is not involved).

## Constraints
- Plain English in anything an operator reads. No connection details or secrets in logs or in the readiness response.
- A statement time limit must not break the long jobs that are meant to run long (migrations, exports, reports). Those need
  their own connection or a longer limit.
- Lint and duplicate ceilings do not rise. Every new variable is in that app's `.env.example`.
- The release rule: api and worker deploy together; no web change.

## Open questions
- [x] (owner, 2026-12-27: accepted) What default for the query time limit? Owner: Obinna. Recommendation: 30 seconds for requests, with a longer limit
  (10 minutes) for the worker and for migrations, each changeable by variable.
- [x] (owner, 2026-12-27: accepted) What default for the connection maximum age? Owner: Obinna. Recommendation: 30 minutes.
- [x] (owner, 2026-12-27: accepted, written down only) Should the connection total be checked in code (warn at startup when it passes a set limit) or only written down?
  Owner: Obinna. Recommendation: only written down in `deploy/REFERENCE.md`; there is no way to read the pooler limit from code.

## Acceptance
- A test shows a query past the time limit is cancelled, and that a stuck pool is logged with open and waiting counts when
  readiness fails.
- The settings are in both `.env.example` files and the deploy reference with the connection budget worked out.
