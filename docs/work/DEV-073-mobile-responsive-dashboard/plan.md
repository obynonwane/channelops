---
stage: plan
status: in-progress
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-11-29
branch: feat/dev-073-mobile-responsive-dashboard
---

# Plan: Mobile-responsive dashboard

Four pull requests, each usable on its own. First, the dashboard gets a "Needs you" list of pending approvals and open
partner questions, with the logic tested. Second, approving and rejecting works comfortably on a phone. Third, replying to a
partner question does. Fourth, the confirmation progress view and the remaining pages are checked, and the PRD is updated.
Desktop layouts are checked after every PR so nothing there regresses. This includes the two spec corrections recorded in
`spec.md`: no preview accordion, and progress covers the reminder page and delivery rows.

## Execution detail

### Files that change
- `web/src/lib/needs-you.ts` (new): pure function that picks and orders the "needs you" items from announcements and conversations.
- `web/src/__tests__/needs-you.test.ts` (new): unit tests for it, including the empty case and the Starter case (no approvals).
- `web/src/components/NeedsYou.tsx` (new): the phone list, with Preview, Approve, Reject and Reply actions.
- `web/src/app/(app)/dashboard/page.tsx` (modified): render the list first below 768px; move layout inline styles to responsive classes.
- `web/src/app/(app)/announcements/[id]/page.tsx` (modified): approval banner above the fold, stacked buttons, reject note, stacked delivery rows.
- `web/src/app/(app)/announcements/page.tsx` (modified): list rows readable at 375px.
- `web/src/app/(app)/conversations/page.tsx` and `conversations/[id]/page.tsx` (modified): full-width reply, partner message above it, Send reachable with the keyboard open.
- `web/src/app/(app)/reminders/[id]/page.tsx` (modified): progress tiles stack.
- `web/src/components/AppShell.tsx` (modified only if the check finds a fault): off-canvas sidebar already exists.
- `SAAS_PRD.md` and `SAAS_PRD.html` (modified): tick the Phase 2 box, note push, PWA and biometrics as deferred; regenerate the HTML.
- `docs/work/DEV-073-mobile-responsive-dashboard/notes/` (new files): browser check output and screenshots per PR.

### Order of work
1. PR 1. Write `needs-you.ts` and its tests first. Verify: `cd web && npm test` shows the new tests passing and, with the function body broken, failing.
2. PR 1. Build `NeedsYou.tsx` and wire it into the dashboard below 768px. Verify: `cd web && npm run typecheck`; open the dashboard at 375px and 390px in device mode, light and dark; at 1280px it matches the screenshot taken before the change.
3. PR 1. Convert the dashboard's remaining fixed grids (`repeat(2, 1fr)`, `repeat(3, 1fr)`) so there is no sideways scroll at 375px. Verify: no horizontal scroll at 375px and 390px.
4. PR 2. Rework the approval banner and buttons on the announcement detail page. Verify: pending announcement at 375px, Approve and Reject each one tap; reject with and without a note; desktop width unchanged.
5. PR 2. Stack the delivery rows and fix the announcement list at 375px. Verify: no sideways scroll; `npm run typecheck`.
6. PR 3. Conversations list and detail: stack, full-width reply, partner message above. Verify: send a reply at 375px with the keyboard open (device mode); `npm run typecheck`.
7. PR 4. Reminder progress tiles stack; sweep the degraded pages (channels setup, Auto-pilot, Developer API, API health) at 375px for crashes and overflow. Verify: each opens, shows its primary action, no overflow; findings go into `notes/`.
8. PR 4. Update the PRD and regenerate the HTML. Verify: `python3 build_prd_html.py` leaves no diff; the `prd-html` CI job passes.
9. After PR 4. The owner checks approve, view progress and reply once on a real phone. Verify: the owner confirms on the issue.

### Pull requests
- **PR 1** (steps 1 to 3): "Needs you" on the phone dashboard. Gate: `ci` green, owner reviews screenshots at both widths.
- **PR 2** (steps 4 and 5): approve and reject on a phone. Gate: `ci` green, `/code-review` applying `REVIEW.md`.
- **PR 3** (step 6): reply on a phone. Same gates.
- **PR 4** (steps 7 and 8): progress view, degraded-page sweep, PRD update. Same gates; the plan status goes to `done` in its last commit.
Each PR merges before the next branch starts from `main`; they do not stack. Review findings go in `review.md`, one section per PR.

### Risks and mitigations
- Desktop regression while moving inline styles to classes -> change one section at a time; compare screenshots at 1280px before and after each PR.
- The announcement list endpoint may be too heavy to filter client-side -> measure on PR 1; if needed add a `status` filter to the list route as a small api change and release api and web together (spec says so).
- No real phone in the loop until the end -> device-mode checks per PR, a real-phone check after PR 4.
- Hardcoded colours already in these pages (for example the green on the approve button) are not light-mode safe -> use the existing CSS variables for anything touched; do not restyle untouched code.

### Proof
- Tests: `needs-you.test.ts` proves requirements 2 and 3 (selection, order, empty, Starter). Requirements 1, 4, 6, 7, 8, 9, 10 and 11 are proved by the browser checks saved in `notes/`.
- Manual: at 375px and 390px, in both modes, approve a pending announcement, reject one with a note, view a reminder's progress, and reply to a partner question; at 1280px the same pages look unchanged.

## Deviations log
- 2026-11-30: PR 1 was opened from the unit branch (it carried the intent, spec and plan commits), not from `main`; PRs 2 to 4 branched from `main` after the previous merge.
- 2026-11-30: "Light and dark" checks became light only: the signed-in pages have no dark theme, so there is nothing to compare.
- 2026-11-30: Added in PR 3, not in the plan: Enter sends only with a precise pointer, so touch keyboards get a new line.
- 2026-11-30: Added in PR 4, not in the plan: the settings menu collapses below 768px. The sweep (step 7) showed every settings page squeezed into a sliver beside the 200px menu, so the primary action was unusable; fixing it was the point of the sweep.
- 2026-11-30: Browser checks used iframes at 375px and 390px with patched data, because Chrome cannot narrow a window below about 750px and a real pending approval needs a connected channel and the Pro plan.
