---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-21
branch: feat/dev-133-first-sign-in-space-choice
---

# Plan: Choose your Space on first sign-in

First the api: two small database changes (a marker on the person, and a table for join requests), the routes to ask, withdraw, decide and read the people in a Space, and the emails. Then the web: the full-screen "Choose your Space" page, the guard that sends first-time people there, the people panel, the request list and badge for admins, a tour step, and the documentation. Every step starts with a failing test. It ships as two pull requests: the api first, which changes nothing people can see, and the web second, which turns the page on. The page's design is checked in a browser on a computer and a phone, with screenshots, before the web pull request is merged.

## Execution detail

### Files that change
- `api/migrations/0102_users_space_chosen_at.sql`, `0103_space_join_requests.sql` (new), each with UP and DOWN; `api/src/db/schema.ts` (modified): the column and the table.
- `api/src/repositories/space-join-requests.ts` (new): queries, all taking `orgId`.
- `api/src/services/space-join-requests.ts` (new): the rules (once-a-day limit, who may decide, role on approval, who is told).
- `api/src/services/email-templates.ts` (modified): `joinRequestEmail`, `joinDecisionEmail`; `services/space-join-emails.ts` (new): builds and sends them through the existing mailer.
- `api/src/auth.ts` (modified): the default Space is created open to join; `api/src/routes/spaces.ts` (modified): join requests routes, `/:id/people`, directory fields (`admins`, `memberCount`, `myRequest`); `api/src/routes/me.ts` (modified): `spaceChosen` and `POST /space-choice`; `api/src/repositories/users.ts`, `repositories/spaces.ts` (modified).
- Tests: `api/src/__tests__/space-join-requests.test.ts`, `me-space-choice.test.ts`, `space-people.test.ts` (new); the migration round trip runs in CI.
- Web: `web/src/app/choose-space/page.tsx` and its parts (new); `web/src/components/SpacePeoplePanel.tsx` (new); `web/src/lib/api.ts` (modified); `web/src/components/AppShell.tsx` or the app layout (modified): the guard; `web/src/components/SidebarNav.tsx`, `SpaceSwitcher.tsx` (modified): badge, "New Space"; `web/src/app/(app)/spaces/page.tsx` and `spaces/[id]/settings/page.tsx` (modified): banner, request list, people link; `web/src/components/tour-steps.ts` (modified): one Spaces step.
- Web tests: `choose-space-page.test.tsx`, `space-people-panel.test.tsx`, `space-guard.test.tsx` (new).
- `SAAS_PRD.md` (§7.0.2 rewritten) and `SAAS_PRD.html`, `CLAUDE.md` (data model: `space_join_requests`), and in this folder `review.md`, `notes/verification.md`.

### Order of work
PR 1 `feat/dev-133-first-sign-in-space-choice` (api, and the unit record up to the plan)
1. Failing tests on a real database: a person asks to join a by-invitation Space (201); asking again within 24 hours is 429 and does not add a row or send another email; after 24 hours it re-notifies; an open Space answers 409; a member answers 409; withdraw marks it withdrawn and a new request is then allowed; only Space Admins of that Space and org owners and admins list and decide (a member of another Space gets 404); approve adds the person as viewer by default and can give another role; decline closes it; both email the person; a Space with no Space Admin notifies org owners and admins only; one person who is both Space Admin and org admin gets one email. Verify: they fail on `main`.
2. Failing tests for the rest: `/api/me` returns `spaceChosen` false for a new person, true when `space_chosen_at` is set, and false for someone in no active Space; `POST /api/me/space-choice` is 404 for a Space the person is not in and sets the marker otherwise; `/api/spaces/:id/people` returns names and roles with no email, for a member and for a non-member of the organisation's Space, and 404 for another organisation's Space; the directory carries `admins`, `memberCount` and `myRequest`. Verify: they fail on `main`.
2b. Failing test: signing up a new company creates a default Space with `open_to_join` true, and a company created before keeps its setting (a seeded Space with false stays false); a newcomer in that company can join the default Space and becomes a viewer. Verify: fails on `main`.
3. Write migrations 0102 and 0103 with UP and DOWN, schema, repository, service, emails, routes and `/api/me`. Verify: the new tests pass; migration up, down and up again on an empty local Postgres (never the hosted one); the full api suite, also with `TENANT_RLS=on` for the new table; typecheck, lint (ceiling 97 not raised), format, jscpd.
4. Open the pull request, run `/code-review high`, record it, merge when green. Verify: CI green; nothing in the web changes.

