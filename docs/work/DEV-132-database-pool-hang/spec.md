---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
---

# Spec: The live api must not hang on dead database connections

Every live connection is retired after 30 minutes, and the database stops any request query that runs past 30 seconds (the
worker allows 10 minutes). When the readiness check fails, the log says what the database sees of ChannelOps' connections.
The connection total is written down next to the pooler limit. The idle and connect limits and the `ServiceDown` alert from
the first fix stay as they are.

## Requirements
1. `poolOptions` (api and worker) sets `max_lifetime` from `DB_MAX_LIFETIME_SECONDS`, default 1800.
2. `poolOptions` sets the session `statement_timeout` from `DB_STATEMENT_TIMEOUT_SECONDS`: default 30 in the api, 600 in the
   worker. A value of 0 leaves it off. A bad value (not a number, negative) falls back to the default, as the existing two do.
3. Migrations are not affected: they open their own single connection (`migrate.ts`) and do not use `poolOptions`.
4. When any readiness check fails, one log line is written with: the pool's configured maximum, and, when a short extra
   connection (5 second limit) can be opened, the count of this database's sessions by state (active, idle, idle in
   transaction) and the longest time one has been running. If that extra connection fails, the line says so.
5. The log line and the readiness response never include the connection string, user, host or any secret.
6. `api/.env.example` and `worker/.env.example` list `DB_MAX_LIFETIME_SECONDS` and `DB_STATEMENT_TIMEOUT_SECONDS`.
7. `deploy/REFERENCE.md` records the three limits and the connection budget: api main pool 10 (default), tenant pool
   `TENANT_POOL_MAX` (default 10), worker pool (default 10), so up to 30 server connections plus 1 for each migration run,
   against the Supabase pooler's client-connection limit, which the owner reads from the Supabase dashboard (not readable
   from code). `deploy/RUNBOOK.md` says what to save before restarting and what the new log line means.

## Design
`pool-options.ts` in each app gains two helpers like the existing `seconds`. The postgres.js option `max_lifetime` is
client-side. `statement_timeout` is sent as a session setting at connection start (postgres.js `connection` option, in
milliseconds). The readiness route's `catch` blocks call one small function, `describePoolFailure`, in a new file
`api/src/lib/db-diagnostics.ts`, which reads `pg_stat_activity` for the current database through a throwaway single connection.
A route may not import the db folder, so the route calls the service-layer function through `ReadinessDeps` (the existing
dependency object) and the test passes a fake.

### Data
None. No migration.

### Interfaces
Two optional env vars in api and worker. No route, schema or response change. The readiness JSON is unchanged.

### Role and route matrix
Not applicable.

## Policy check
| Policy | Result | Note |
|--------|--------|------|
| Consistent with SAAS_PRD.md (or the departure is stated) | pass | PRD does not describe pool settings |
| Locked stack and accepted ADRs not contradicted, or a new ADR | pass | |
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per platform) | pass | no UI |
| Layering: routes HTTP only, services logic, repositories queries | pass | the session query sits in a service called through `ReadinessDeps`, not in the route |
| Migrations have a working DOWN and replay on an empty database | n/a | |
| Tenant isolation: no query can return another org's rows | n/a | `pg_stat_activity` has no tenant rows |
| Access: a role-by-route table names the role every changing route needs | n/a | |
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example | pass | requirement 5 and 6 |
| API contract change: api and web released together | n/a | none; api and worker deploy together |
| CLAUDE.md, deploy docs and the PRD updated in this unit | pass | REFERENCE and RUNBOOK |
| Decision made or changed (write the ADR now) | no | |

## Flagged concerns
- **The Supabase transaction pooler (port 6543) may refuse or ignore a session `statement_timeout`** sent at connection start.
  The plan checks this first against the hosted test database with one harmless query. If it is refused, the timeout is
  applied per query another way (a time-limited wrapper that cancels the query), and I come back to you before building that.
- A 30 second limit could cut a legitimate slow request in the api. The limit is changeable, and a query stopped this way
  becomes an error the owner can see in the log; 0 turns it off.
- `pg_stat_activity` on Supabase may show only this role's own sessions. The log line is a clue, not a full picture.
- This does not prove the cause of the 21 December hang.

## Open questions resolved
- Query time limit default -> 30 seconds api, 600 seconds worker (owner, 2026-12-27).
- Connection maximum age -> 30 minutes (owner, 2026-12-27).
- Connection total checked in code? -> no, written down only (owner, 2026-12-27).

## Out of scope
- Changing the idle or connect limits, the `ServiceDown` alert, or the pool sizes.
- Per-route time limits, retries, or a circuit breaker.
- A connection-count metric in Prometheus.
