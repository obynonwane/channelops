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

+---+-----------------------------------------+------------------------------------------------------------------------+
| # | Finding                                 | Disposition                                                            |
+===+=========================================+========================================================================+
| 1 | A Telegram group added by chat id was   | **fix** (later reversed by PR #388 finding 1)                          |
|   | never marked shared                     |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 2 | The flag is never cleared when the      | **accept**: out of scope, #385                                         |
|   | other customer leaves                   |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 3 | The Telegram card on Integrations       | **fix**                                                                |
|   | showed no Shared tag                    |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 4 | Race between two customers linking at   | **accept as invalid**: each check runs after its own link is saved, so |
|   | once                                    | the later one marks both                                               |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 5 | A Slack Connect channel with a pending  | **fix**: pending counts as shared                                      |
|   | invite is not shared yet                |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 6 | The Slack flag is refreshed only on     | **accept**: in the spec; recomputing is #385                           |
|   | import                                  |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+

## PR #388: replies in a shared chat reach every organisation (2026-12-20)

`/code-review high 388`.

+---+--------------------------+---------------------------------------------------------------------------------------+
| # | Finding                  | Disposition                                                                           |
+===+==========================+=======================================================================================+
| 1 | Fan-out on a chat id     | **fix**: manual add refuses a chat another organisation uses; the invite code typed   |
|   | alone: a rival could add | in the group is the proof. Residual (claiming an unguessable id first) accepted       |
|   | another customer's chat  |                                                                                       |
|   | id by hand and read its  |                                                                                       |
|   | replies                  |                                                                                       |
+---+--------------------------+---------------------------------------------------------------------------------------+
| 2 | One organisation failing | **fix**: each organisation ingested independently, webhook still answers 200          |
|   | leaves others stored and |                                                                                       |
|   | a retry duplicates       |                                                                                       |
+---+--------------------------+---------------------------------------------------------------------------------------+
| 3 | Sequential loop slows    | **fix**: concurrent                                                                   |
|   | the Slack reply          |                                                                                       |
+---+--------------------------+---------------------------------------------------------------------------------------+
| 4 | Doc comments still said  | **fix**                                                                               |
|   | act only when one        |                                                                                       |
|   | organisation comes back  |                                                                                       |
+---+--------------------------+---------------------------------------------------------------------------------------+
| 5 | LINE and the custom bot  | **accept**: spec covers Telegram and Slack; others are #384; a custom bot has one     |
|   | still differ             | owner                                                                                 |
+---+--------------------------+---------------------------------------------------------------------------------------+
| 6 | `onePerOrg` relied on    | **fix**: plain loop; the revoked-connection scenario accepted as contrived            |
|   | `Set.add` truthiness     |                                                                                       |
+---+--------------------------+---------------------------------------------------------------------------------------+

## PR #389: this unit record (2026-12-20)

+---+----------------+-------------------------------------------------------------------------------------------------+
| # | Finding        | Disposition                                                                                     |
+===+================+=================================================================================================+
| 1 | Plan says      | **fix**: `Refs #383`                                                                            |
|   | `Closes #383`  |                                                                                                 |
|   | while the      |                                                                                                 |
|   | issue must     |                                                                                                 |
|   | stay open      |                                                                                                 |
+---+----------------+-------------------------------------------------------------------------------------------------+
| 2 | Fan-out by     | **accept**: no new ADR (ADR 0025 already allows chat-id lookups for inbound webhooks); recorded |
|   | chat id needs  | in the spec's As built; the hand-typed id residual is #390                                      |
|   | an ADR or a    |                                                                                                 |
|   | stated binding |                                                                                                 |
+---+----------------+-------------------------------------------------------------------------------------------------+
| 3 | Browser check  | **fix**: logged as an owner check                                                               |
|   | not run and    |                                                                                                 |
|   | not logged     |                                                                                                 |
+---+----------------+-------------------------------------------------------------------------------------------------+
| 4 | Spec and       | **fix**: spec As built, intent questions ticked                                                 |
|   | intent not     |                                                                                                 |
|   | updated for    |                                                                                                 |
|   | the deviations |                                                                                                 |
+---+----------------+-------------------------------------------------------------------------------------------------+
| 5 | Review marked  | **fix**: this section                                                                           |
|   | closed with no |                                                                                                 |
|   | entry for this |                                                                                                 |
|   | PR             |                                                                                                 |
+---+----------------+-------------------------------------------------------------------------------------------------+
| 6 | Migration 0096 | **fix**: named as DEV-096's                                                                     |
|   | unexplained    |                                                                                                 |
+---+----------------+-------------------------------------------------------------------------------------------------+

