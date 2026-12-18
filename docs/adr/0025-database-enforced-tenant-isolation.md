# 0025. The database enforces tenant isolation for customer requests, behind a switch

- Status: Proposed
- Date: 2026-12-18
- Issue: #329 (direction given by the owner in chat on 2026-12-18)

## Context
ADR 0024 left isolation between organisations to the application and said real row-level security would be built if a customer or auditor asked, a leak reached production, or review stopped being enough. The owner asked for it now. Three tests already guard the application layer (`repository-org-scope`, `tenant-isolation`, `no-connection-wide-settings`), but a query that forgets its `orgId` is still a leak the database would allow.

What made 0041's version unreliable, and what this decision must avoid:
- Settings applied to a whole connection can outlive the request on a pooled connection (ADR 0024).
- The policies did not apply to the account the api connects with, because it owns the tables.
- Any session could set the bypass setting the policies honoured.

## Decision
- A customer request (the routes behind `orgContext`) runs in one transaction. Its first statements are `SET LOCAL ROLE channelops_app` and `select set_config('app.org_id', <org>, true)`. Both last only until that transaction ends, so a pooled connection is clean for the next request, and the transaction pooler can be used.
- `channelops_app` is a role that does not own the tables and cannot bypass row-level security. Policies of the form `org_id = current_org_id()` (a subquery for child tables) apply to it. Migration 0095 creates the role, grants it the tables except `admin_*`, covers the tables 0041 missed, and makes `is_admin_bypass()` return false so the setting is no longer a way in.
- Everything that legitimately crosses organisations keeps the owner connection, which the policies do not apply to: the worker, the admin app's routes, webhooks, the public token routes (ack, portal, unsubscribe), session lookup, and migrations. The api's `getDb()` returns the request's transaction only while it is open and falls back to the owner connection otherwise, so work left running after the response is not broken.
- Off by default. With `TENANT_RLS=on` the api uses the request transaction; without it nothing changes. The owner turns it on after the checks in `deploy/REFERENCE.md` (the connecting account is a member of `channelops_app`).
- `set_config` and `SET ROLE` appear only in `api/src/lib/tenant-db.ts`, and only transaction-local. The guard test from ADR 0024 allows that one file.
- The application-level checks stay. The database is the second lock, not a replacement for `orgId` in every query.

## Alternatives considered
- **A second connection string logging in as `channelops_app`.** Works, but needs a password, a second pool and a second set of secrets in every environment. `SET LOCAL ROLE` from the one connection gives the same enforcement.
- **A setting for each statement.** Safe with any pooler, but each query becomes its own transaction and needs a wrapper around every drizzle call.
- **`FORCE ROW LEVEL SECURITY` on the owner.** Would also bind the worker and the admin routes, which then need a bypass setting again, the thing removed here.
- **Session-mode pooling.** Ties the setting to the connection, which ADR 0024 found unreliable.

## Consequences
- A request holds one database connection for its whole duration. Streaming routes (presence) must not run inside it.
- One failed statement aborts the request's transaction in Postgres, so code that catches a database error and keeps writing in the same request would fail. The full api suite runs with the switch on to find these before release.
- Tables added later need a policy and the grants; a test fails if a table with an `org_id` column has no policy.
- Staff-only tables have no grant for `channelops_app`, so a customer request that touches one fails instead of reading it.
- Rolling back: unset `TENANT_RLS`. Migration 0095's DOWN removes the policies and the role.

## Later changes
- Supersedes the "no code sets a database setting" rule in ADR 0024 for `api/src/lib/tenant-db.ts` only. ADR 0024 stays Accepted for the rest.
