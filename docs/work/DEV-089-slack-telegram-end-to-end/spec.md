---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for Obinna Johnson)
created: 2026-12-08
---

# Spec: Slack and Telegram are trustworthy end to end

A channel's state now comes from a check of the channel itself, not only of the bot, so a gone channel stays disconnected and the org hears about it once. A revoked Slack token marks the whole connection revoked at the first failure, and disconnecting Slack revokes the token at Slack. Slack events (when you subscribe to them) run the same checks at once. Telegram gets the polish items, and a corrected long message edits each part. One migration adds a column for the message ids of a split message.

## Requirements
1. **Per-channel health, Slack.** After `auth.test` passes, the health check calls `conversations.info` for the channel. `channel_not_found`, or a channel with `is_archived: true`, makes the channel unhealthy. `missing_scope`, `ratelimited`, a network error or any other answer is inconclusive: the check keeps the previous state and does not change it.
2. **Per-channel health, Telegram.** After `getMe` passes, the check calls `getChat` with the chat id. An answer that `deadTelegramChat` calls gone (kicked, blocked, not a member, deactivated, chat not found) makes the channel unhealthy. Anything else is inconclusive.
3. **Flipping back.** A channel whose per-channel check passes is set to `connected` (as today). An inconclusive check changes nothing. A channel disconnected by the owner's own disconnect action (connection `status = 'disconnected'`, empty `meta`) stays disconnected.
4. **Pace.** The health worker for Slack and Telegram channels is limited to 20 checks per second across both (BullMQ `limiter`), and the existing concurrency of 20 stays. Other platforms are unaffected.
5. **One notice per change.** `markChannelDisconnected` is the only place that emits `channel.disconnected` and the admin notice; it does so only on the change to disconnected. Health, send failures and events all go through it.
6. **Revoked token from the send path.** A `DeadChannelError` for `token_revoked`, `invalid_auth` or `account_inactive` carries `scope: 'connection'`; the others carry `scope: 'channel'`. On `connection` scope, `recordFailedSend` also sets `platform_connections.status = 'revoked'` (what the health check already does) so the reconnect banner shows.
7. **Slack disconnect revokes the token (#213).** `DELETE /api/connectors/slack/connections/:id` calls Slack's `auth.revoke` with the connection's bot token before the credentials are cleared. If Slack refuses or cannot be reached, the disconnect still happens and the response says `{ ok: true, tokenRevoked: false }`; the web app tells the admin "Disconnected. Slack did not confirm that the access was removed. Remove the app in Slack as well." A successful revoke returns `tokenRevoked: true`. The token is never logged.
8. **Slack events.** `POST /api/connectors/slack/events` also handles `app_uninstalled`, `tokens_revoked`, `channel_archived` and `channel_deleted`:
   - `app_uninstalled` and `tokens_revoked`: the connection(s) for `team_id` (for `tokens_revoked`, those whose `botUserId` is in `event.tokens.bot`) are set to `status = 'revoked'`.
   - Then, for every one of those connections' channels, or for the channels whose `externalId` equals `event.channel` on `channel_archived` and `channel_deleted`, a health-check job is enqueued on the existing `channel-health` queue. The worker's check does the state change and the one notice (requirement 5).
   - The signature check and the five-minute window stay as they are. An unknown event type is ignored.
9. **Telegram: tap payload.** The callback query is parsed with a Zod schema (`id`, `data`, `message.chat.id`, `message.message_id`). A tap that does not match is answered with "This confirmation is no longer valid." and does nothing else. No value from the tap is logged.
10. **Telegram: other groups.** A tap confirms the partner once. The Confirm button in the partner's other groups is left as it is; a later tap there answers "Already confirmed. Thank you." (this is today's behaviour, now pinned by a test).
11. **Telegram: attachments and rate limits.** Attachments wait out a 429 the same way text does (up to 60 seconds, 3 tries), then count as failed with the plain wait message in the note.
12. **Telegram: ids of every part.** A Telegram send that goes out in several messages stores every part's message id in order in `delivery_log.message_ids`. `messageId` stays the first part's.
13. **Telegram: correction of a split message.** When the corrected text splits into as many parts as `message_ids` holds, each part is edited in place (sanitised, as in DEV-088) and the Confirm button is put back on the last part when the announcement asked for confirmation and the partner has not confirmed (a partner who has confirmed keeps "✓ Confirmed"). When the counts differ, or `message_ids` is empty and either text is longer than one message, a new message is sent as today.
14. **Web: connect and disconnect.** No change is needed: every connect and disconnect control sits under `/settings`, whose layout already sends anyone who is not Org Owner or Org Admin to `/spaces`. A test (or a recorded check) pins it so a control cannot be added outside `/settings` unnoticed. The intent's item is closed by this finding.
15. **No secrets.** No bot token, Slack token, confirmation token or tap payload value reaches a log, an error message or a response (#179).

## Design

### Data
- Migration `0076_delivery_log_message_ids.sql` (api/migrations, applied by the api runner): `ALTER TABLE delivery_log ADD COLUMN message_ids text[]` (nullable, no default needed). DOWN drops the column. Additive only; the code that reads it treats null as "unknown".
- `delivery_log.message_ids` is added to the schema in `api/src/db/schema.ts` and `worker/src/db/schema.ts`.
- No new env vars. `SLACK_SIGNING_SECRET` already exists.

### Interfaces
- `SendResult` gains `messageIds?: string[]`; dispatch and announcement store it with the other fields.
- `DeadChannelError` gains `scope: 'channel' | 'connection'`.
- Worker: `lib/channel-health-checks.ts` (new) holds `checkSlackChannel` and `checkTelegramChat`, each returning `'healthy' | 'gone' | 'unknown'`; `processChannelHealth` calls them.
- API: `queues.ts` gets `channelHealthQueue = new Queue('channel-health', ...)`. A service `services/slack-events.ts` holds the event handling; the route stays HTTP only; queries go through repositories (`repositories/platform-connections.ts`, `repositories/channels.ts`).
- API: `routes/connectors/slack.ts` DELETE route runs a `revokeSlackToken` step before `disconnectHandler`; the web integrations page shows the message from requirement 7.
- Web: one message in `integrations/page.tsx` for `tokenRevoked: false`; no new page.

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | pass   | Channel health section gets one paragraph on the per-channel check and events.             |
| with           |        |                                                                                            |
| SAAS_PRD.md    |        |                                                                                            |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | pass   | No new tool. 0016 and 0017 followed.                                                       |
| and accepted   |        |                                                                                            |
| ADRs not       |        |                                                                                            |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | New texts are plain. Health checks only touch `live` channels, as today.                   |
| product rules  |        |                                                                                            |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | pass   | Events logic in a service; queries in repositories.                                        |
| routes HTTP    |        |                                                                                            |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | pass   | One additive migration; replay checked in the round trip in CI or a throwaway local        |
| have a working |        | Postgres.                                                                                  |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | pass   | Slack events are cross-org by nature (a team id), like the existing Telegram lookups       |
| isolation: no  |        | `...AcrossOrgs`; they only set state and enqueue checks, they read and return no org data. |
| query can      |        | Named as such in the repository.                                                           |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | None added. Tokens are used for one call each and not logged.                              |
| out of code,   |        |                                                                                            |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | flag   | The Slack disconnect response gains `tokenRevoked`. Additive, but the web message needs    |
| change: api    |        | it: release api and web together (same tag).                                               |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | PRD paragraph; RUNBOOK note for the Slack event subscriptions (owner step).                |
| deploy docs    |        |                                                                                            |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | no     | Uses the queue and checks already chosen.                                                  |
| or changed     |        |                                                                                            |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
- **Release rule.** Api and web must go out together because of `tokenRevoked`. Old web with new api still works (it ignores the field).
- **Slack scopes.** `conversations.info` needs `channels:read` (public) and `groups:read` (private). If the installed app lacks them the check says `missing_scope`, treated as unknown, so nothing breaks, but archived channels are then found only by a failed send or an event. The owner may add the scopes in the Slack app (a re-install for existing workspaces). No change to the app's scopes is made by this unit.
- **Slack event subscription is a manual step for the owner**: subscribe the app to `app_uninstalled`, `tokens_revoked`, `channel_archived`, `channel_deleted` at the existing `/api/connectors/slack/events` URL. Until then requirement 8 does nothing.
- **Telegram has no "bot removed" event in the shared route besides the one that already marks the channel**; that stays as is.

## Open questions resolved
- Per-channel check rate: 20 per second across Slack and Telegram; other platforms unchanged. Resolved with the owner's accepted proposal.
- Flipping back: a passing per-channel check sets the channel to connected; an inconclusive check changes nothing.
- Correction of a split message: edit each part when the counts match, otherwise send a new message; part ids stored in `delivery_log.message_ids`.
- Slack events endpoint verification: read in the code. It already checks the signing secret and a five-minute window (`routes/connectors/slack.ts`).

## Out of scope
- Per-channel health for other platforms.
- Marking channels disconnected on the Telegram `my_chat_member` event through the worker (it stays as the api does it today).
- Teams Confirm (#214).
- Changing the Slack app's scopes or event subscriptions (owner).
- Moving the connect and disconnect UI.
