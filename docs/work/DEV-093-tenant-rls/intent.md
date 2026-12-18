---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-18
branch: feat/dev-093-tenant-rls
adr: 0025
implements: []
external_refs: ["#329", "ADR 0024", "ADR 0025"]
---

# Intent: Database-enforced tenant isolation

## Problem
Isolation between customers rests on every query carrying an `orgId` condition. Tests and review guard that, but a query that forgets it would still leak one customer's data to another. The owner wants the database to refuse it too.

## Proposed outcome
Even a query with no organisation condition, in a customer request, only sees that customer's rows. Off until the owner switches it on.

## Affected users and systems
Every customer request in the api. Not the worker, admin routes, webhooks or public token routes. `api/migrations`, `api/src/lib`, `api/src/database.ts`, `api/src/middleware/org-context.ts`, `deploy/REFERENCE.md`, `SAAS_PRD.md`.

## Constraints
ADR 0017 stays. PgBouncer transaction pooling. Migrations replay on an empty database and have a DOWN. No downtime to switch on or off.

## Open questions
When to switch it on in production (owner decision after the live-database check).
