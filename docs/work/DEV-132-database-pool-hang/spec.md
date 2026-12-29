---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
---

# Spec: The live api must not hang on dead database connections

When the readiness check fails, the log says what the database sees of ChannelOps' connections.
The connection total is written down next to the pooler limit. The idle and connect limits and the `ServiceDown` alert from
the first fix stay as they are.

## Requirements
1. `poolOptions` (api and worker) sets `max_lifetime` only when `DB_MAX_LIFETIME_SECONDS` is set to a positive number; otherwise postgres.js keeps its own default of 30 to 60 minutes chosen at random.
2. A bad `DB_MAX_LIFETIME_SECONDS` (not a number, zero or negative) is ignored.
3. The app does not set a query time limit (see Amended).
4. When any readiness check fails, one log line is written with: the pool's configured maximum, and, when a short extra
   connection (3 second limit, then it is closed) can be opened, the count of this database's sessions by state (active, idle, idle in
   transaction) and the longest time one has been running. If that extra connection fails, the line says so.
5. The log line and the readiness response never include the connection string, user, host or any secret.
6. `api/.env.example` and `worker/.env.example` list `DB_MAX_LIFETIME_SECONDS`.
7. `deploy/REFERENCE.md` records the limits (idle, connect, maximum age, and the database role's own 2 minute query limit) and the connection budget: api main pool 10 (default), tenant pool
   `TENANT_POOL_MAX` (default 10), worker pool (default 10), so up to 30 server connections plus 1 for each migration run,
   against the Supabase pooler's client-connection limit, which the owner reads from the Supabase dashboard (not readable
   from code). `deploy/REFERENCE.md` also says what the new log line means and gives the one `ALTER ROLE` statement to set a different query limit on the database.

## Design
`pool-options.ts` in each app sets the postgres.js option `max_lifetime` (client-side) from the existing `seconds` helper. The readiness route's `catch` blocks call one small function, `describeSessions`, which reads `pg_stat_activity` for the current database through a throwaway single connection.
A route may not import the db folder, so the route calls the service-layer function through `ReadinessDeps` (the existing
dependency object) and the test passes a fake.

### Data
None. No migration.

### Interfaces
One optional env var in api and worker. No route, schema or response change. The readiness JSON is unchanged.

### Role and route matrix
Not applicable.

## Policy check
+-------------------------------------------------------+--------+-----------------------------------------------------+
| Policy                                                | Result | Note                                                |
+=======================================================+========+=====================================================+
| Consistent with SAAS_PRD.md (or the departure is      | pass   | PRD does not describe pool settings                 |
| stated)                                               |        |                                                     |
+-------------------------------------------------------+--------+-----------------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a | pass   |                                                     |
| new ADR                                               |        |                                                     |
+-------------------------------------------------------+--------+-----------------------------------------------------+
| CLAUDE.md product rules hold (plain language, env     | pass   | no UI                                               |
| gate, UTC, one variant per platform)                  |        |                                                     |
+-------------------------------------------------------+--------+-----------------------------------------------------+
| Layering: routes HTTP only, services logic,           | pass   | the session query sits in a service called through  |
| repositories queries                                  |        | `ReadinessDeps`, not in the route                   |
+-------------------------------------------------------+--------+-----------------------------------------------------+
| Migrations have a working DOWN and replay on an empty | n/a    |                                                     |
| database                                              |        |                                                     |
+-------------------------------------------------------+--------+-----------------------------------------------------+
| Tenant isolation: no query can return another org's   | n/a    | `pg_stat_activity` has no tenant rows               |
| rows                                                  |        |                                                     |
+-------------------------------------------------------+--------+-----------------------------------------------------+
| Access: a role-by-route table names the role every    | n/a    |                                                     |
| changing route needs                                  |        |                                                     |
+-------------------------------------------------------+--------+-----------------------------------------------------+
| Secrets stay out of code, logs, images, telemetry;    | pass   | requirement 5 and 6                                 |
| new env vars in .env.example                          |        |                                                     |
+-------------------------------------------------------+--------+-----------------------------------------------------+
| API contract change: api and web released together    | n/a    | none; api and worker deploy together                |
+-------------------------------------------------------+--------+-----------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this    | pass   | REFERENCE                                           |
| unit                                                  |        |                                                     |
+-------------------------------------------------------+--------+-----------------------------------------------------+
| Decision made or changed (write the ADR now)          | no     |                                                     |
+-------------------------------------------------------+--------+-----------------------------------------------------+

## Flagged concerns
- `pg_stat_activity` on Supabase may show only this role's own sessions. The log line is a clue, not a full picture.
- This does not prove the cause of the 21 December hang.

## Amended 2026-12-27
The first plan step tried a session `statement_timeout` of 30 seconds through the Supabase transaction pooler (port 6543) on the
hosted test database. The pooler ignored it: the session reported the role's own `2min`, and a 35 second sleep ran to the end.
The owner chose (option 1) to drop the app-set query limit. The database role already stops a query at 2 minutes, and the 21
December symptoms point to dead connections, which the idle close and the maximum age address. Requirements 2 and 3 above were
rewritten, the `DB_STATEMENT_TIMEOUT_SECONDS` variable and the worker 10 minute default were removed, and the Flagged concern
about the pooler refusing the setting is resolved by this change.

## Open questions resolved
- Query time limit default -> dropped; see Amended (owner, 2026-12-27).
- Connection maximum age -> 30 minutes (owner, 2026-12-27).
- Connection total checked in code? -> no, written down only (owner, 2026-12-27).

## Out of scope
- Changing the idle or connect limits, the `ServiceDown` alert, or the pool sizes.
- Per-route time limits, retries, or a circuit breaker.
- A connection-count metric in Prometheus.

## Amended again 2026-12-27 (review of PR #721)
- postgres.js already retires every connection after 30 to 60 minutes (random, `max_lifetime` default). The intent was wrong that
  a connection had no maximum age. The app now sets a fixed age only when `DB_MAX_LIFETIME_SECONDS` is given.
- The look at the sessions is one at a time and at most one per 30 seconds, and the readiness answer does not wait for it,
  so a loop of failing probes cannot add connections or delay the 503.
- The extra connection is forced closed after 3 seconds, so a stuck database cannot leave it open.
- `longest running` counts an open transaction from its last state change, and rows with no state are left out.
- The acceptance line about a query past the time limit being cancelled, and about "waiting" counts, no longer applies:
  the query limit was dropped (see Amended) and postgres.js does not expose waiting counts; the database-side session counts
  stand in.
