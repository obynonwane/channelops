---
stage: plan
status: in-progress
spec: ./spec.md
intent: ./intent.md
author: claude
created: 2026-12-31
branch: feat/dev-185-discord-gateway
---

# Plan: Discord replies and confirmations arrive live

We move the code that stores a Discord reply and the code that marks a confirmation into shared files, then build the
live-connection process on top of them, then show its state on the Discord card, then add it to the deploy files and docs.
It ships as three pull requests so each is small and reviewable: the shared code and the process, the api and web note, the
deploy and docs. Nothing changes for a server that does not switch the Gateway on.

## Execution detail

### Files that change
- `worker/src/services/discord-ingest.ts` (new): `storeMessages`, the classifier and `Channel` type moved out of `discord-monitor.ts`.
- `worker/src/services/ack-mark.ts` (new): `markAcknowledged` moved out of `ack-poll.ts`.
- `worker/src/processors/discord-monitor.ts`, `ack-poll.ts` (modified): import the shared code; no behaviour change.
- `worker/src/gateway/protocol.ts` (new): Gateway frames, opcodes, close-code rules, backoff, one `GatewayClient` per shard.
- `worker/src/gateway/events.ts` (new): reply and reaction handlers, forum post parent lookup, monitored-channel lookup.
- `worker/src/gateway/supervisor.ts` (new): groups connections by token, starts and stops clients every 60 s, writes state to Redis.
- `worker/src/discord-gateway.ts` (new): the process entry point; exits idle when the switch is off; SIGTERM closes everything.
- `worker/src/index.ts` (modified): poll interval from `DISCORD_GATEWAY_ENABLED` and `DISCORD_POLL_EVERY_MS`.
- `worker/package.json`, `api/package.json` (modified): `ioredis` as a direct dependency (BullMQ already installs it).
- `api/src/services/discord-gateway-state.ts` (new): reads connection state from Redis, decides `live`, `down`, `needs-intent`.
- `api/src/routes/connectors/discord.ts` (modified): adds `gateway` to each connection in the list.
- `web/src/lib/api.ts`, `web/src/components/GatewayNote.tsx` (new), `web/src/app/(app)/settings/integrations/page.tsx` (modified): the note.
- `deploy/docker-compose.yml`, `deploy/docker-compose.cloud.yml`, `deploy/RUNBOOK.md`, `SAAS_PRD.md` and `.html`, `worker/.env.example`, `api/.env.example`, `docs/adr/0042-*.md` and its index line.
- Tests: `worker/src/__tests__/discord-ingest.test.ts`, `gateway-protocol.test.ts`, `gateway-events.test.ts`, `gateway-supervisor.test.ts`; `api/src/__tests__/discord-gateway-state.test.ts`; `web/src/__tests__/gateway-note.test.tsx`.

### Order of work
1. Move `storeMessages` and the classifier to `discord-ingest.ts`, and `markAcknowledged` to `ack-mark.ts`. Verify: existing `discord-monitor` and `ack-poll` worker tests pass unchanged.
2. Protocol client: connect, hello, identify, heartbeat with the acknowledgement check, resume, invalid session, reconnect with capped growing waits, fatal close codes (4004, 4010 to 4014) stop the bot. Verify: `gateway-protocol.test.ts` with a fake WebSocket, covering each close code and a missed heartbeat.
3. Event handlers: a person's message in a monitored channel is stored; bots and empty messages are skipped; a forum post reply is stored against the forum channel using a cached parent lookup; a person's confirmation reaction on a pending confirmation marks it, a bot's or another emoji does not. Verify: `gateway-events.test.ts`, including a message already stored.
4. Supervisor and entry point: groups active connections by decrypted token, one client per token and shard from `GET /gateway/bot`, reconciles every 60 s, writes `{state, reason, since}` under a token hash with 120 s expiry, nothing when the switch is off. Verify: `gateway-supervisor.test.ts`; a test that no token appears in any log line or Redis value.
5. Worker poll interval from the two variables. Verify: a test for 30 s off and 5 min on.
6. PR 1 gate: typecheck, lint (ceiling 57 held or lowered), format, duplicates, full worker tests, then `/code-review`.
7. api: `discord-gateway-state.ts` and the `gateway` field on the list route. Verify: `discord-gateway-state.test.ts` (live, down after 10 minutes, needs-intent, switch off gives no field) and the existing discord route tests; role-matrix test unchanged.
8. web: `GatewayNote` under a connection when `gateway` is `down` or `needs-intent`, with the two spec texts. Verify: `gateway-note.test.tsx`; browser check against the fake Discord with a state written to Redis by hand. PR 2 gate as in step 6, for api and web.
9. Deploy and docs: compose services, `.env.example` lines, RUNBOOK Discord section, PRD rows (regenerate `SAAS_PRD.html`), ADR 0042 to Accepted with its index line, plan status done. Verify: `docker compose config` on both files, `check-env-example.py`, `grid-tables.py --check`, `build_prd_html.py` leaves no diff. PR 3 gate as in step 6.
10. End to end, with a local Redis and the fake Discord Gateway: a reply and a reaction are stored within seconds; killing the socket and restoring it stores the reply sent in between (by polling catch-up or resume).

