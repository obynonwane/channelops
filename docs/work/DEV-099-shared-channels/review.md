---
stage: review
status: closed
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-20
---

# Review: Channels that more than one company shares

One section per pull request. Dispositions: **fix**, **accept**, **later**.

## PR #387: the shared flag, labels and sender name (2026-12-20)

`/code-review high feat/dev-099-shared-flag-and-labels` (by branch name: the regenerated `SAAS_PRD.html` makes the PR diff API return 503).

| # | Finding | Disposition |
|---|---|---|
| 1 | A Telegram group added by chat id was never marked shared | **fix** (later reversed by PR #388 finding 1) |
| 2 | The flag is never cleared when the other customer leaves | **accept**: out of scope, #385 |
| 3 | The Telegram card on Integrations showed no Shared tag | **fix** |
| 4 | Race between two customers linking at once | **accept as invalid**: each check runs after its own link is saved, so the later one marks both |
| 5 | A Slack Connect channel with a pending invite is not shared yet | **fix**: pending counts as shared |
| 6 | The Slack flag is refreshed only on import | **accept**: in the spec; recomputing is #385 |

## PR #388: replies in a shared chat reach every organisation (2026-12-20)

`/code-review high 388`.

| # | Finding | Disposition |
|---|---|---|
| 1 | Fan-out on a chat id alone: a rival could add another customer's chat id by hand and read its replies | **fix**: manual add refuses a chat another organisation uses; the invite code typed in the group is the proof. Residual (claiming an unguessable id first) accepted |
| 2 | One organisation failing leaves others stored and a retry duplicates | **fix**: each organisation ingested independently, webhook still answers 200 |
| 3 | Sequential loop slows the Slack reply | **fix**: concurrent |
| 4 | Doc comments still said act only when one organisation comes back | **fix** |
| 5 | LINE and the custom bot still differ | **accept**: spec covers Telegram and Slack; others are #384; a custom bot has one owner |
| 6 | `onePerOrg` relied on `Set.add` truthiness | **fix**: plain loop; the revoked-connection scenario accepted as contrived |

## PR #389: this unit record (2026-12-20)

| # | Finding | Disposition |
|---|---|---|
| 1 | Plan says `Closes #383` while the issue must stay open | **fix**: `Refs #383` |
| 2 | Fan-out by chat id needs an ADR or a stated binding | **accept**: no new ADR (ADR 0025 already allows chat-id lookups for inbound webhooks); recorded in the spec's As built; the hand-typed id residual is #390 |
| 3 | Browser check not run and not logged | **fix**: logged as an owner check |
| 4 | Spec and intent not updated for the deviations | **fix**: spec As built, intent questions ticked |
| 5 | Review marked closed with no entry for this PR | **fix**: this section |
| 6 | Migration 0096 unexplained | **fix**: named as DEV-096's |

