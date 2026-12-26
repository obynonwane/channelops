---
stage: review
status: done
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-26
---

# Review: Bring a Telegram bot you already use into ChannelOps

One section per pull request, appended in order. Disposition: **fix** (addressed on this branch), **accept**
(kept as is, reason given), **later** (tracked by an issue).

## PR #713: move a Telegram bot and its channels (2026-12-26)

Range reviewed: `origin/main..feat/dev-166-bring-telegram-bot` (`/code-review high`).

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | The bot's webhook moved before the Space and audience were checked | important | fix: `bringBot` resolves them once before connecting and answers "Nothing was changed" |
| 2 | A stale lookup could fill the Name with another chat's title | important | fix: `useChatName` ignores answers for a chat ID no longer in the box |
| 3 | A chat with no title got the chat ID as its name | important | fix: the name stays empty and the person types it; the row shows the ID |
| 4 | `connectCustomBot` throwing gave a 500 | nit | fix: plain "We could not reach Telegram. Nothing was changed." (502) |
| 5 | Switching bot kept a name filled for the previous bot | nit | fix: `changeBot` clears a filled name and asks again |
| 6 | Name optional in `/commit` | nit | fix: `/commit` requires a name on every chat; `/check` stays optional |
| 7 | Failed lookups cached for good | nit | fix: only successful lookups are skipped |
| 8 | Token edited while a lookup was in flight | nit | fix: the late answer is dropped |
| 9 | Raw error text in a result row | nit | fix: only channel-choice messages are shown, else "We could not add this channel." |
| 10 | `revive: true` in the shared `addTelegramChannel` | nit | accept: deliberate. Adding a chat the company removed earlier must make it live; the old add-by-chat-ID form had the same fault (found in the browser walk, test `telegram-readd-removed-chat`) |
