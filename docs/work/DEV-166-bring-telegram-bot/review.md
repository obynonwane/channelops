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

+----+----------------------+-----------+------------------------------------------------------------------------------+
| #  | Finding              | Severity  | Disposition                                                                  |
+====+======================+===========+==============================================================================+
| 1  | The bot's webhook    | important | fix: `bringBot` resolves them once before connecting and answers "Nothing    |
|    | moved before the     |           | was changed"                                                                 |
|    | Space and audience   |           |                                                                              |
|    | were checked         |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 2  | A stale lookup could | important | fix: `useChatName` ignores answers for a chat ID no longer in the box        |
|    | fill the Name with   |           |                                                                              |
|    | another chat's title |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 3  | A chat with no title | important | fix: the name stays empty and the person types it; the row shows the ID      |
|    | got the chat ID as   |           |                                                                              |
|    | its name             |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 4  | `connectCustomBot`   | nit       | fix: plain "We could not reach Telegram. Nothing was changed." (502)         |
|    | throwing gave a 500  |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 5  | Switching bot kept a | nit       | fix: `changeBot` clears a filled name and asks again                         |
|    | name filled for the  |           |                                                                              |
|    | previous bot         |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 6  | Name optional in     | nit       | fix: `/commit` requires a name on every chat; `/check` stays optional        |
|    | `/commit`            |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 7  | Failed lookups       | nit       | fix: only successful lookups are skipped                                     |
|    | cached for good      |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 8  | Token edited while a | nit       | fix: the late answer is dropped                                              |
|    | lookup was in flight |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 9  | Raw error text in a  | nit       | fix: only channel-choice messages are shown, else "We could not add this     |
|    | result row           |           | channel."                                                                    |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 10 | `revive: true` in    | nit       | accept: deliberate. Adding a chat the company removed earlier must make it   |
|    | the shared           |           | live; the old add-by-chat-ID form had the same fault (found in the browser   |
|    | `addTelegramChannel` |           | walk, test `telegram-readd-removed-chat`)                                    |
+----+----------------------+-----------+------------------------------------------------------------------------------+
