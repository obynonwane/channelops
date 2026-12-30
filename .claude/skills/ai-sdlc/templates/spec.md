---
stage: spec
status: draft            # draft | accepted | superseded
intent: ./intent.md
author: <name>
created: YYYY-MM-DD
---

# Spec: <short title>

<Two to four plain sentences the owner can approve without reading further.>

## Requirements
1. <numbered, testable requirement>
2. ...

## Design
<Data flow, components touched, interfaces. Diagrams welcome.>

### Data
<Tables and columns (with the migration number), enums, roles, the `env` handling, UTC fields.>

### Interfaces
<Routes with their Zod schemas, UI pages and wording, environment variables, queue jobs, API contract changes.>

### Role and route matrix
<Only when the unit touches who may see or change something. One row for every route that creates, changes or deletes data: the role it needs, and what a caller with no membership gets (404 or 403). Mark each cell "refused" or "allowed" and prove both: a call below the needed role is refused, and a call at it gets past the check and succeeds. A route the test could not reach the success path of is "not proven", not "pass". It becomes a test that calls each route as each role, run before the first PR.>

+-------+-------+---------------+--------+---------+----------+-------------+-----------+
| Route | Needs | No membership | Viewer | Drafter | Operator | Space Admin | Org Admin |
+=======+=======+===============+========+=========+==========+=============+===========+
|       |       |               |        |         |          |             |           |
+-------+-------+---------------+--------+---------+----------+-------------+-----------+

## Policy check
+----------------------------------------------------------------------------------------+-------------------+------+
| Policy                                                                                 | Result            | Note |
+========================================================================================+===================+======+
| Consistent with SAAS_PRD.md (or the departure is stated)                               | pass / flag       |      |
+----------------------------------------------------------------------------------------+-------------------+------+
| Locked stack and accepted ADRs not contradicted, or a new ADR                          | pass / flag       |      |
+----------------------------------------------------------------------------------------+-------------------+------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per platform) | pass / flag       |      |
+----------------------------------------------------------------------------------------+-------------------+------+
| Layering: routes HTTP only, services logic, repositories queries                       | pass / flag       |      |
+----------------------------------------------------------------------------------------+-------------------+------+
| Migrations have a working DOWN and replay on an empty database                         | pass / n/a / flag |      |
+----------------------------------------------------------------------------------------+-------------------+------+
| Tenant isolation: no query can return another org's rows                               | pass / n/a / flag |      |
+----------------------------------------------------------------------------------------+-------------------+------+
| Access: a role-by-route table names the role every changing route needs                | pass / n/a / flag |      |
+----------------------------------------------------------------------------------------+-------------------+------+
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example        | pass / flag       |      |
+----------------------------------------------------------------------------------------+-------------------+------+
| API contract change: api and web released together                                     | pass / n/a / flag |      |
+----------------------------------------------------------------------------------------+-------------------+------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                                | pass / n/a / flag |      |
+----------------------------------------------------------------------------------------+-------------------+------+
| Decision made or changed (write the ADR now)                                           | yes / no          |      |
+----------------------------------------------------------------------------------------+-------------------+------+

## Flagged concerns
<Anything needing the owner's decision before build. "None" is acceptable.>

## Open questions resolved
- <question from intent> -> <answer>

## Out of scope
- <explicitly excluded>
