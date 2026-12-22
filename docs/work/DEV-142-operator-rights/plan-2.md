---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-22
branch: feat/dev-142-operator-rights
---

# Plan 2: Operators approve and run the Space, Admins keep settings and removal

This replaces the first plan (marked superseded). The api work already built stays for adding people, join requests, channel placement and the take-over check. We undo the part that let Operators change a Space's name, open switch and email sender, let Operators approve when no approvers are named, add the optional "Submit for approval" for Operators, and make the pages and the PRD say the same. Two pull requests: the api first (the open one, reworked), then the pages and PRD.

## Execution detail

### Files that change
- `api/src/routes/spaces.ts`, `api/src/middleware/space-access.ts` (modified): `PATCH /:id` and `/email-sender` go back to the manager guard; the approval switch stays manager-only; adding people and member candidates keep the runner guard.
- `api/src/lib/space-access.ts` (modified): `canApproveInSpace` default (no named approvers) uses `canOperateSpace`.
- `api/src/routes/announcements.ts`, the submit service (modified): `forApproval` for an Operator when approval is off.
- `api/src/__tests__/space-operator-rights.test.ts` (modified), `space-access-rules.test.ts` (existing tests changed only where the rule changed, in their own commit), new `operator-approval.test.ts`.
- `web/src/lib/space-permissions.ts`, the Space settings page, the Spaces page, the announcement send panel (modified): sections by role; Settings link for Space Admins and above only; second "Submit for approval" button for Operators.
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified): section 16.3.
- `docs/work/DEV-142-operator-rights/review.md` (new).

### Order of work
1. Update the route map (`notes/route-map.md`) to the new rule. Verify: every route has a requirement number.
2. Change `space-operator-rights.test.ts` to the new expectations (Operators refused on details, email sender, approval settings, roles, removal; allowed on adding people, join requests, channel placement) and write `operator-approval.test.ts` (approve by role, own-send refusal, submit by choice). Commit alone. Verify: they fail only on what changes.
3. Move `PATCH /:id` and `/email-sender` back to the manager guard; `canApproveInSpace` default; the `forApproval` submit path. Verify: the new tests pass.
4. Fix existing tests that pinned the old rule, in their own commit. Verify: `cd api && npm test` green (and `TENANT_RLS=on`).
5. api checks. Verify: typecheck, lint at or below 97, format, `npm run duplicates`.
6. PR 2: web helpers and pages; second submit button; Settings link for Space Admins and above. Verify: web tests green; open the pages as Operator and Admin on the local stack in light mode.
7. PRD 16.3 role definitions and matrix, plus "a Space is archived, never deleted"; regenerate HTML. Plan status `done` in the last commit. Verify: `python3 build_prd_html.py` exits 0.

### Pull requests
- PR 1 (steps 1 to 5): the api rule, the already-open draft PR, reworked. I merge it once the checks and review are green.
- PR 2 (steps 6 and 7): pages and PRD; you read the wording first, so I do not merge it.

### Risks and mitigations
- An Operator keeps a route they should not have -> the route map and one test per route and role.
- Approval weakened (an Operator approves an Operator) -> named approvers still win; stated in the spec; the self-approval rule stays tested.
- The optional submit path sends twice or skips approval -> a test per status from submit to sent.
- The first build's tests assumed the old rule -> changed in their own commit, never loosened silently.

### Proof
- Tests: requirements 1 to 4 and 6 by `space-operator-rights.test.ts` and `operator-approval.test.ts`; 5 by `space-access-rules.test.ts` (archive unchanged); 7 by the web tests and the browser check; 8 by `build_prd_html.py`; 9 by CI, lint and jscpd.
- Manual: as an Operator approve another person's announcement, submit one for approval with approval off, and try changing the Space name and a person's role (refused); as a Space Admin do all of it.

## Deviations log

- PR 1 (#478): Space Admins and above may approve their own announcement (review finding: a one-person team with approval on was stuck). Operators still may not. PRD 16.3 updated to say so; it departs from the PRD's earlier "even a Space Admin cannot approve their own" line.
- PR 2: the Spaces page still shows its link to the Space's settings page to Operators, because adding people and answering requests to join live there. The page shows name, description, open or closed and approval as read-only for them ("Only a Space Admin can change this.").
