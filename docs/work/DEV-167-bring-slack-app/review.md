---
stage: review
status: done
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-26
---

# Review: Bring a Slack app you already use into ChannelOps

One section per pull request, appended in order. Disposition: **fix** (addressed on this branch), **accept**
(kept as is, reason given), **later** (tracked by an issue).

## PR #716: move a Slack app and its channels (2026-12-26)

Range reviewed: `origin/main..feat/dev-167-bring-slack-app` (`/code-review high`).

+---+-------------------------------+-----------+----------------------------------------------------------------------+
| # | Finding                       | Severity  | Disposition                                                          |
+===+===============================+===========+======================================================================+
| 1 | Unused `SlackSetupCheck`      | important | fix: import removed                                                  |
|   | import on the integrations    |           |                                                                      |
|   | page                          |           |                                                                      |
+---+-------------------------------+-----------+----------------------------------------------------------------------+
| 2 | The new                       | important | fix: three cases added to `slack-own-app-routes.test.ts` (empty 200, |
|   | `POST /apps/:id/interactions` |           | missing headers give 403, unknown app 404)                           |
|   | route had no route-level test |           |                                                                      |
+---+-------------------------------+-----------+----------------------------------------------------------------------+
| 3 | Warning box used hardcoded    | nit       | fix: `--color-warning-light` and `--color-warning`                   |
|   | `rgba` colours                |           |                                                                      |
+---+-------------------------------+-----------+----------------------------------------------------------------------+
| 4 | `SlackSetupCheck` asks the    | nit       | accept: the error is swallowed, nothing is shown, and it is one      |
|   | setup route on every picker   |           | cheap read. Passing a flag through the picker would add a prop to    |
|   | open, which answers 404 for a |           | every caller for no visible gain                                     |
|   | shared app                    |           |                                                                      |
+---+-------------------------------+-----------+----------------------------------------------------------------------+
| 5 | "Set up in Slack" only for    | nit       | fix: offered for every own Slack app                                 |
|   | apps that are not installed,  |           |                                                                      |
|   | so a revoked app cannot get   |           |                                                                      |
|   | its steps back                |           |                                                                      |
+---+-------------------------------+-----------+----------------------------------------------------------------------+
| 6 | If the keys saved but reading | nit       | fix: the saved id is kept and only the read is retried; test added   |
|   | the steps failed, Save and    |           | in `bring-slack-app-flow.test.tsx`                                   |
|   | continue saved the keys again |           |                                                                      |
+---+-------------------------------+-----------+----------------------------------------------------------------------+
| 7 | `grantedScopes` was cast to   | nit       | fix: filtered with a `typeof` check                                  |
|   | `string[]` without checking   |           |                                                                      |
+---+-------------------------------+-----------+----------------------------------------------------------------------+
| 8 | The accepted spec still       | nit       | fix: an Amendments section in `spec.md` says the plan's Deviations   |
|   | described "Invite the app     |           | log supersedes it                                                    |
|   | first" and a three-field      |           |                                                                      |
|   | setup answer                  |           |                                                                      |
+---+-------------------------------+-----------+----------------------------------------------------------------------+
