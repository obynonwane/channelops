---
stage: plan
status: proposed
spec: ./spec.md
intent: ./intent.md
author: Claude (for Obinna Johnson)
created: 2026-12-18
branch: feat/dev-093-tenant-rls
---

# Plan: Database-enforced tenant isolation

The database learns to refuse other customers' rows. First the database side: the role, the missing policies, and tests that prove it, all inert until used. Then the api side: customer requests run inside a transaction as that role, behind a switch that stays off until the owner turns it on.

## PR breakdown
1. Docs, ADR 0025, migration 0095, `tenant-rls.test.ts`. Verify: migration up, down, up; the new test.
2. Runtime: `tenant-db.ts`, `getDb()`, `orgContext`, guard test, `.env.example`, `deploy/REFERENCE.md`, PRD. Verify: full api suite with the switch off and on.

## Risks
A request holds a connection for its duration; a caught database error aborts the transaction; code that runs after the response. Each is covered by running the suite with the switch on.
