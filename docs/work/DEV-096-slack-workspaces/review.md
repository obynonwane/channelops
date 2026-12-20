---
stage: review
status: closed
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-20
---

# Review: One Slack workspace, one connection, and only the channels you pick

One section per pull request. Dispositions: **fix**, **accept**, **later**.

## PR #379: a Slack workspace connects once and Choose channels picks what the bot joins (2026-12-20)

| # | Where | Finding | Disposition |
|---|-------|---------|-------------|
| 1 | `integrations/page.tsx` | Picker could crash or show another connection's channels when the list fails to load | **fix**: picker clears old state, checks the response |
| 2 | `routes/connectors/slack.ts` | `/sync` no longer imports or joins | **accept**: intended (spec 3) |
| 3 | `slack-connector.ts` | No uniqueness in the database; existing duplicates make reconnect pick an arbitrary row | **fix** (lookup takes the oldest); the unique index and merge are out of scope |
| 4 | `slack-connector.ts` | Meta merge keeps old keys | **accept**: keeping `homeSpaceId` is the point |
| 5 | `integrations/page.tsx` | "Already connected" notice also after a permissions upgrade; fewer channels preticked | **accept**: wording stays true; spec 5 |
| 6 | `routes/connectors/slack.ts` | Comment above the wrong function | **fix** |
| 7 | route tests | No tests for `added` and sync | **fix**: `slack-picker-routes.test.ts` |

## PR #380: Remove a Slack channel (2026-12-20)

| # | Where | Finding | Disposition |
|---|-------|---------|-------------|
| 1 | `worker/.../reminder.ts` | Reminders keep posting to a removed channel | **fix**: target opted out |
| 2 | `slack-channel-remove.ts` | Bot leaves a channel another organisation uses | **fix**: cross-organisation check |
| 3 | `slack-channel-remove.ts` | Non-Slack connection accepted; its token would go to Slack | **fix** |
| 4 | `channel-dispatch.ts` | Skipped delivery never completed the announcement | **fix** |
| 5 | `stats.ts`, snapshot, summaries | Removed channels still counted | **fix**; analytics and export keep them on purpose |
| 6 | `channels.ts` | Every connector's upsert revived a removed channel | **fix**: only the picker revives |
| 7 | `slack-channel-remove.ts` | Decrypt error returned 500 after removing | **fix** |
| 8 | `channels.ts` | Single-channel routes accepted a removed id | **fix**: `getChannel` hides them |

CI also caught two things the local run did not: the shared-bot check must use the owner connection (row-level security hides other organisations from a request), and it must ignore the channel being removed, which the owner connection still sees inside the request transaction. Both fixed and the api suite now passes with `TENANT_RLS=on`.

## PR #381: unit record (2026-12-20)

| # | Where | Finding | Disposition |
|---|-------|---------|-------------|
| 1 | `notes/verification.md` | PR closes #376 although the real-Slack checks were not run | **fix**: the PR says `Refs #376`; the issue stays open until the owner runs the checks |
| 2 | `intent.md` | "The bot leaves" cannot be guaranteed without new permissions | **fix**: recorded in the spec's As built section and the plan's Deviations log |
| 3 | `spec.md` | Accepted text differs from what shipped | **fix**: As built section |
| 4 | `spec.md` | Rollback order for migration 0096 | **fix**: stated in As built |
| 5 | `review.md` | No uniqueness in the database for one connection per workspace | **later**: #https://github.com/obynonwane/channelops/issues/382 |
| 6 | branch name | `feat/` prefix on a docs PR | **accept**: the unit branch is named `feat/dev-NNN-slug` by the ai-sdlc skill |
