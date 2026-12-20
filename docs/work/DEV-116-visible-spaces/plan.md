---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-21
branch: feat/dev-116-visible-spaces
---

# Plan: Spaces are always visible

Two pull requests. The first changes two server rules: anyone who can send may create a Space, and nobody can leave their only Space. The second makes Spaces visible: a switcher that is always in the sidebar, a scrollable strip with a "Create a Space" card first on the Dashboard and the Spaces page, and "Sending in" and "Channels in" lines. It also replaces the old rule that hid Spaces, in the product document and in `CLAUDE.md`. Nothing is tagged until both are merged and the owner approves a release.

## Execution detail

### Files that change
- `api/src/routes/spaces.ts` (modified): create allowed for senders; leave refuses the last Space
- `api/src/services/spaces.ts` (new or modified): the leave rule; `api/src/repositories/spaces.ts`: count a person's active Spaces
- `api/src/__tests__/spaces-create-and-leave.test.ts` (new): the two rules, through the real routes
- `web/src/components/SpaceTile.tsx`, `SpaceSwitcher.tsx`, `SpaceStrip.tsx` (new)
- `web/src/components/SidebarNav.tsx` (modified): uses `SpaceSwitcher`; "Spaces" item always shown
- `web/src/app/(app)/spaces/page.tsx` (modified): strip on top, list of Spaces below, `?new=1` opens the form
- `web/src/app/(app)/dashboard/page.tsx` (modified): strip at the top
- `web/src/app/(app)/announcements/new/page.tsx`, `channels/page.tsx` (modified): the context line
- `web/src/app/globals.css` (modified): tile colour variables
- `web/src/__tests__/space-strip.test.tsx`, `space-switcher.test.tsx` (new); `sidebar-first-time.test.tsx` (modified, own commit)
- `SAAS_PRD.md` 7.0.2, 7.0.3, 16.2 and `SAAS_PRD.html`; `CLAUDE.md` rule; `docs/work/DEV-116-visible-spaces/{review,notes/verification}.md`

### Order of work
PR 1, `feat/dev-116-spaces-rules` (api):
1. Failing tests first, own commit: operator creates a Space and becomes its admin; drafter and viewer get 403; owner and admin still can; leaving the only Space is 409 with the sentence; leaving one of two works. Verify: the new file fails on main.
2. Implement in service and repository, route stays HTTP only. Verify: the new tests pass; full api suite, also `TENANT_RLS=on`; typecheck; lint at 98; jscpd.
3. Existing tests that assume admin-only create or free leave: edit in their own commit with the reason. Verify: whole suite green.

PR 2, `feat/dev-116-visible-spaces-ui` (web, docs):
4. Failing component tests first, own commit: switcher shows the name with one Space and lists Spaces; strip starts with "Create a Space" only for those allowed, highlights the active card, scrolls; context lines render. Verify: they fail on main.
5. `SpaceTile` with colour variables; `SpaceSwitcher`; `SpaceStrip`. Verify: component tests pass.
6. Wire into sidebar, Dashboard, Spaces page, compose and Channels. Edit `sidebar-first-time.test.tsx` in its own commit (it asserts the old hiding). Verify: web suite, typecheck, lint at 212, format.
7. Browser check on a local stack: new account sees its Space name, creates a second Space from the strip, switches, joins, tries to leave the last one and sees the sentence; light mode; a narrow window for the strip. Verify: recorded in `notes/verification.md`.
8. Unit record: PRD sections and `SAAS_PRD.html`, `CLAUDE.md` rule, review.md, plan `done`. Verify: `python3 build_prd_html.py` leaves the HTML unchanged after one regenerate; CI `prd-html` green.

### Pull requests
- PR 1: steps 1 to 3, api only, safe on its own (web still hides Spaces until PR 2).
- PR 2: steps 4 to 8, web and docs. Release tag only after both merge and the owner approves.

### Risks and mitigations
- Docker Desktop on this machine stopped, so local api tests are down -> restart it before PR 1; otherwise CI is the only run of the api tests and I say so in the PR.
- A drafter who cannot create sees a "Create a Space" card that fails -> the card shows only to those allowed (spec 6).
- The strip adds vertical space on the Dashboard -> compact height (about 72 px).
- Lint ceilings (api 98, web 212) -> new components stay under the complexity limits; extract helpers.

### Proof
- Tests: requirements 4 and 5 by the api test file; 1, 2, 6, 6a, 7, 8 by the component tests; 3 by the unchanged `spaces-count` test.
- Manual: the browser check in step 7.

## Deviations log
- 2026-12-21: the new component tests were written before the components; `space-create-entry.test.tsx` was added after the wiring, then its bug test first. The review added tests first for its fixes.
- 2026-12-21: PR 2 uses this branch (`feat/dev-116-visible-spaces`), which already carries the intent, spec and plan, instead of a new `feat/dev-116-visible-spaces-ui`. PR 1 branches from main.
