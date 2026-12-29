---
stage: review
status: open
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-29
---

# Review: Protect email deliverability

One section per pull request, appended in order. Disposition: **fix**, **accept** (reason given), **later** (issue named).

## PR #770: the block list on the email path (2026-12-29)

`/code-review high 770`

| # | Where | Finding | Severity | Disposition |
|---|-------|---------|----------|-------------|
| 1 | `worker/src/processors/announcement.ts` | The main send (immediate and scheduled sends) never read the block list, so the common case still reached blocked addresses | Important | **fix**: the check sits in the per-channel loop for email and SMS; test through `processAnnouncement` |
| 2 | `worker/src/processors/channel-dispatch.ts` | A suppressed delivery returned without checking whether the announcement was finished, so it could stay `sending` | Important | **fix**: both suppression returns call `completeIfDone`; test |
| 3 | `worker/src/lib/suppression.ts` | `lower(identifier)` is not served by the unique index, so each lookup scans the organisation's block rows | Nit | **accept**: the scan is limited to one organisation's block list, which is small next to a send; a functional index can come with the limits work if measurements ask for it |
| 4 | `api/src/repositories/block-list.ts` | Lower-casing only when the platform is `email`; an entry with no platform and an `@` kept its case; `isEmailBlocked` ignored entries with no platform | Nit | **fix**: any identifier with `@` is lower-cased; `isEmailBlocked` also reads no-platform entries; test. Rows stored earlier with capitals still match, because both reads compare lower-case |
| 5 | `worker/src/processors/channel-dispatch.ts` | The check runs after link tracking is prepared | Nit | **accept**: no side effect before the check, the cost is negligible |
| 6 | `api/src/__tests__/block-list-case.test.ts` | The second test depended on rows from the first | Nit | **fix**: assertions look only at their own addresses |
| 7 | unit docs | Unit documents travel with the fix PR | Nit | **accept**: same as earlier units; the gates are recorded by commits on the branch |

### Process
- Four existing announcement tests got a `blockList` read in their fake database; no assertion changed. Own commit.