### Pull requests
- PR 1 (steps 1 to 6): shared code, the process, the poll interval. Ships dark: nothing runs until the container exists and the switch is on.
- PR 2 (steps 7 and 8): the connection state in the api and the note on the card.
- PR 3 (step 9): compose services, env examples, runbook, PRD, ADR accepted. After it merges, the owner cuts a tag, deploys, sets `DISCORD_GATEWAY_ENABLED=true` and starts the container.

### Risks and mitigations
- A Gateway fault floods Discord with reconnects and gets the bot rate limited -> capped growing waits with random spread, and a bot that is refused is stopped, not retried.
- A reply is lost during a drop -> resume replays missed events; the 5-minute poll is the second net; both store through the same duplicate check.
- Memory on the 2 GB server -> only the four intents we need, no member or presence data, `mem_limit: 256m`.
- A token leaks through logs or Redis -> only a hash is used as an identifier, tested.
- The built-in `WebSocket` differs from the `ws` package -> the protocol client takes the socket as a parameter, so the tests use a fake and the real one is checked in step 10.
- A switched-off Gateway changes nothing -> the interval default stays 30 s and the api adds no field.

### Proof
- Tests: requirement 2 and 3 by `gateway-protocol`; 4 and 5 by `gateway-events` and `discord-ingest`; 1, 6, 10 by `gateway-supervisor`; 7 by the worker interval test; 8 and 9 by `discord-gateway-state` and `gateway-note`.
- Manual: local Redis, fake Discord, a connected test server; a reply and a reaction show in the app within seconds with polling off; stop the process and the note shows after 10 minutes (or after setting the threshold low in a test run).

## Deviations log
- 2026-12-31: The state in Redis is keyed by connection id (`discord-gateway:state:<connection id>`), not by a token hash, so the api
  can read it without ever holding or hashing a token. Inside the process a bot is still known by a token hash only.
- 2026-12-31: The poll schedule moved to `worker/src/lib/discord-poll-schedule.ts` and removes an older repeat with another
  interval, because BullMQ keeps a repeat under its interval and the old 30 second schedule would otherwise keep running.
- 2026-12-31: `ACK_REACTION` is exported from `senders/discord.ts` so the Gateway matches the same emoji as the poll.
- 2026-12-31: Review of PR 1 changed requirement 7. The poll job keeps its 30 second rhythm; while `DISCORD_GATEWAY_ENABLED` is
  true it skips a connection whose live state in Redis is `live` except once every 5 minutes (`DISCORD_POLL_EVERY_MS`). A bot
  whose feed is stopped, reconnecting or whose container is down (the key expires) is still polled every 30 seconds, so the
  poll never gets slower than today for a connection with no live feed. This replaces the changed repeat interval.
- 2026-12-31: PR 2 reads the state through a note the api keeps when a record is missing (`discord-gateway:missing:<connection id>`,
  one hour expiry), because a dead container leaves no record to carry a time.
- 2026-12-31: Review of PR 1 also added: a stopped bot is retried after 5 minutes; a reaction must come from a server of the
  bot's connections; one channel id watched by two organisations is stored for each; inserting a reply ignores a duplicate
  (the unique index from migration 0121 already exists).
