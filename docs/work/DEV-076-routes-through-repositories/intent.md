---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-11-30
branch: feat/dev-076-routes-through-repositories
adr: none
implements: [0016]
external_refs: ["#131", "DEV-076", "CLAUDE.md Why Hono over NestJS (api layering)", "docs/work/DEV-074-enforce-design-principles"]
---

# Intent: Route queries move into repositories

## Problem
`CLAUDE.md` says the api is layered (routes handle HTTP, services hold logic, repositories hold queries). Measured on
2026-11-30, 83 of 87 route files import the database and hold about 920 query calls; 9 repositories exist (686 lines). The
rule is a ceiling-held goal (ADR 0016): CI stops it getting worse, but nothing makes it better. Queries scattered through route
files are hard to test on their own, repeat the same tenant filter by hand (`eq(x.orgId, orgId)` in every query, where one miss
is a tenant data leak), and keep the largest route files over 1,900 lines.

## Proposed outcome
- No route file imports `drizzle-orm`, `db/*` or `database.js`; every query lives in a repository (or a service that
  calls repositories).
- The lint rule for routes is an error, not a warning, so the layering cannot slip back.
- Tenant scope is part of every repository function's signature, so a query that reads or writes tenant rows cannot be
  written without an `orgId`.
- No behavior change: no response shape, status code or query result changes.

## Affected users and systems
- Users: the owner and any contributor or AI agent writing api code. Operators and partners see no change.
- Systems: `api/src/routes/**` (83 files), `api/src/repositories/**`, `api/src/services/**`, `api/eslint.config.mjs` and
  the `--max-warnings` ceiling in `api/package.json`, `CLAUDE.md`, `REVIEW.md`, one new ADR. No tables, migrations, routes,
  env vars or web changes.
- Governing ADRs: 0016 (design principles enforced in CI; this unit carries out its layering goal), 0014 and 0015.

## Constraints
- No behavior change; existing tests pass unchanged. A route with no test gets one before its queries move.
- Tenant isolation must be unchanged: every moved query keeps its `orgId` condition.
- Many pull requests, each small enough to review: one batch of related routes at a time, each lowering the lint ceiling.
- The api tests need Postgres, so CI is the safety net (they cannot run on every contributor machine).
- The admin routes (`routes/admin.ts`) query across organisations on purpose; they must not be forced into the tenant-scoped shape.

## Open questions
- [ ] Where do cross-organisation (staff) queries live? Recommended default: `repositories/admin/`, named and imported only by admin routes. Owner: owner.
- [ ] Do queries with business logic around them move into services in the same pass? Recommended default: no. Move the queries as they are; extracting services is a later step. Owner: owner.
- [ ] How many pull requests, and in what order? Recommended default: about 19, smallest and best-tested routes first, the large files last each on its own. Owner: owner.
- [ ] What is the stopping rule? Recommended default: done when the route rule can be an error with zero warnings; services keep their direct database use for now. Owner: owner.

## Acceptance
- A pull request that adds a database import to a route fails CI (the rule is an error).
- Every route's queries are in repositories whose functions require the tenant scope, with the convention in one ADR.
- The api test suite passes unchanged after each pull request, and the ceiling falls with each one.
