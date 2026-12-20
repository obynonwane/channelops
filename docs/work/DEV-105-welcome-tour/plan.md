---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-105-welcome-tour
---

# Plan: A welcome tour that shows a new user around the app

First the small server part: a column that remembers who has seen the tour, and two routes to read and set it. Then the tour itself in the web app: the welcome window, the six highlighted steps, the Help button to replay, and phone and keyboard handling. Tests come before the code each time, and I check the look in a real browser against the local stack before opening the pull request. It ships as two pull requests (server, then web) so each can be reviewed on its own.

## Execution detail

### Files that change
- `api/migrations/0098_users_tour_seen_at.sql` (new): add the column and mark existing users as having seen the tour, with a DOWN.
- `api/src/db/schema.ts` (modified): `tourSeenAt` on users.
- `api/src/repositories/users.ts` (modified): read the flag with the role, `markTourSeen`.
- `api/src/routes/me.ts` (modified): `tourSeen` in `GET /api/me`, new `POST /api/me/tour`.
- `api/src/__tests__/me-tour.test.ts` (new): real-database tests.
- `web/src/lib/api.ts` (modified): `auth.me()` type, `auth.markTourSeen()`.
- `web/src/components/WelcomeTour.tsx`, `web/src/components/tour-steps.ts` (new): the welcome window, spotlight, card, step data.
- `web/src/components/AppShell.tsx`, `SidebarNav.tsx` (modified): render the tour, `data-tour` attributes, Help block.
- `web/src/__tests__/welcome-tour.test.tsx` (new): component tests.
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified): one paragraph in the first-time experience section, HTML regenerated.
- `docs/work/DEV-105-welcome-tour/*`, `docs/work/README.md`: the unit record.

### Order of work
PR 1 `feat/dev-105-tour-seen-api`
1. Failing tests: a new user is `tourSeen: false`; `POST /api/me/tour` makes it true and a second call changes nothing; another user in the same and another org is untouched. Verify: they fail on `main`.
2. Migration 0098, schema column, repository functions, route. Verify: tests pass; migration up, down, up on local Postgres; api typecheck, lint (ceiling 98 not raised), format, jscpd.
3. Full api suite, also with `TENANT_RLS=on`. Verify: green.

PR 2 `feat/dev-105-welcome-tour` (after PR 1 merges)
4. Failing component tests: welcome window shows only when not seen; "Skip for now" and finishing call the api and close; the browser mark is set when the call fails; steps whose target is missing are dropped; Next, Back, Esc and arrow keys; replay event reopens at step 1 without calling the api; no tour when `/api/me` fails; reduced motion removes transitions. Verify: fail on `main`.
5. `WelcomeTour`, step data, `data-tour` attributes, Help block, `AppShell` wiring, API client. Verify: tests pass; web typecheck, lint (ceiling 212 not raised), format.
6. Look and feel in a real browser against the local stack: new account sees the welcome window, the tour steps on desktop and a 360 px phone width, keyboard, reduced motion, replay. Verify: screenshots checked; fix spacing and wording.
7. PRD paragraph, regenerate HTML; unit record (review.md, verification.md, plan `done`). Verify: `python3 build_prd_html.py` clean; all CI checks green.

### Pull requests
- Unit PR (docs: intent, spec, plan, review log, notes), merged last, `Refs #393`.
- PR 1 `feat/dev-105-tour-seen-api`: steps 1 to 3.
- PR 2 `feat/dev-105-welcome-tour`: steps 4 to 7.
Each runs `/code-review high` (by branch name when the PRD HTML makes the diff too large), findings fixed or accepted with a reason and recorded, then I merge on green checks. Release: migration first, then api and web together; I do not tag or deploy.

### Risks and mitigations
- The spotlight points at the wrong place after a resize, scroll or a slow-loading sidebar. -> re-read the target rectangle on resize and scroll, wait for the target before showing a step, drop a step whose target never appears.
- The tour covers an important prompt or traps a keyboard user. -> always skippable, Esc, focus trap tested, not shown on the setup page.
- Existing users get the tour by surprise. -> the migration backfills them as seen.
- The sidebar is closed on a phone so targets have no size. -> open it for sidebar steps and close it after.
- Web lint and jscpd ceilings. -> small functions, shared step data, no copied code; never raise a ceiling.
- I can only see the page through the local stack. -> I check in a real browser with a throwaway account; the owner judges the look on the live app.

### Proof
- Tests: requirements 1 and 2 by `me-tour`; 3 to 8 and 11 by `welcome-tour`; 9 by the reduced-motion test; 10 by the browser check (screenshots).
- Manual (mine): sign up a throwaway account on the local stack, see the welcome window, take the tour at desktop and phone width, replay from Help. Manual (yours): the same on the live app after the release; recorded in `notes/`.

## Deviations log
- PR 2's branch is `feat/dev-105-tour-ui`: the name in the plan, `feat/dev-105-welcome-tour`, is this unit's own branch.
- The migration adds the column with `DEFAULT now()` and then drops the default, instead of an `UPDATE` after the `ALTER`, so existing users are marked as seen without rewriting the table (review of PR #394).
- `getUserTourSeen` is a separate lookup; `getUserOrgRole` is unchanged.
- Added after review of PR #395: an empty step list ends the tour; each step scrolls its target into view; Tab from outside the card returns focus to it and focus is restored on close; finishing a replay marks an unseen person as seen; overlay and shadow colours are CSS variables; the card height is measured.
- The 360 px phone layout was not checked in a browser (the window would not shrink): owner check.
