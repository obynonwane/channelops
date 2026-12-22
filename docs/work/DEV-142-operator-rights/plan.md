---
stage: plan
status: in-progress
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-22
branch: feat/dev-142-operator-rights
---

# Plan: Space Operators get Space Admin rights, except approving and removing people

We add one new permission rule, "may run this Space", true for Operators as well as Admins, and move the routes an Operator should reach onto it. The routes about people's roles, removing people, approval rules and approving stay admin-only. Then the Spaces and Space settings pages show an Operator what they may use, and the PRD says the same. It ships as two pull requests: the api rules first, then the pages and the PRD.

## Execution detail

### Files that change
- `api/src/lib/space-access.ts` (modified): `canRunSpace`.
- `api/src/middleware/space-access.ts` (modified): `requireSpaceRunner`; `requireSpaceUpdateAccess` uses it.
- `api/src/routes/spaces.ts` (modified): runner guard on details, email sender, members list, member add (role check); approval and role and removal routes keep the manager guard; `approvalMode` in `PATCH /:id` refused for a non-manager.
- `api/src/routes/channels.ts`, `connectors/telegram.ts`, `connectors/home-space.ts`, `space-join-requests.ts`, and the monitoring routes that use `canManageSpace` (modified): runner guard; join-request role check.
- `api/src/__tests__/space-operator-rights.test.ts` (new): every route, every role. Existing tests that pinned "Operator refused" change in their own commit.
- `web/src/lib/space-permissions.ts` (modified): `canRunSpace`.
- `web/src/app/(app)/spaces/page.tsx`, `web/src/app/(app)/spaces/[id]/settings/page.tsx` and its parts (modified): Settings link and sections by role; "Only a Space Admin can change this." line.
- `web/src/__tests__/space-operator-settings.test.tsx` (new).
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified): section 16.3.
- `docs/work/DEV-142-operator-rights/review.md` (new).

### Order of work
1. Read every `canManageSpace` and `requireSpaceManager` use and sort each into "runner" or "manager only" in `notes/route-map.md`. Verify: the file lists every use, and each has a spec requirement number.
2. Write `space-operator-rights.test.ts` for the target behaviour: Operator allowed on requirement 2 to 4 routes, refused on requirement 5 routes, Drafter, Viewer and other-Space member refused everywhere. Commit it alone. Verify: it fails only on the Operator-allowed cases.
3. Add `canRunSpace` and `requireSpaceRunner`; switch the routes; add the role checks for member add and join requests; refuse `approvalMode` in `PATCH /:id` for a non-manager. Verify: the new test file is green.
4. Fix existing tests that pinned the old rule, in their own commit with the reason. Verify: `cd api && npm test` all green (also with `TENANT_RLS=on`).
5. api checks. Verify: typecheck, lint at or below 97, format, `npm run duplicates`.
6. PR 2: `canRunSpace` on the web side; Settings link; section visibility on the settings page. Verify: `space-operator-settings.test.tsx` green, `cd web && npm test`.
7. Open the Spaces page and a Space's settings as an Operator and as an Admin on the local stack, light mode. Verify: expected controls per role.
8. PRD 16.3 role definitions and matrix; regenerate HTML. Plan status `in-progress`, then `done` in the last commit. Verify: `python3 build_prd_html.py` exits 0.

### Pull requests
- PR 1 (steps 1 to 5): the api rules and tests. Merged by me once the checks and review are green.
- PR 2 (steps 6 to 8): the pages, the PRD, plan done. The owner reads the wording and the PRD change before merge, so I will not merge it.

### Risks and mitigations
- A route still uses the manager guard by mistake, so an Operator is blocked from something allowed -> the route map and one test per route and role.
- A route moves to the runner guard that should stay admin-only (a hole) -> the test asserts the refusal for every requirement 5 route.
- `approvalMode` slips through the general update route -> an explicit test and refusal.
- Existing tests that encoded the old rule -> changed in their own commit with the reason, never loosened silently.

### Proof
- Tests: requirements 1 to 6 by `space-operator-rights.test.ts` (seven roles by each route); 7 by `space-operator-settings.test.tsx` and the browser check; 8 by `build_prd_html.py`; 9 and 10 by CI, lint and jscpd.
- Manual: as an Operator, change a Space's name and sender, add a Viewer, answer a join request, place a channel; then try to change a role, remove a person, turn approval on, grant Admin, approve a send: each refused with a plain message.

## Deviations log
- 2026-12-22: no `canRunSpace` function: `canOperateSpace` already means Space Admin, Operator and above, so the new guard `requireSpaceRunner` uses it, to avoid two names for one rule. Monitoring settings are not gated by Space role in the api today, so there is nothing to change there. The all-requests list and the sidebar count now include Spaces the person operates.
