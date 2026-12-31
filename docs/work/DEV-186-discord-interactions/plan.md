---
stage: plan
status: in-progress
spec: ./spec.md
intent: ./intent.md
author: claude
created: 2027-01-01
branch: feat/dev-186-discord-interactions
---

# Plan: Confirm a Discord announcement with a button

We add a table that records each person who confirms, teach the Discord sender to attach a Confirm button, and teach the live
Discord process to answer a press and record it. Then the api returns the names and the announcement page shows them, and the
runbook, PRD and data model notes are updated. It ships as two pull requests: the button and its answer (nothing shows
until the live connection is on), then the names and the docs. Servers that do not switch the live connection on see no change.

## Execution detail

### Files that change
- `api/migrations/0143_announcement_confirmations.sql` (new): the table, unique key and index, with DOWN.
- `api/src/db/schema.ts`, `worker/src/db/schema.ts` (modified): `announcementConfirmations`.
- `worker/src/senders/discord.ts` (modified): one message object with optional `components`; `confirmToken` in `Payload`.
- `worker/src/processors/channel-dispatch.ts`, `announcement.ts` (modified): pass `confirmToken` for Discord sends.
- `worker/src/services/discord-confirm.ts` (new): the transaction (find ack, insert person, mark acknowledged) and the reply wording.
- `worker/src/gateway/events.ts` (modified): handle `INTERACTION_CREATE`, 2.5 second limit, callback request.
- `api/src/repositories/announcements.ts` or `ack.ts` (modified): bounded query for counts and newest names.
- `api/src/services/announcement.ts` and `api/src/routes/announcements.ts` (modified): join the fields onto `GET /:id/acks`.
- `web/src/lib/api.ts`, `web/src/components/ConfirmationsList.tsx` (modified): the names.
- `deploy/RUNBOOK.md`, `SAAS_PRD.md` and `.html`, `CLAUDE.md` (data model line), `docs/adr/0042-*.md` ("Later changes").
- Tests: `worker/src/__tests__/discord-sender.test.ts` (extended), `discord-confirm.test.ts`, `gateway-events.test.ts` (extended);
  `api/src/__tests__/announcement-confirmations.test.ts`; `web/src/__tests__/announcement-confirmations.test.tsx` (extended).

### Order of work
1. Migration 0143 and both schema files. Verify: apply up, down, up on a throwaway local Postgres; api and worker typecheck.
2. Sender: build the message once; add the button when `confirmToken`, `requestAck`, bot mode and `gatewayEnabled()` all hold, for message, forum post and upload. Verify: sender tests for each case, including no button for a webhook, Gateway off and no token.
3. Dispatchers pass `confirmToken` (from the existing `ackTokenFor`) for Discord. Verify: dispatch tests show the token reaches the sender and a non-ask send has none.
4. `discord-confirm.ts`: transaction as in the spec, name rule (nickname, display name, username, 80 characters), the four replies. Verify: `discord-confirm.test.ts` for first press, repeat, second person, unknown token, already-acknowledged by reaction, failure rolls back.
5. `events.ts`: handle type 3 `confirm:` interactions, check the server and that the presser is not a bot, race with 2.5 seconds, post the private callback. Verify: `gateway-events.test.ts` including a slow write and a callback failure that does not crash the process; no name or token in any log line.
6. PR 1 gate: typecheck, lint (ceilings held or lowered), format, duplicates, full worker and the touched api tests, secret scan, then `/code-review`.
7. api: bounded query and the two fields on `GET /:id/acks`. Verify: `announcement-confirmations.test.ts` (counts, 10 newest, another org's announcement returns 404 with no names).
8. web: names under a confirmed row. Verify: the extended web test; browser check with a seeded local row.
9. Docs: RUNBOOK (button needs the live connection; leave Interactions Endpoint URL empty), PRD Discord rows, CLAUDE.md table line, ADR 0042 note, plan status. Verify: `grid-tables.py --check`, `build_prd_html.py` leaves no diff, env-example check.
10. PR 2 gate as in step 6 for api and web.
11. End to end with local Postgres and the fake Discord Gateway: a send carries the button, a simulated press confirms within seconds and shows the name, a repeat press changes nothing.

### Pull requests
- PR 1 (steps 1 to 6): migration, sender, dispatchers, the answer. Dark until the live connection is switched on.
- PR 2 (steps 7 to 10): names in the api and on the page, docs. After merge the owner cuts a tag; no new setting is needed beyond the live connection from DEV-185.

### Risks and mitigations
- A press is answered too late -> work is raced against 2.5 seconds and the person gets a retry message; the write is idempotent.
- A duplicate press writes twice -> unique key on (acknowledgement, Discord user) with `onConflictDoNothing()`.
- The button shows but nothing listens -> it is attached only when the live connection is switched on in the worker's own environment, which the same variable sets for both containers.
- Forum or upload sends lose the button -> sender tests cover all three paths.
- A person's name leaks into logs -> tests assert no log line holds a name or token.
- Table growth on a big server -> the api reads at most a bounded number of rows per announcement.

### Proof
- Tests: requirements 1 to 3 by the sender tests; 4 to 8 by `discord-confirm` and `gateway-events`; 9 by the api test; 10 by the web test; 11 by the dispatch tests.
- Manual: fake Discord with a connected test server and the Gateway on; send, press twice, check the announcement page.

## Deviations log
- 2027-01-01: Nothing set `requestAck` on the payload the Discord sender receives, so the bot never added its ✅ reaction. The
  dispatchers now pass `requestAck` and `confirmToken` together (both come from the confirmation token), which also puts the
  reaction back, as requirement 3 says. Their wiring has no unit test of its own (no dispatch test reaches a Discord send); the
  sender tests cover what the sender does with the two fields and typecheck covers the wiring.
- 2027-01-01: The confirmation is marked in the same transaction as the person's row, and `markAcknowledged` runs after it
  commits, so the integration event `ack.completed` is never sent for a write that rolled back.
- 2027-01-01: Migration 0143 left the table without row-level security or a grant for the api's database role, so the api could
  not read it. A new migration `0144_announcement_confirmations_access.sql` adds the policy (same rule as `announcement_acks`)
  and the grant. 0143 is not edited because it is merged. Found when the api test for the names failed with "permission denied".
- 2027-01-01: PR 2 is on a new branch `feat/dev-186-who-confirmed` because the unit branch was deleted when PR 1 merged.
- 2027-01-01: The api reads the names through a service (`ack-people.ts`) with two repository queries, one for counts and one for
  the newest 500 rows, from which ten per channel are taken.
