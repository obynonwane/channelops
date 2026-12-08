---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for Obinna Johnson)
created: 2026-12-08
branch: feat/dev-089-slack-telegram-end-to-end
---

# Plan: Slack and Telegram are trustworthy end to end

Three pull requests, each with its failing tests committed first. First, the worker checks the channel itself, a revoked Slack token marks the whole connection, and the health checks are paced. Second, disconnecting Slack revokes the token at Slack, and Slack events (once you subscribe to them) trigger the same checks at once. Third, the Telegram polish: a checked tap payload, attachments that wait out rate limits, and a corrected long message that edits each of its parts. The web needs one new message and one test; no new page. The only database change is one extra column.

## Execution detail

### Files that change
- `worker/src/lib/channel-health-checks.ts` (new): `checkSlackChannel` and `checkTelegramChat`, each answering healthy, gone or unknown.
- `worker/src/processors/channel-health.ts` (modified): runs those checks after the token check; unknown changes nothing.
- `worker/src/lib/send-errors.ts` (modified): `DeadChannelError` carries a scope (channel or connection).
- `worker/src/lib/channel-disconnect.ts` (modified): `recordFailedSend` also marks the connection revoked on a connection-scope error.
- `worker/src/index.ts` (modified): a limiter on the health worker.
- `api/src/queues.ts` (modified): the `channel-health` queue handle.
- `api/src/services/slack-events.ts` (new), `api/src/routes/connectors/slack.ts` (modified): the four Slack events; the revoke step on disconnect.
- `api/src/repositories/platform-connections.ts`, `api/src/repositories/channels.ts` (modified): lookups by team id and by external channel id across organisations; set status revoked.
- `web/src/app/(app)/settings/integrations/page.tsx` (modified): the message when Slack did not confirm the revoke.
- `api/migrations/0076_delivery_log_message_ids.sql` (new), `api/src/db/schema.ts`, `worker/src/db/schema.ts` (modified): the `message_ids` column.
- `worker/src/lib/send-result.ts`, `senders/telegram.ts`, `processors/channel-dispatch.ts`, `announcement.ts`, `correction.ts` (modified): part ids stored; correction edits each part.
- `api/src/services/telegram-ack.ts` (modified): Zod parse of the tap.
- `SAAS_PRD.md` (+ regenerated HTML), `RUNBOOK` (modified): channel-health paragraph; the Slack event subscription step.
- Tests: `worker/src/__tests__/channel-health-checks.test.ts` (new), `channel-health-processor.test.ts`, `send-errors.test.ts`, `channel-disconnect.test.ts`, `telegram-sender.test.ts`, `telegram-correction.test.ts`, `dispatch-send-note.test.ts` (extended); `api/src/__tests__/slack-events.test.ts`, `slack-disconnect-revoke.test.ts`, `telegram-ack.test.ts`, `settings-admin-only.test.ts` (new or extended).

