---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-11-30
---

# Spec: Route queries move into repositories

Every database query in the api routes moves into a repository (or a service that calls repositories), in about 19 small
pull requests, without changing any behavior. Each pull request lowers the api lint ceiling; the last turns the route import
rule into an error. The shape of a repository and the tenant-scope rule are recorded in ADR 0017.

## Requirements
1. ADR 0017 records the repository conventions (where queries live, the required `orgId`, no HTTP, own transactions, staff
   queries apart), and `CLAUDE.md` points to it.
2. Every query in `api/src/routes/**` (about 923 calls in 83 files) moves into a repository function; the route validates input,
   calls the function and shapes the response.
3. Every repository function that touches a tenant-owned table takes `orgId` as a required argument and uses it in the
   condition. The same condition that was in the route is kept, not loosened.
4. Cross-organisation queries (the admin routes) live in `api/src/repositories/admin/` and are imported only by admin routes.
5. A route that holds a `db.transaction` moves the whole transaction into one repository or service function.
6. No response body, status code, header or error text changes. Existing tests pass without being edited, except for mock
   setup where a moved import requires it (each such edit is named in that pull request).
7. A route with no test that names it gets one before its queries move (20 top-level route files have none today).
8. Each pull request lowers `--max-warnings` in `api/package.json` by at least the number of route-import warnings it removes,
   and the new counts are written in `notes/baseline.md` of this unit.
9. When no route imports the database, the route rule in `api/eslint.config.mjs` becomes an error and the ceiling reflects
   only size and complexity warnings.
10. Each pull request is run through `/code-review` against `REVIEW.md`, with tenant isolation (pass 5) checked query by query for
    the files it moves; the findings are recorded in `review.md`.

## Design
- **Mechanics of one move:** copy the query into a repository function with the same drizzle shape, add `db: Db` and `orgId`
  parameters, call it from the route with `getDb()` and the context `orgId`, delete the now-unused imports. Do not rewrite,
  reorder or optimise the query in the same step.
- **Batches (by number of query calls per file, then by domain):**
  - A: 17 files with 0 to 3 queries (connectors, health, me, audit, push, unsubscribe and similar).
  - B: 34 files with 4 to 10, in four pull requests by domain (settings and credentials, connectors and templates, delivery and
    acknowledgement, conversations and routing).
  - C: 26 files with 11 to 25, in four pull requests by domain.
  - D: the large files, each its own pull request: partners (26), spaces (29), endpoint-monitors (26), sms-credits (31),
    personalization (41). `admin.ts` (120 queries, 1,960 lines) last, in three pull requests by section, with `repositories/admin/`.
  - Final: the route rule becomes an error; `CLAUDE.md` and `REVIEW.md` updated.
- **Order inside a batch:** routes that already have tests first; the 20 untested routes get a test (using the CI Postgres) as
  their first commit in the batch.
- **What stays:** Zod validation, authorization checks, response shaping and calls to external services stay in the route (or
  move to a service in a later unit). Services keep their direct database use.

### Data
None. No tables, migrations or enums.

### Interfaces
No routes, UI, env vars or queue jobs change. No API contract change, so api and web need no joint release.

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | pass   | Not a product change                                                                       |
| with           |        |                                                                                            |
| SAAS_PRD.md    |        |                                                                                            |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | pass   | Carries out ADR 0016's layering goal; ADR 0017 records the conventions (Proposed)          |
| and accepted   |        |                                                                                            |
| ADRs not       |        |                                                                                            |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | No behavior change; the `env` gate and `send_at` handling move unchanged                   |
| product rules  |        |                                                                                            |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | pass   | This unit is the enforcement of it                                                         |
| routes HTTP    |        |                                                                                            |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | n/a    | No schema change                                                                           |
| have a working |        |                                                                                            |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | flag   | The risk of the unit. Mitigation: `orgId` required in every tenant repository function     |
| isolation: no  |        | (requirement 3), the condition copied unchanged, and a per-query check in each review      |
| query can      |        | (requirement 10)                                                                           |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | No new env vars                                                                            |
| out of code,   |        |                                                                                            |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | n/a    | None                                                                                       |
| change: api    |        |                                                                                            |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | CLAUDE.md and REVIEW.md in requirements 1 and 9                                            |
| deploy docs    |        |                                                                                            |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | yes    | ADR 0017, status Proposed                                                                  |
| or changed     |        |                                                                                            |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
- **Tenant isolation** (above): a missed or loosened `orgId` condition in a copied query would leak rows between organisations.
  The tests cannot prove the absence of a leak for routes they do not cover, which is why untested routes get a test first and why
  every review looks at each moved query.
- **Volume:** about 19 pull requests and roughly 920 query moves. Each is small, but the total is days of work; the owner may
  stop at any batch boundary, since the ceiling only ever falls.

## Open questions resolved
- Where cross-organisation queries live -> `repositories/admin/`, imported only by admin routes.
- Queries with business logic around them -> move the queries as they are; services are a later step.
- Number and order of pull requests -> about 19, smallest and best-tested first, large files last and separate.
- Stopping rule -> the route rule becomes an error with zero route warnings; services keep direct database use.

## Out of scope
- Extracting services from the route logic, and removing the direct database use in services and the worker.
- Rewriting or optimising any query, adding indexes, or changing the schema.
- A generic tenant-scoping wrapper (revisit once the move is done).
- The web app and the admin app.

## Corrections found while planning the first batch (2026-11-30)
- Intent and requirements 2 and 9 say no route imports `database.js`. A route has to obtain the database handle somewhere to call a
  repository whose functions take `db: Db` first (the existing nine do), so the rule is narrowed: routes may call `getDb()` and pass
  the handle down; they must not import `drizzle-orm` or `db/*`. This is recorded in ADR 0017 and as a later change on ADR 0016.
  Effect on the ceiling: 347 to 264 (the 83 `database.js` imports, one per route file, stop counting); every remaining route-import
  warning is a real query-level import. "Zero route warnings" still means no `drizzle-orm` and no `db/*` import in any route.

