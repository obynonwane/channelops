---
stage: review
status: closed
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-20
---

# Review: A welcome tour that shows a new user around the app

One section per pull request. Dispositions: **fix**, **accept**, **later**.

## PR #394: remember who has seen the welcome tour (2026-12-20)

`/code-review high 394`.

| # | Finding | Disposition |
|---|---|---|
| 1 | The backfill `UPDATE` rewrites every `users` row under a lock | **fix**: `ADD COLUMN ... DEFAULT now()` then drop the default |
| 2 | Staff impersonation can mark a customer's tour as seen | **accept**: an impersonation session is a real session; rare, and Help replays it |
| 3 | The backfill marks pending invitees | **accept as invalid**: a `users` row is created when an invite is accepted |
| 4 | `getUserOrgRole` widened | **fix**: separate `getUserTourSeen` |
| 5 | The second test depends on the first | **fix** |

## PR #395: a welcome window and a guided tour (2026-12-20)

`/code-review high feat/dev-105-tour-ui` (by branch name: the regenerated `SAAS_PRD.html` makes the PR diff API return 503).

| # | Finding | Disposition |
|---|---|---|
| 1 | An empty step list never ends the tour | **fix** |
| 2 | The highlighted item can be scrolled out of view | **fix**: scroll into view |
| 3 | A click on the dim area ends the tour and marks it seen | **accept**: spec requirement 5 |
| 4 | The browser fallback mark is per browser | **accept**: only if the account call fails |
| 5 | Hardcoded colours against the CSS-variable rule | **fix** |
| 6 | Focus is not fully trapped or restored | **fix** |
| 7 | Finishing a replay leaves an unseen person unseen | **fix** |
| 8 | The card height is assumed | **fix**: measured |

## PR #396: this unit record (2026-12-20)

| # | Finding | Disposition |
|---|---|---|
| 1 | Spec requirement 6 contradicts the replay change | **fix**: spec As built |
| 2 | Spec shows the old migration SQL | **fix**: spec As built |
| 3 | Spec names `getUserOrgRole` | **fix**: spec As built |
| 4 | Plan `done` and review `closed` while owner checks are open | **accept**: the owner checks are listed in `notes/verification.md` and #393 stays open, as in DEV-096 and DEV-099 |
| 5 | No review recorded for this PR | **fix**: this section |
| 6 | Impersonation limit not recorded | **fix**: spec Known limits |
| 7 | Intent questions unticked | **fix** |