### Order of work
Pull request A, the channel itself (starts after #223 is merged):
1. Write failing tests: Slack `channel_not_found` and `is_archived` are gone; `missing_scope`, `ratelimited` and a network error are unknown; Telegram kicked, blocked and chat not found are gone and other errors unknown; the health processor sets disconnected on gone, leaves state on unknown, sets connected on healthy; a connection-scope `DeadChannelError` marks the connection revoked, a channel-scope one does not. Verify: `cd worker && npx vitest run channel-health send-errors channel-disconnect` fails on `main`.
2. Add the checks and the scope, wire the health processor and `recordFailedSend`, add the limiter. Verify: tests pass; `channel-health-processor.test.ts` old cases still green; typecheck, lint, format, duplicates.

Pull request B, Slack in the api (independent of A; after #223 is merged only for tidy history):
3. Write failing tests: `auth.revoke` is called with the connection's token and the response is `tokenRevoked: true`; when Slack refuses, the disconnect still happens and `tokenRevoked` is false; no token in any log line; each of the four events (valid signature) sets the right connection or channels and enqueues health checks; a bad signature, an old timestamp and an unknown event do nothing; a test that every connect or disconnect call in `web/src` sits under `settings`. Verify: `cd api && npx vitest run slack-events slack-disconnect-revoke` fails on `main`.
4. Implement the service, repositories, route step, queue handle and the web message; add the RUNBOOK step and PRD paragraph. Verify: api tests with `ALLOW_REMOTE_TEST_DB=1` against the shared test database; typecheck, lint, format in api and web; open the integrations page in a browser, disconnect a test Slack connection, check the message in light and dark mode.

Pull request C, Telegram (independent; after #223 is merged because it edits the same sender):
5. Write failing tests: a bad or incomplete tap payload is answered "This confirmation is no longer valid." and records nothing; a tap in one group leaves the other group's button untouched and a later tap there says "Already confirmed"; a 429 on an attachment waits and retries, and a long wait gives the plain note; a three-part send stores three ids; a correction with matching part counts edits each part and puts the Confirm button back on the last; a mismatch sends a new message. Verify: tests fail on `main`.
6. Add the migration with its DOWN and the schema columns, carry `messageIds` through the senders and processors, change `correction.ts`, parse the tap with Zod, reuse the rate-limit wait for attachments. Verify: migration applied up, down and up on a throwaway local Postgres (`docker-compose.yml` at the root); api and worker tests, typecheck, lint, format, duplicates.

### Pull requests
- **A** carries steps 1 and 2. **B** carries steps 3 and 4. **C** carries steps 5 and 6.
- Each: branch from an up-to-date `main`, failing tests committed first on their own, `/code-review` run and recorded, then the owner merges. A, B and C touch different files and can be reviewed in any order. B and the web change release together with the api (same tag).
- Each pull request adds its Deviations entries; the last one to land sets this plan to `done`.

### Risks and mitigations
- A wrong "gone" answer would disconnect a healthy channel -> only exact answers map to gone; anything else is unknown and changes nothing; each case has a test.
- The new checks add traffic to Slack and Telegram -> limiter of 20 a second; an unknown answer never changes state.
- Slack events are cross-organisation by nature -> the handlers only set state and enqueue checks, return nothing to the caller, and are covered by signature tests.
- The migration could be edited after it is applied -> new migration only; never edited after it ships.
- A corrected long message could leave parts stale -> edit only when counts match, otherwise a new message, as the spec says.
- Lint ceilings (api 108, worker 64) -> small functions; a pull request that removes warnings lowers the ceiling.

### Proof
- Tests: requirements 1 to 3 by `channel-health-checks.test.ts` and `channel-health-processor.test.ts`; 5 and 6 by `channel-disconnect.test.ts`, `send-errors.test.ts`; 4 by a test of the limiter option; 7 by `slack-disconnect-revoke.test.ts`; 8 by `slack-events.test.ts`; 9 and 10 by `telegram-ack.test.ts`; 11, 12 and 13 by `telegram-sender.test.ts`, `telegram-correction.test.ts`, `dispatch-send-note.test.ts`; 14 by `settings-admin-only.test.ts`; 15 by assertions that no token appears in a log or a response.
- Manual (owner, none tried against live Slack or Telegram until then): archive a Slack channel and wait one health cycle, or send; expect disconnected and one notice. Remove the bot from a Telegram group; same. Disconnect Slack; expect the message about the revoke and that the old token no longer works. After subscribing the Slack app to the four events, archive a channel; expect the channel to show disconnected within seconds.

## Deviations log
<Append an entry whenever implementation departs from the steps above. Commit it with the code.>
- 2026-12-08 (PR A): the pace is a small in-process pacer (`lib/pace.ts`, 20 a second) around the two new calls, not a BullMQ `limiter` on the health worker. A BullMQ limiter is queue-wide, so it would also slow the other platforms, which the spec says must be unaffected. The limit is per worker process.
- 2026-12-08 (PR A, after review): a Slack answer of `missing_scope` is "unchecked": only the token check counts, as before this unit, so a channel disconnected by a short outage heals on an app without the read scopes. A rate limit or network error is still "unknown" and changes nothing. `channel_not_found` counts as gone only when the app's granted scopes include both `channels:read` and `groups:read`, because Slack gives the same answer for a private channel the app may not see.
- 2026-12-08 (PR A, after review): both checks time out after 10 seconds. `platformConnectionId` is required on `DisconnectedChannel`. Later: Telegram 401 as a revoked connection, and marking sibling channels of a revoked connection at once.
- 2026-12-08 (PR B): the integrations page had no Slack Disconnect control, so PR B added one (`DisconnectControl`) rather than only wiring the notice.
- 2026-12-08 (PR C): `delivery_log.message_ids TEXT[]` (migration 0076) keeps every part id; `message_id` stays the first part. A correction edits each part when the part count matches, and a message sent before this change is edited only if both versions fit one message. The Confirm tap is parsed with Zod in `telegram-ack.ts`; a malformed token or a tap without a chat is answered "This confirmation is no longer valid." with no lookup.
