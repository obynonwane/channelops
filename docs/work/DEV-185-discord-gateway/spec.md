---
stage: spec
status: accepted
intent: ./intent.md
author: claude
created: 2026-12-31
---

# Spec: Discord replies and confirmations arrive live

A small always-on process keeps a live connection to Discord for each bot (the shared one and each customer's own). A reply
or a reaction in a connected channel reaches ChannelOps within seconds. Polling stays as a slower safety net, so a dropped
connection loses nothing, and a connection that stays down is shown to operators in plain words.

## Requirements
1. A process `discord-gateway` runs from the worker image as its own container. It reads every active Discord connection
   with a stored bot token, groups them by token, and keeps one Gateway connection per token (one per shard when Discord
   asks for several). It does nothing when `DISCORD_GATEWAY_ENABLED` is not `true`.
2. It asks for the intents Guilds, Guild Messages, Guild Message Reactions and Message Content, sends the heartbeat,
   resumes after a drop, starts a fresh session when Discord says the session is invalid, and waits longer between each
   failed attempt, up to a cap.
3. A close that cannot be fixed by trying again (wrong token, intents not allowed) stops that bot, records why, and does
   not retry in a loop. All other closes reconnect.
4. A message sent by a person in a channel ChannelOps monitors is stored and sorted exactly as polling does today, through
   the same code, for text, announcement, voice and stage channels and for replies inside forum and media posts (stored
   against the forum channel). A message from a bot or with no text is ignored. A message already stored is not stored again.
5. When a person (not a bot) adds the confirmation reaction to a message ChannelOps sent, the pending confirmation of that
   message is marked acknowledged, as the polling job does. A reaction on a message that is not a pending confirmation is
   ignored.
6. Connections added, removed or given a new token are picked up within 60 seconds without a restart.
7. While `DISCORD_GATEWAY_ENABLED` is `true` the worker polls Discord channels every 5 minutes (`DISCORD_POLL_EVERY_MS`,
   default 300000); otherwise every 30 seconds, as today. The confirmation poll keeps its own schedule.
8. The process writes the state of each connection (live, reconnecting, stopped with a reason, and the time it last
   changed) to Redis with an expiry. The api adds `gateway: 'live' | 'down' | 'needs-intent'` to a Discord connection
   in the connections list only when the Gateway is switched on, and `down` only after 10 minutes without being live.
9. The Discord card shows, under a connection that is `down`: "Replies may take a few minutes to show. We are reconnecting."
   and under `needs-intent`: "Turn on Message Content Intent in the Discord developer portal so replies can be read."
   Nothing is shown otherwise.
10. Tokens are never logged or written to Redis; the process identifies a bot by a one-way hash of its token.
11. The process exits cleanly on SIGTERM, closing every connection first.
12. Docs: `deploy/RUNBOOK.md` Discord section (switch on, portal step, what "not live" means), the PRD Discord rows,
    `worker/.env.example` and `api/.env.example`, and the deploy compose files.

## Design
```
Discord Gateway  --events-->  discord-gateway process (worker image, own container)
                                 |-- reply  --> shared ingest (classify, store in monitored_messages)
                                 |-- reaction --> mark confirmation acknowledged
                                 `-- state  --> Redis (discord-gateway:<token hash>)  --> api --> web card note
worker job "discord-poll" (every 5 min when on) --> same shared ingest (safety net, catch-up)
```
- The reply-storing code in `worker/src/processors/discord-monitor.ts` (`storeMessages` and the classifier) moves to
  `worker/src/services/discord-ingest.ts` so polling and the Gateway share one copy. The mark-acknowledged code in
  `ack-poll.ts` is shared the same way.
- A message in a forum post arrives with the post's id as its channel. The process looks up the post's parent once through
  Discord's REST API and keeps it in memory, then stores the reply against the forum channel.
- Only channels with `monitor = true` are stored; the process keeps the monitored channel list in memory and refreshes it
  with the connection list.
- The client uses Node 22's built-in `WebSocket`; the Gateway address and shard count come from `GET /gateway/bot`.

### Data
No new table or column; no migration. Redis keys `discord-gateway:state:<token hash>`, JSON `{state, reason?, since}`, expiry
120 seconds, refreshed every 30 seconds while the process runs.

### Interfaces
- Environment: `DISCORD_GATEWAY_ENABLED` (worker, api, gateway process), `DISCORD_POLL_EVERY_MS` (worker). Both go in the
  `.env.example` files of the apps that read them.
- api: `GET /api/connectors/discord/connections` (existing) adds `gateway` per connection, read from Redis; no other route
  changes, no request body changes. Additive, so api and web may deploy in either order.
- Deploy: a `discord-gateway` service in `deploy/docker-compose.yml` and `deploy/docker-compose.cloud.yml`, the worker image
  with `command: node dist/discord-gateway.js`, `mem_limit: 256m`, restart on failure, no ports.

### Role and route matrix
The one existing route only gains a field; it keeps its role rule (org admin and above, as today). Nothing new to prove.

## Policy check
+-----------------------------------------------------------------------------------+--------+-------------------------+
| Policy                                                                            | Result | Note                    |
+===================================================================================+========+=========================+
| Consistent with SAAS_PRD.md (or the departure is stated)                          | pass   | Discord rows get        |
|                                                                                   |        | updated                 |
+-----------------------------------------------------------------------------------+--------+-------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR                     | pass   | ADR 0042; 0001 and 0033 |
|                                                                                   |        | hold                    |
+-----------------------------------------------------------------------------------+--------+-------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per      | pass   | notes are plain words   |
| platform)                                                                         |        |                         |
+-----------------------------------------------------------------------------------+--------+-------------------------+
| Layering: routes HTTP only, services logic, repositories queries                  | pass   | Redis read in an api    |
|                                                                                   |        | service                 |
+-----------------------------------------------------------------------------------+--------+-------------------------+
| Migrations have a working DOWN and replay on an empty database                    | n/a    | no migration            |
+-----------------------------------------------------------------------------------+--------+-------------------------+
| Tenant isolation: no query can return another org's rows                          | pass   | api filters by org as   |
|                                                                                   |        | today                   |
+-----------------------------------------------------------------------------------+--------+-------------------------+
| Access: a role-by-route table names the role every changing route needs           | n/a    | no changing route       |
+-----------------------------------------------------------------------------------+--------+-------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example   | pass   | token hash only         |
+-----------------------------------------------------------------------------------+--------+-------------------------+
| API contract change: api and web released together                                | pass   | additive field          |
+-----------------------------------------------------------------------------------+--------+-------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                           | pass   | requirement 12          |
+-----------------------------------------------------------------------------------+--------+-------------------------+
| Decision made or changed (write the ADR now)                                      | yes    | ADR 0042, Proposed      |
+-----------------------------------------------------------------------------------+--------+-------------------------+

## Flagged concerns
None. One to know: the shared bot needs Discord's Message Content approval at 100 servers; that is the owner's step and
unrelated to the code.

## Open questions resolved
- Where does the live client run? -> A separate container from the worker image (ADR 0042).
- Do the polls stay? -> Yes, every 5 minutes while the Gateway is on.
- Is a "not live" notice shown? -> Yes, a small note on the connection, only after 10 minutes down.
- Do older messages count? -> Yes, polling catches up on reactions and replies, and the duplicate check keeps both paths safe.

## Out of scope
- Slash commands, interactions, and any Discord feature that is not reading replies and reactions.
- Direct messages to the bot.
- Moving other platforms to live feeds.
- Switching polling off completely.
