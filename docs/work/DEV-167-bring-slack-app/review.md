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

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | Unused `SlackSetupCheck` import on the integrations page | important | fix: import removed |
| 2 | The new `POST /apps/:id/interactions` route had no route-level test | important | fix: three cases added to `slack-own-app-routes.test.ts` (empty 200, missing headers give 403, unknown app 404) |
| 3 | Warning box used hardcoded `rgba` colours | nit | fix: `--color-warning-light` and `--color-warning` |
| 4 | `SlackSetupCheck` asks the setup route on every picker open, which answers 404 for a shared app | nit | accept: the error is swallowed, nothing is shown, and it is one cheap read. Passing a flag through the picker would add a prop to every caller for no visible gain |
| 5 | "Set up in Slack" only for apps that are not installed, so a revoked app cannot get its steps back | nit | fix: offered for every own Slack app |
| 6 | If the keys saved but reading the steps failed, Save and continue saved the keys again | nit | fix: the saved id is kept and only the read is retried; test added in `bring-slack-app-flow.test.tsx` |
| 7 | `grantedScopes` was cast to `string[]` without checking | nit | fix: filtered with a `typeof` check |
| 8 | The accepted spec still described "Invite the app first" and a three-field setup answer | nit | fix: an Amendments section in `spec.md` says the plan's Deviations log supersedes it |
