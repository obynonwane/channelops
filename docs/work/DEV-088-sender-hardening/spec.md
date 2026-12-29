---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for Obinna Johnson)
created: 2026-12-08
---

# Spec: Telegram and Slack senders do not lose or hide a failure

A long Telegram announcement is sent in several messages, in order, with the Confirm button on the last. A message the platform cannot read is resent as plain text. A rate limit is waited out. If an attachment does not arrive, the delivery stays "sent" and carries a plain-language note that the operator sees in the delivery log. When Telegram or Slack says the group, channel or token is gone, the delivery fails with a clear reason, is not retried, and the channel is marked disconnected the same way the health check does it.

## Requirements
1. **Telegram split.** A message whose HTML is longer than 4,000 characters is sent as several messages, in order. Splits fall on blank lines; a paragraph longer than the limit splits on a line, then on a space. Open `b`, `i`, `u`, `s`, `code`, `pre` and `a` tags are closed at the end of a part and reopened at the start of the next. The org name and title are on the first part only; the Confirm button is on the last part only. The delivery's `messageId` is the first part's.
2. **Telegram text is always valid.** Before sending, the body is reduced to Telegram's allowed tags (`b`, `i`, `u`, `s`, `code`, `pre`, `a` with an `href`); every other `<` and every stray `&` is escaped. If Telegram still answers "can't parse entities", that part is resent as plain text (tags removed) and the delivery gets the note "Sent as plain text, because Telegram could not read the formatting."
3. **Telegram rate limit.** On a 429 with `retry_after` of 60 seconds or less, the same part is resent after that wait, up to 3 tries. Longer, or still limited after 3 tries, the send fails with "Telegram asked us to wait N seconds before sending again." and the existing retry schedule (`retry.ts`) applies.
4. **Attachments, both platforms.** A Telegram attachment counts as failed when Telegram's answer is not `ok`. A Slack attachment counts as failed when its link cannot be fetched or the upload throws. Each failure adds to one note on the delivery: "Sent, but N of M attachments did not arrive: <file names>." File names only, never a link. The delivery status stays `sent`. The note is stored in `delivery_log.error`.
5. **Slack title.** `&`, `<` and `>` in the title are escaped; `*` is removed, because mrkdwn has no way to escape it. The body is not touched: the formatter produces Slack links as `<url|label>`.
6. **Slack rate limit.** The Slack client's own retry is kept. If it gives up, the send fails with "Slack asked us to wait N seconds before sending again." (the `retry_after` it reports), and `retry.ts` applies.
7. **A channel that is gone.** Slack answers `channel_not_found`, `is_archived`, `not_in_channel`, `account_inactive`, `token_revoked` or `invalid_auth`; Telegram answers 403 (bot kicked, blocked, chat deleted), "chat not found" or "group chat was upgraded to a supergroup". The sender throws a `DeadChannelError` with a plain-language reason (for example "The bot was removed from this Telegram group. Add it again to send here."). The delivery fails with that reason. `retry.ts` does not retry a `DeadChannelError` (an `instanceof` check, replacing the text match on `401`/`403`/`404` for these two platforms). The channel is marked `disconnected` in `channel_health`, and on the transition only, the existing `channel.disconnected` webhook event and the admin notification fire, through one function shared with `processChannelHealth`.
8. **Senders report, callers record.** `sendTelegramMessage` and `sendSlackMessage` return `{ messageId, note? }`. `channel-dispatch.ts` and `announcement.ts` write `note` to `delivery_log.error` when they mark a delivery `sent`. `reminder.ts` ignores the note.
9. **Operator view.** On the announcement page a `sent` delivery that has a note shows it in amber, not red. Failed deliveries are unchanged.
10. **No secrets.** No new message, note or log line contains a bot token, a Slack token, a confirmation token or an attachment link (#179).

## Design
The rules for text live in two small modules in `worker/src/lib/`: `telegram-text.ts` (sanitise HTML, split into parts, strip tags) and a `DeadChannelError` in `worker/src/lib/send-errors.ts`. The senders stay thin: build parts, send each, collect notes. `retry.ts` and the dispatch catch block treat a `DeadChannelError` as permanent and call `markChannelDisconnected(db, channel, reason)`, moved out of `processChannelHealth` into `worker/src/lib/channel-disconnect.ts` so both use it.

### Data
None. No migration. The note uses the existing `delivery_log.error` text column on a `sent` row. `channel_health` is written as it is today.

### Interfaces
No routes, no env vars, no queue changes. Sender return type gains an optional `note`. One web change: `row.error` on a `sent` delivery renders amber (`web/src/app/(app)/announcements/[id]/page.tsx`).

## Policy check
+--------------------------+--------+----------------------------------------------------------------------------------+
| Policy                   | Result | Note                                                                             |
+==========================+========+==================================================================================+
| Consistent with          | pass   | PRD section 10.6 retry schedule is kept; non-retryable handling is extended to   |
| SAAS_PRD.md (or the      |        | two typed cases                                                                  |
| departure is stated)     |        |                                                                                  |
+--------------------------+--------+----------------------------------------------------------------------------------+
| Locked stack and         | pass   | 0016 (ceilings) respected; no new decision                                       |
| accepted ADRs not        |        |                                                                                  |
| contradicted, or a new   |        |                                                                                  |
| ADR                      |        |                                                                                  |
+--------------------------+--------+----------------------------------------------------------------------------------+
| CLAUDE.md product rules  | pass   | Splitting happens at send time, once per channel's message, not per-channel      |
| hold (plain language,    |        | rendering; all notes are plain English; the `env` gate is untouched              |
| env gate, UTC, one       |        |                                                                                  |
| variant per platform)    |        |                                                                                  |
+--------------------------+--------+----------------------------------------------------------------------------------+
| Layering: routes HTTP    | pass   | Worker only; no route change. The shared disconnect function uses the worker's   |
| only, services logic,    |        | existing db access pattern                                                       |
| repositories queries     |        |                                                                                  |
+--------------------------+--------+----------------------------------------------------------------------------------+
| Migrations have a        | n/a    | No migration                                                                     |
| working DOWN and replay  |        |                                                                                  |
| on an empty database     |        |                                                                                  |
+--------------------------+--------+----------------------------------------------------------------------------------+
| Tenant isolation: no     | pass   | Every query keys on the delivery's own `channelId` and `announcementId`          |
| query can return another |        |                                                                                  |
| org's rows               |        |                                                                                  |
+--------------------------+--------+----------------------------------------------------------------------------------+
| Secrets stay out of      | pass   | Requirement 10; file names only in notes                                         |
| code, logs, images,      |        |                                                                                  |
| telemetry; new env vars  |        |                                                                                  |
| in .env.example          |        |                                                                                  |
+--------------------------+--------+----------------------------------------------------------------------------------+
| API contract change: api | n/a    | The delivery endpoint already returns `error`; web only restyles it              |
| and web released         |        |                                                                                  |
| together                 |        |                                                                                  |
+--------------------------+--------+----------------------------------------------------------------------------------+
| CLAUDE.md, deploy docs   | pass   | PRD delivery-tracking text gets one line on partial delivery notes               |
| and the PRD updated in   |        |                                                                                  |
| this unit                |        |                                                                                  |
+--------------------------+--------+----------------------------------------------------------------------------------+
| Decision made or changed | no     |                                                                                  |
| (write the ADR now)      |        |                                                                                  |
+--------------------------+--------+----------------------------------------------------------------------------------+

## Flagged concerns
- **Slack event subscriptions are out of scope.** Slack can push `app_uninstalled`, `channel_archived` and `tokens_revoked` events. Listening for them needs a change to the Slack app configuration, which only the owner can make. This unit detects the same problems at send time instead. Say if you want events as a later unit.
- **Retry matching changes for two platforms.** `retry.ts` today decides "do not retry" by looking for `401`, `403` or `404` in the error text. For Slack and Telegram that becomes a typed error. Other platforms are unchanged.
- **The periodic health check still only tests the token** (`auth.test`, `getMe`), not each channel. A channel that is archived but never sent to will keep showing connected until the next send. A per-channel check (`conversations.info`, `getChat`) is a separate, later unit.

## Open questions resolved
- Partial delivery -> a note on a delivery that stays `sent`, not a new status.
- Telegram splitting -> paragraph boundaries, Confirm button on the last part only.
- Telegram 429 -> honour `retry_after` up to 60 seconds, then fail with a clear message.
- Does the formatter escape user content? -> No. `api/src/services/formatter.ts` asks the model for Telegram HTML and Slack mrkdwn, so its output is not guaranteed valid. The senders must defend themselves (requirements 2 and 5).

## Out of scope
- Slack event subscriptions and per-channel health checks (see concerns).
- Other platforms' senders, including Discord message length.
- Telegram edited messages and reactions; the Teams Confirm bug (#214); the Slack token revoke (#213).
