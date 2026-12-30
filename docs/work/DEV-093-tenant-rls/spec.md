---
stage: spec
status: proposed
author: Claude (for Obinna Johnson)
created: 2026-12-18
branch: feat/dev-093-tenant-rls
adr: 0025
---

# Spec: Database-enforced tenant isolation

## Requirements
1. Every table with an `org_id` column, except `admin_*`, has row-level security and an `org_id = current_org_id()` policy; a test fails otherwise.
2. A role `channelops_app` exists that does not own the tables and cannot bypass row-level security; it has no access to `admin_*` tables.
3. `is_admin_bypass()` always returns false.
4. With `TENANT_RLS=on`, a request behind `orgContext` runs in one transaction that sets the role and `app.org_id` locally; with it off, behaviour is unchanged.
5. `getDb()` returns the request's transaction only while it is open.
6. Streaming routes do not hold a request transaction.
7. `set_config` / `SET ROLE` appear only in `api/src/lib/tenant-db.ts`; a guard test enforces it.
8. The full api suite passes with the switch off and with it on.

## Policy table
+------------------------------------------------+-----------------------------------------------------------+
| Policy                                         | Result                                                    |
+================================================+===========================================================+
| Consistent with the PRD                        | Yes, section on tenant isolation updated in the same unit |
+------------------------------------------------+-----------------------------------------------------------+
| Locked stack and ADRs                          | New ADR 0025 for the one rule of ADR 0024 it changes      |
+------------------------------------------------+-----------------------------------------------------------+
| Tenant isolation                               | This unit                                                 |
+------------------------------------------------+-----------------------------------------------------------+
| Migration with DOWN, replays on empty database | Yes, 0095                                                 |
+------------------------------------------------+-----------------------------------------------------------+
| New env var documented                         | `TENANT_RLS` in `api/.env.example`                        |
+------------------------------------------------+-----------------------------------------------------------+
| Release rule                                   | api only; web unaffected                                  |
+------------------------------------------------+-----------------------------------------------------------+
