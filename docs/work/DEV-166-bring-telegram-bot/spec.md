---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-26
---

# Spec: Bring a Telegram bot you already use into ChannelOps

A guided three-step flow. Step one reads the bot and says where its messages go today. Step two checks each pasted chat with Telegram and reports one result per chat. Step three, only after the person confirms, connects the bot and adds the checked channels. Nothing changes before step three.

## Requirements
1. `POST /api/connectors/telegram/bring/inspect` takes `{ botToken }` and returns the bot's username and name, whether the organisation already has it, and its webhook: `state` (`none`, `here` or `elsewhere`), `host` only (never the path), pending update count and last error. It changes nothing.
2. `POST /api/connectors/telegram/bring/check` takes `{ botToken, chats }` (1 to 30 items of `chatId` and optional `name`) and returns one result per distinct chat: `ok`, the name (given, else the chat's title from Telegram), and a plain reason when not ok (bot not in the chat, cannot post, used by another company). A bad chat never fails the request.
3. `POST /api/connectors/telegram/bring/commit` takes the same chats plus `env` (`live`|`test`), an one `audience` for the whole batch (required when `env` is `live`), optional `spaceId`, optional `testText` (1 to 300 characters). It checks every chat first. If none can be added it returns 400 and changes nothing. Otherwise it connects the bot (existing `connectCustomBot`), then adds each good chat (existing `addTelegramChannel`) in the chosen Space with its audience, returns 201 and one result per chat.
4. A live batch with no audience is refused with 400 "Choose an audience for these channels." before anything changes; a test batch needs none (ADR 0032). There is no per-channel audience.
5. When `testText` is given, each added channel gets that text as one message from the bot; a failed test message does not undo the add and is reported as "added, test message not sent". Without `testText` nothing is sent.
6. All three routes need Org Owner or Org Admin; Space Admins and members get the usual 403 message. No response, log line or error contains the token.
7. Web: "Move a bot you already use here" in the Telegram card's "Other ways to add" opens the flow. Step one shows the bot and the webhook state in plain words; when the state is `elsewhere` the person must tick a confirmation before going on. Step two is a list of rows, each with a "Chat ID" box and an optional "Name" box, an "Add another channel" button (up to 30 rows), a remove button on each row, and one audience for the batch. Pasting several IDs, one per line, into a Chat ID box fills one row each. The result of the check shows on the row itself. Changing any row clears the results, so only a fresh check can be confirmed. Step three shows what will happen, an unticked "Send a test message" box that opens a text box prefilled with "Test message, please ignore.", and a Confirm button, then the per-channel outcome.
8. Existing routes `connect-custom-bot` and `channels` behave as before.

## Design
Route file `telegram-bring.ts` handles HTTP and Zod only; `services/telegram-bring-bot.ts` holds the logic and calls Telegram (`getMe`, `getWebhookInfo`, `getChat`, existing `checkBotCanPost`, `sendMessage`); no new repository. Chats are checked five at a time. Audience and Space resolve through the existing `resolveAddRequest`, so a channel lands in a Space the caller can see (ADR 0028).

### Data
No tables, no migration.

### Interfaces
Three routes as above, mounted at `/api/connectors/telegram/bring`. Web adds `connectionsApi`/`telegramBring` client calls and one component. No new environment variables.

### Role and route matrix
+--------------------+-----------+---------------+---------+---------+----------+-------------+-----------+
| Route              | Needs     | No membership | Viewer  | Drafter | Operator | Space Admin | Org Admin |
+====================+===========+===============+=========+=========+==========+=============+===========+
| POST bring/inspect | Org Admin | refused       | refused | refused | refused  | refused     | allowed   |
+--------------------+-----------+---------------+---------+---------+----------+-------------+-----------+
| POST bring/check   | Org Admin | refused       | refused | refused | refused  | refused     | allowed   |
+--------------------+-----------+---------------+---------+---------+----------+-------------+-----------+
| POST bring/commit  | Org Admin | refused       | refused | refused | refused  | refused     | allowed   |
+--------------------+-----------+---------------+---------+---------+----------+-------------+-----------+

Proven by `connector-access-rules.test.ts` (refused for no role and Space Admin, allowed for Org Admin and Owner).

## Policy check
+-----------------------------------------------------+---------+------------------------------------------------------+
| Policy                                              | Result  | Note                                                 |
+=====================================================+=========+======================================================+
| Consistent with SAAS_PRD.md (or the departure is    | pass    | connectors section to be updated                     |
| stated)                                             |         |                                                      |
+-----------------------------------------------------+---------+------------------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or | pass    |                                                      |
| a new ADR                                           |         |                                                      |
+-----------------------------------------------------+---------+------------------------------------------------------+
| CLAUDE.md product rules hold                        | pass    | plain words, no jargon ("webhook" is not shown)      |
+-----------------------------------------------------+---------+------------------------------------------------------+
| Layering                                            | pass    | route, service; no repository needed                 |
+-----------------------------------------------------+---------+------------------------------------------------------+
| Migrations                                          | n/a     | none                                                 |
+-----------------------------------------------------+---------+------------------------------------------------------+
| Tenant isolation                                    | pass    | org id on every call; chats used by another company  |
|                                                     |         | are refused                                          |
+-----------------------------------------------------+---------+------------------------------------------------------+
| Access: role-by-route table                         | pass    | above                                                |
+-----------------------------------------------------+---------+------------------------------------------------------+
| Secrets                                             | pass    | token never returned or logged; no new env vars      |
+-----------------------------------------------------+---------+------------------------------------------------------+
| API contract change: api and web released together  | pass    | new routes only; web ships after api                 |
+-----------------------------------------------------+---------+------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated          | pending | PRD in the same PR                                   |
+-----------------------------------------------------+---------+------------------------------------------------------+
| Decision made or changed                            | no      |                                                      |
+-----------------------------------------------------+---------+------------------------------------------------------+

## Flagged concerns
- Between "confirm" and the first add, a failure leaves the bot connected with fewer channels than asked; the response says which were not added so the person can retry only those.
- Old reminder buttons already sent by the previous system report taps to whoever holds the webhook after the move; the flow says so, it cannot fix it.

## Open questions resolved
- One audience or per line? -> one for the whole batch.
- Test message? -> optional, off by default, with an editable text prefilled "Test message, please ignore."
- Batch size? -> 30.
- Confirmation when delivered elsewhere? -> yes, a tick box.

## Amendments
- 2026-12-26 (owner): requirement 7 step two changed from a text box with "id, name" lines to rows with separate Chat ID and Name boxes, because the comma rule was easy to get wrong.
- 2026-12-26 (owner): once a chat ID is entered (box left, or a list pasted) the Name box is filled from Telegram's title. The person can change it. A name typed by the person is never overwritten, a name Telegram filled is cleared if the chat ID changes, and a chat that cannot be used shows its reason at once with the Name box left empty. Uses the existing check route.
- 2026-12-26 (owner): the Name box is required, not optional, in the move-a-bot rows and in "Add a channel or group by chat ID"; both fill it from Telegram. A row with a chat ID and no name stops the check with "Add a name for <id>". The add-by-chat-ID form gets a new api route that returns the chat's title for the chosen bot.

## Out of scope
- Finding channels automatically; importing history; re-syncing; per-line audience or live/test; moving Slack or other platforms; stopping the old system.
