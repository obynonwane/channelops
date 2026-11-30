---
stage: review
status: open
plan: ./plan.md
author: Obinna Johnson
created: 2026-11-30
---

# Review: Mobile-responsive dashboard

One section per pull request, appended in order. Passes and severities come from `REVIEW.md` at the repo
root. Disposition: **fix** (addressed on this branch, name the commit), **accept** (kept as is, reason
given), **later** (tracked, name the issue that owns it).

## PR #118: Needs you on the phone dashboard (2026-11-29)

No `/code-review` was run on this pull request; the owner reviewed and merged it after the device-width check
(`notes/pr1-browser-check.md`). Recorded here so the gap is visible.

## PR #121: approve and send back on a phone (2026-11-30)

Range reviewed: `origin/main..feat/dev-073-approve-on-phone` (`/code-review medium`).

### Important

None.

### Nits

| # | Where | Finding | Disposition |
|---|-------|---------|-------------|
| 1 | `announcements/[id]/page.tsx` | The note stayed in the box after a successful send back. | **fix**: cleared after a successful call |
| 2 | `announcements/[id]/page.tsx` | The header "Send back" would post a note typed in the hidden phone panel after a resize. | **fix**: the handler takes the note as an argument; only the panel passes it |
| 3 | `announcements/[id]/page.tsx` | Hardcoded colours in the new panel (`#C84000`, `#B91C1C`, rgba). | **fix**: `var(--color-brand)` and `var(--color-error)`; the pale yellow panel background is kept, matching the existing banner |
| 4 | `announcements/[id]/page.tsx` | The approve and send back buttons exist twice, hidden by CSS per width. | **accept**: one handler set drives both; two blocks keep desktop markup untouched, which the spec requires |
| 5 | `announcements/page.tsx` | Delivery counts disappear from the list below 640px. | **fix**: a compact "N channels, M confirmed" line under the title on phones |
| 6 | `announcements/page.tsx` | `max-w` on a table cell may not truncate, so a long unbroken title could widen the table. | **accept**: the title text is inside a block with overflow hidden and truncated correctly in the 375px check; an unbroken URL-length token was not tried |

### Process

- One finding set came back with six nits; `REVIEW.md` caps a review at five, so the owner may want to treat the last as optional.
- The review run switched the working copy to another branch; noticed because the test count changed, switched back before editing.
- Plan step 9 (real-phone check) is still open.