PR 2 `feat/dev-133-choose-space-page` (web, and the unit record)
5. Failing tests: the guard redirects to `/choose-space` when `spaceChosen` is false and does not when it is true; the page shows the invited Space first with "Invited by", offers Join for an open Space (with the viewer sentence) and Ask to join for a by-invitation one; shows "Request sent" with Withdraw and a greyed "Send again" inside 24 hours; shows Create only when `canCreateSpace`; has no skip link; Continue, Join and Create each call the choice route and go to the dashboard; the people panel lists names and role labels with no emails. Verify: they fail on `main`.
6. Build the page, panel, guard, request list on the Space settings page, sidebar badge and Spaces-page banner, the always-visible "New Space" in the switcher for people who can create, and the tour step; the tour waits for the choice. Verify: web tests; typecheck; lint (ceiling 211 not raised); format; jscpd.
7. Design check in the browser with the local stack: a new sign-up, an invited person, an admin deciding a request, on a computer and on a phone width, light mode, keyboard only, reduced motion; screenshots saved in `notes/` and shown to the owner. Verify: the owner accepts how it looks before merge.
8. Rewrite `SAAS_PRD.md` §7.0.2 and regenerate `SAAS_PRD.html`; add the table to `CLAUDE.md`; write `review.md` and `notes/verification.md`; set the plan `done`. Open the pull request, run `/code-review high`, record it, merge when green. Verify: all suites green; `python3 build_prd_html.py`; CI green.

### Pull requests
1. **api:** migrations 0102 and 0103, routes, service, repository, emails, tests. Safe to deploy alone: nothing in the web calls the new routes yet, and existing people are marked as chosen.
2. **web:** the page, guard, panel, admin request list, badge, banner, tour step, PRD and `CLAUDE.md`. Gated by the owner's look at the page in a browser.
One release tag after PR 2, and then the owner checks the running app. The tag is the owner's approval. DEV-129 resumes after the tag, and its plan's migration numbers move up by two (0104 to 0107) in its next pull request.

### Risks and mitigations
- Someone who is sent to the page cannot leave it (a bug traps them out of the app) -> the page always has a next step (Ask to join on every Space), the guard is tested both ways, and the guard is web-only so the api never blocks.
- Existing people are interrupted on deploy -> migration 0102 backfills the marker, and a test seeds an old user and checks `spaceChosen` is true.
- The first sign-in redirect loops (page sends to the dashboard, dashboard sends back) -> the choice route sets the marker before the redirect, and the guard test covers it.
- A new company's default Space is open, so its content is visible to every member -> the Space settings page says so, the owner can close it with one switch, and existing companies are not changed.
- Email floods admins -> one email per decision-maker, at most once a day per request; people who are both roles get one.
- An org admin or Space Admin sees a request for a Space they cannot decide -> every route re-checks the role, and a test covers a member of another Space.
- The page looks ordinary -> design brief in the spec is part of acceptance; the owner judges it before the web pull request is merged.

### Proof
- Requirements 1, 4, 5: `me-space-choice.test.ts` and `space-guard.test.tsx`.
- Requirements 6 to 9: `space-join-requests.test.ts`.
- Requirement 10 and the privacy rule: `space-people.test.ts`, `space-people-panel.test.tsx`.
- Requirements 2, 3, 11, 12, 13: `choose-space-page.test.tsx`, plus the browser check.
- Requirement 14: screenshots and the owner's judgement.
- Manual: sign up a new person, an invited person and an admin on the local stack; check each path, a request from ask to approval, withdraw, and the once-a-day limit.

## Deviations log
- `space-people-panel.test.tsx` was not written as a separate file: the panel is tested inside `choose-space-page.test.tsx` (names, roles, no emails). A `join-requests-list.test.tsx` was added for the admin list.
- Five existing test files got api-mock additions (own commit) because the sidebar and Spaces pages now ask for waiting requests.
- Only the first Space a person belongs to is a large card; the rest sit in the grid, so someone in many Spaces is not shown a wall of large cards.
