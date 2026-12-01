# 0017. Repositories own the queries, and tenant scope is a required argument

- Status: Accepted
- Date: 2026-11-30
- Issue: #131

## Context
ADR 0016 made the api layering (routes, services, repositories) a goal held by a ceiling. Moving about 920 query calls out of
83 route files needs a shared shape, or each batch will invent its own. The biggest risk in the move is tenant isolation: today
each route repeats `eq(table.orgId, orgId)` by hand, and one missed condition leaks another organisation's rows. The admin
routes query across organisations on purpose and must not be forced into the tenant shape.

## Decision
- **Where:** one repository file per aggregate in `api/src/repositories/<noun>.ts`. Functions take `db: Db` first. A route may call `getDb()` and pass the handle down; it does not import `drizzle-orm` or the tables and helpers in `db/*`.
- **Tenant scope:** any function that reads or writes rows of a tenant-owned table takes `orgId` as a required argument and puts
  it in the condition. A repository function never accepts "no org" for such a table.
- **Content:** only queries. No Hono, no request or response types, no business rules and no calling other repositories to
  orchestrate; that is a service. Input validation (Zod) stays in the route.
- **Filters:** a list endpoint passes a typed filter object to the repository; the repository builds the conditions.
- **Transactions:** a function that needs more than one statement atomically does its own `db.transaction`, so the route never
  holds one.
- **Public lookups:** a public endpoint with no organisation context (a short link, an unsubscribe) takes its own validated key
  instead of `orgId` and says so in a doc comment on the function.
- **Inbound webhooks:** a webhook that carries no organisation must look across organisations to find its connection; that
  function is named `...AcrossOrgs` and documented as such.
- **Staff queries:** queries that deliberately span organisations live in `api/src/repositories/admin/`, are imported only by the
  admin routes, and are named for what they do across tenants.
- **Enforcement:** the lint rule bans `drizzle-orm` and `db/*` imports in routes (`database.js`, which only hands out the handle, is
  allowed). It moves from a warning to an error when the last route is migrated; until then each pull request lowers the
  `--max-warnings` ceiling.

## Consequences
A tenant filter cannot be forgotten without the compiler or the reviewer seeing a function with no `orgId`. Queries are testable
without HTTP and reusable between routes and the worker's needs. Cost: about 19 pull requests of mostly mechanical moves, more
files, and a second place (admin repositories) to keep in mind. Services keep their direct database use for now.

## Alternatives considered
- Query helpers inside each route file: smaller diff, but the layering rule stays unmet.
- A generic `scoped(db, orgId)` wrapper that adds the org condition automatically: stronger, but hides the query shape and
  does not fit joins and the admin cases; revisit once the move is finished.
- Move queries and extract services together: a bigger, riskier change per file; separated here so each step is mechanical.
