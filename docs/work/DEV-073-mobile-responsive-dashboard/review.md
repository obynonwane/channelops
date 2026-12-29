---
stage: review
status: done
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

+---+-------------------------------+----------------+-----------------------------------------------------------------+
| # | Where                         | Finding        | Disposition                                                     |
+===+===============================+================+=================================================================+
| 1 | `announcements/[id]/page.tsx` | The note       | **fix**: cleared after a successful call                        |
|   |                               | stayed in the  |                                                                 |
|   |                               | box after a    |                                                                 |
|   |                               | successful     |                                                                 |
|   |                               | send back.     |                                                                 |
+---+-------------------------------+----------------+-----------------------------------------------------------------+
| 2 | `announcements/[id]/page.tsx` | The header     | **fix**: the handler takes the note as an argument; only the    |
|   |                               | "Send back"    | panel passes it                                                 |
|   |                               | would post a   |                                                                 |
|   |                               | note typed in  |                                                                 |
|   |                               | the hidden     |                                                                 |
|   |                               | phone panel    |                                                                 |
|   |                               | after a        |                                                                 |
|   |                               | resize.        |                                                                 |
+---+-------------------------------+----------------+-----------------------------------------------------------------+
| 3 | `announcements/[id]/page.tsx` | Hardcoded      | **fix**: `var(--color-brand)` and `var(--color-error)`; the     |
|   |                               | colours in the | pale yellow panel background is kept, matching the existing     |
|   |                               | new panel      | banner                                                          |
|   |                               | (`#C84000`,    |                                                                 |
|   |                               | `#B91C1C`,     |                                                                 |
|   |                               | rgba).         |                                                                 |
+---+-------------------------------+----------------+-----------------------------------------------------------------+
| 4 | `announcements/[id]/page.tsx` | The approve    | **accept**: one handler set drives both; two blocks keep        |
|   |                               | and send back  | desktop markup untouched, which the spec requires               |
|   |                               | buttons exist  |                                                                 |
|   |                               | twice, hidden  |                                                                 |
|   |                               | by CSS per     |                                                                 |
|   |                               | width.         |                                                                 |
+---+-------------------------------+----------------+-----------------------------------------------------------------+
| 5 | `announcements/page.tsx`      | Delivery       | **fix**: a compact "N channels, M confirmed" line under the     |
|   |                               | counts         | title on phones                                                 |
|   |                               | disappear from |                                                                 |
|   |                               | the list below |                                                                 |
|   |                               | 640px.         |                                                                 |
+---+-------------------------------+----------------+-----------------------------------------------------------------+
| 6 | `announcements/page.tsx`      | `max-w` on a   | **accept**: the title text is inside a block with overflow      |
|   |                               | table cell may | hidden and truncated correctly in the 375px check; an unbroken  |
|   |                               | not truncate,  | URL-length token was not tried                                  |
|   |                               | so a long      |                                                                 |
|   |                               | unbroken title |                                                                 |
|   |                               | could widen    |                                                                 |
|   |                               | the table.     |                                                                 |
+---+-------------------------------+----------------+-----------------------------------------------------------------+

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

+---+-------------------------------+-------------------------------------------+--------------------------------------+
| # | Where                         | Finding                                   | Disposition                          |
+===+===============================+===========================================+======================================+
| 1 | `conversations/[id]/page.tsx` | The "Press Enter to send" hint showed     | **fix**: the hint now shows only     |
|   |                               | from 768px, but Enter only sends with a   | when `(pointer: fine)` matches       |
|   |                               | mouse-like pointer, so on a tablet the    |                                      |
|   |                               | hint was wrong.                           |                                      |
+---+-------------------------------+-------------------------------------------+--------------------------------------+
| 2 | `conversations/[id]/page.tsx` | `(pointer: fine)` is the primary pointer  | **accept**: deliberate trade-off;    |
|   |                               | only, so a touch-primary device with a    | those users tap Send. The            |
|   |                               | hardware keyboard loses Enter to send.    | alternative (`any-pointer`) would    |
|   |                               |                                           | wrongly match on-screen keyboards    |
+---+-------------------------------+-------------------------------------------+--------------------------------------+
| 3 | `conversations/[id]/page.tsx` | The sticky reply box was not tried with a | **later**: owner's phone check (plan |
|   |                               | real on-screen keyboard; the shell is     | step 9); if it fails, switch the     |
|   |                               | 100vh, which iOS Safari does not shrink.  | shell to `dvh` in PR 4               |
+---+-------------------------------+-------------------------------------------+--------------------------------------+
| 4 | `notes/pr3-browser-check.md`  | Desktop and theme checks not recorded.    | **fix**: desktop rechecked at 1400px |
|   |                               |                                           | and recorded; these pages have no    |
|   |                               |                                           | dark theme                           |
+---+-------------------------------+-------------------------------------------+--------------------------------------+

### Process

- The review run did not switch branches this time.

## PR #123: reminder progress, phone settings menu and PRD update (2026-11-30)

Range reviewed: `origin/main..feat/dev-073-reminders-and-prd` (`/code-review medium`).

### Important

None.

### Nits

+---+---------------------------+-------------------------+------------------------------------------------------------+
| # | Where                     | Finding                 | Disposition                                                |
+===+===========================+=========================+============================================================+
| 1 | `SAAS_PRD.md`             | The roadmap box was     | **fix**: left unticked with "built, ticked after the       |
|   |                           | ticked while the        | real-phone check"; the HTML was regenerated                |
|   |                           | real-phone check is     |                                                            |
|   |                           | still open.             |                                                            |
+---+---------------------------+-------------------------+------------------------------------------------------------+
| 2 | `reminders/[id]/page.tsx` | The page was restyled   | **fix**: opened with a stubbed reminder at 375px and       |
|   |                           | without being opened in | 700px; recorded in `notes/pr4-sweep.md`                    |
|   |                           | a browser.              |                                                            |
+---+---------------------------+-------------------------+------------------------------------------------------------+
| 3 | `reminders/[id]/page.tsx` | The message colour      | **fix**: checked in the same run (readable on the card);   |
|   |                           | change also applies on  | the same colour was already used on the announcement page  |
|   |                           | desktop and was         |                                                            |
|   |                           | unchecked.              |                                                            |
+---+---------------------------+-------------------------+------------------------------------------------------------+
| 4 | `SettingsNav.tsx`         | The toggle had no       | **fix**: `aria-controls` added; the menu closes only when  |
|   |                           | `aria-controls`, and    | a link is clicked                                          |
|   |                           | the menu closed on any  |                                                            |
|   |                           | click inside it.        |                                                            |
+---+---------------------------+-------------------------+------------------------------------------------------------+
| 5 | `SettingsNav.tsx`         | A bare `startsWith`     | **fix**: matches the exact path or the path plus `/`       |
|   |                           | match could pick the    |                                                            |
|   |                           | wrong label for         |                                                            |
|   |                           | prefix-sharing hrefs.   |                                                            |
+---+---------------------------+-------------------------+------------------------------------------------------------+
| 6 | `docs/work/README.md`     | The README links        | **accept**: the DEV-074 folder is on `main` (merged in     |
|   |                           | DEV-074, which might    | #120)                                                      |
|   |                           | not be on `main`.       |                                                            |
+---+---------------------------+-------------------------+------------------------------------------------------------+

### Process

- The review run did not switch branches this time.
- Plan step 9 (real-phone check) is open; the plan stays `in-progress` until it is done.

