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
- PR 121 was merged before the commit that fixed these nits was pushed, so the fixes did not ship with it; they were carried into PR 122 (cherry-picked) and are dated 2026-11-30 in that PR.
- Plan step 9 (real-phone check) is still open.

## PR #122: reply to a partner on a phone (2026-11-30)

Range reviewed: `origin/main..feat/dev-073-reply-on-phone` (`/code-review medium`).

### Important

None.

### Nits

| # | Where | Finding | Disposition |
|---|-------|---------|-------------|
| 1 | `conversations/[id]/page.tsx` | The "Press Enter to send" hint showed from 768px, but Enter only sends with a mouse-like pointer, so on a tablet the hint was wrong. | **fix**: the hint now shows only when `(pointer: fine)` matches |
| 2 | `conversations/[id]/page.tsx` | `(pointer: fine)` is the primary pointer only, so a touch-primary device with a hardware keyboard loses Enter to send. | **accept**: deliberate trade-off; those users tap Send. The alternative (`any-pointer`) would wrongly match on-screen keyboards |
| 3 | `conversations/[id]/page.tsx` | The sticky reply box was not tried with a real on-screen keyboard; the shell is 100vh, which iOS Safari does not shrink. | **later**: owner's phone check (plan step 9); if it fails, switch the shell to `dvh` in PR 4 |
| 4 | `notes/pr3-browser-check.md` | Desktop and theme checks not recorded. | **fix**: desktop rechecked at 1400px and recorded; these pages have no dark theme |

### Process

- The review run did not switch branches this time.

