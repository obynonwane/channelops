# 0024. Tenant isolation is enforced in the application, and database row-level security is not relied on

- Status: Accepted
- Date: 2026-12-18
- Issue: #157 (decided by the owner in chat on 2026-12-18)

## Context
Migration `0041_rls.sql` enables row-level security on the tenant tables. Its policies allow a row when `org_id = current_org_id() OR is_admin_bypass()`, and both functions read settings (`app.org_id`, `app.admin_bypass`) that the api set for the whole connection (the "session level") and reset after the request. Two things make that unreliable:
- The api talks to Postgres through a pooler, which can hand the same connection to the next request. A setting left on it (a request that fails before the reset, or the portal flaw in #157) carries one organisation's context, or the admin bypass, into another request.
- The policies are enabled but not forced (`FORCE ROW LEVEL SECURITY` was never run), so Postgres skips them for the table owner. The api connects with the database's main account through `DATABASE_URL`; that this account is exempt was not checked against the live database, because nothing in the code relies on it either way.

So the policies protect nothing today, and the code that feeds them could leak context if they ever did. What actually keeps organisations apart is ADR 0017: every query on a tenant table takes `orgId` and puts it in the condition.

## Decision
- Isolation between organisations is enforced by the application (ADR 0017). Row-level security is not a control we rely on, and no code may depend on it.
- No code in the api or the worker sets a database setting (`set_config`, or `SET app.…`). A need for one, for example real enforcement later, is a new decision. `api/src/__tests__/no-connection-wide-settings.test.ts` fails if one appears.
- The `orgContext` middleware, the public ack routes, the admin routes and the unsubscribe block no longer set `app.org_id` or `app.admin_bypass`; the `rls-bypass` repository is removed. The worker never set them, and it works in production, which is evidence (not proof) that the live database account is exempt from the policies.
- The existing policies stay as they are (migrations are not edited). If row-level security were ever enforced as things stand, every query would find no organisation and be refused: it fails closed, not open.
- Revisit, and build real enforcement (a request-scoped transaction that sets the organisation, a database role that is not the table owner, `FORCE ROW LEVEL SECURITY`, and an explicit way for the admin and token routes to cross organisations), only if one of these happens: a customer or an auditor requires it (for example SOC 2), a query that leaks across organisations reaches production, or the team grows past the point where review alone can keep `orgId` in every query.

## Alternatives considered
- **Finish row-level security now.** A real second layer, but it means every request runs in a transaction, a non-owner database role, and a rewrite of the admin and public-token paths. Weeks of work with a high risk of regressions, for a layer nobody has asked for yet.
- **Leave the session-level settings as they are.** Costs nothing, but keeps a false sense of protection and the chance of context leaking between requests.
- **Drop the policies in a migration.** Cleaner, but removes the starting point for the work above; the policies are harmless as they stand and fail closed.

## Consequences
The database is not a second lock. A missing `orgId` in a query is a leak, caught only by the compiler (a required argument), review and tests. A cheaper automatic check for a repository function on a tenant table with no `orgId` is not built here and is tracked as a follow-up. Nothing changes for users.
