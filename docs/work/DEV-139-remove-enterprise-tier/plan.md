---
stage: plan
status: in-progress
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-22
branch: feat/dev-139-remove-enterprise-tier
---

# Plan: Remove the Enterprise tier, seats are the only plan

Two pull requests. The first changes behaviour: a custom domain works on the seat plan, staff can only choose trial or seat, billing and the billing page lose their Enterprise cases, and the Enterprise code is deleted. The second changes words: the customer pages, the menu, the PRD and `CLAUDE.md` stop naming tiers, and `/features/enterprise` goes. The owner reads the new page wording before the second one is merged. The one data step, moving any organisation off the removed plan, is written down for the owner to run and is never run by me.

## Execution detail

### Files that change
PR 1, behaviour:
- `api/src/types/index.ts`, `worker/src/types/index.ts` (modified): `OrgPlan` is `'trial' | 'seat'`.
- `api/src/routes/admin.ts` (modified): the plan choice accepts `trial` and `seat` only.
- `api/src/routes/branding.ts` (modified): no plan check for a custom domain.
- `api/src/services/plan-access.ts` (deleted): nothing else uses it.
- `api/src/repositories/billing-records.ts` (modified): `markOrgPaid` always sets `seat`.
- `web/src/app/(app)/settings/billing/page.tsx` (modified): no Enterprise cases.
- `admin/src/app/orgs/page.tsx`, `admin/src/app/page.tsx`, `admin/src/app/analytics/page.tsx` (modified): plan lists are `trial` and `seat`.
- Tests, existing, changed in their own commit: `billing-core.test.ts` (the "keeps an Enterprise organisation" case), `no-plan-limits.test.ts` (the "Enterprise features still need Enterprise" block), `subscription-routes.test.ts` (the Enterprise plan case), `tenant-db.test.ts` (a plan fixture), `org-from-email.test.ts` (the plan list), and `branding-access-rules.test.ts`, `branding-domains.test.ts`, `ssrf-guard.test.ts` (each mocks the deleted module).
- Tests, new: a seat-plan organisation sets a custom domain; the admin plan route rejects `enterprise`; `markOrgPaid` leaves `seat`.
- Lint ceilings in `api`, `web`, `admin`, `worker` `package.json`: lowered if the warning count falls, never raised.

PR 2, words:
- `web/src/app/features/enterprise/page.tsx` (deleted) and `web/next.config` or its redirect list (modified): `/features/enterprise` redirects to `/pricing`.
- `web/src/components/MegaNav.tsx` (modified): the Enterprise menu entries go.
- `web/src/app/solutions/fintech`, `solutions/open-source`, `features/segments`, `features/branded-reach`, `docs` pages (modified): tier words become "every feature is included, you pay per seat".
- `web/src/app/(app)/settings/branding/page.tsx`, `byok/page.tsx`, `archive/page.tsx` (modified): no tier labels.
- `admin/src/app/approval-queue/page.tsx` (modified): the "Enterprise feature override" label if nothing still sends it.
- `SAAS_PRD.md`, `SAAS_PRD.html`, `CLAUDE.md` (modified): one seat-based plan; the SLA dropped; the features the PRD lists but the code does not have are marked "not built", not "Enterprise".
- `docs/work/DEV-139-remove-enterprise-tier/notes/data-step.md` (new): the owner's data step.
- `docs/adr/README.md` (modified, at the approval commit): the ADR 0029 index line.

### Order of work
1. Approval commit: this plan `approved`, ADR 0029 `Accepted`, its index line added. Verify: `git diff` shows only those three.
2. New failing tests for the three behaviours above, own commit. Verify: they fail on the unchanged code (`cd api && npx vitest run <the new files>`).
3. Change the existing tests listed above, own commit, with the reason for each in the commit body. Verify: they still pass on the unchanged code where they do not depend on the removal.
4. Remove the Enterprise code in api, worker, admin and the billing page. Verify: `npm run typecheck` in api, web, worker and admin.
5. Run the api suite on the throwaway local Postgres, the web suite, and lint and format in each app; lower any `--max-warnings` that drops. Verify: all green, lint counts at or below today's (api 97, worker 61, web 211, admin 30).
6. Open PR 1, run `/code-review high`, record it, wait for the checks, merge. Verify: merged, issue #467 stays open.
7. After PR 1 merges, branch from the new `main` for PR 2. Change the web pages, menu and redirect; check each in a browser, light mode. Verify: `/features/enterprise` redirects; no tier word remains on the changed pages.
8. PRD and `CLAUDE.md` wording, `python3 build_prd_html.py`, and the data-step note. Verify: a search for "enterprise" and the old tier names across `SAAS_PRD.md`, `CLAUDE.md`, `web/src` and `admin/src` finds nothing that describes a tier or a feature that needs one.
9. Open PR 2; the owner reads the changed wording before I merge it. Verify: the owner says yes.
10. Plan status `done` in the final commit.

### Pull requests
- PR 1 (steps 1 to 6): behaviour and tests, branch `feat/dev-139-remove-enterprise-tier`. Gates: api, worker, web and admin typecheck, the api suite, lint ceilings.
- PR 2 (steps 7 to 10): customer-facing words and docs, a new branch from `main`. Gate: the owner reads the wording, because it is customer-facing.
- Release: the api, web and admin go out together in the next tag; the owner then runs the data step.

### Risks and mitigations
- An organisation still on `enterprise` after the release -> the api only ever compares a plan to `'trial'`, so it behaves as a seat organisation; the data step cleans the data.
- The admin app sends `enterprise` to an api that rejects it -> both change in PR 1 and release in one tag.
- A page claims something the product does not do -> the copy only says "every feature is included" for features that exist; per-customer bots, an own WhatsApp number, IP allowlisting and EU data residency are marked "not built" where they are mentioned.
- Deleting `plan-access.ts` breaks a test that mocks it -> those three tests change in step 3 and the typecheck would fail otherwise.
- A broken inbound link to `/features/enterprise` -> it redirects to `/pricing`.
- Lint ceilings -> run after the deletions; a fall lowers the ceiling in the same PR.

### Proof
- Tests: a seat-plan organisation sets a custom domain and a second organisation cannot claim the same domain (requirements 3); the admin route returns 400 for `enterprise` (2); `markOrgPaid` leaves `seat` (4); the api suite and the web suite stay green.
- Manual: billing page for a trial organisation and a seat organisation shows the right choices and no "managed by ChannelOps" card (5); the admin app's plan control offers two choices (2); `/features/enterprise` redirects and the menu has no Enterprise entry (6); the search in step 8 finds nothing (7).

## Deviations log
- 2026-12-22: after the code review, PR 1 also carries the `CLAUDE.md` pricing line (so `main` never contradicts the code), the branding page's "Enterprise" label, the leftover Enterprise colours, badge and label in the admin app (unknown plans now sort last), and the data-step note says to run the check before deploying.
- 2026-12-22: also deleted `api/src/repositories/plan-limits.ts` (its only function, `getOrgPlan`, was used only by the deleted `plan-access.ts`) and removed the mock of it from `sso-any-plan.test.ts`; dropped the "a refusal never says <old tier>" test in `no-plan-limits.test.ts`, which needed a refusal that no longer exists.
