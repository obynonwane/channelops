# 0042. Discord replies and reactions arrive over a Gateway connection kept by its own small process

- Status: Accepted
- Date: 2026-12-31
- Issue: #860

## Context
Replies and confirmation reactions in Discord are read by polling every 30 seconds. That is slow for operators and spends Discord
rate limit on every channel. Discord's live feed is a WebSocket (the Gateway) that must stay open, send a heartbeat, resume after a
drop, and use one connection per 2,500 servers for each bot. Our worker only runs short queue jobs and is restarted on every deploy.

## Decision
- A new small process, `discord-gateway`, runs from the worker image with its own entry point and its own container. It holds one
  Gateway connection for each distinct bot token (the shared bot, and each customer's own bot), using the runtime's built-in
  WebSocket, with no new dependency.
- It stores replies exactly as the polling job does, through shared code, and marks a confirmation when a person reacts to a sent
  message. Both paths skip a message already stored, so running both is safe.
- Polling stays as the safety net but runs every 5 minutes while the Gateway is switched on (`DISCORD_GATEWAY_ENABLED`), and every
  30 seconds when it is off.
- The process writes the state of each connection to Redis; the api shows a plain "not live" note only after a connection has been
  down for a while.

## Consequences
- One more container to run and watch on a 2 GB server (limit 256 MB), and one more thing to deploy.
- A deploy restarts it and drops the connection for a few seconds; polling covers the gap.
- Replies and confirmations show within seconds. A customer's own bot needs no Discord approval; the shared bot needs Message
  Content approval from Discord at 100 servers.
- The worker no longer needs to be touched to change the live feed, and a job crash does not drop it.

## Alternatives considered
- **Inside the worker process:** rejected: every worker restart or long job would drop the connection, and a Gateway fault could stall
  queues.
- **Keep polling and only shorten the interval:** rejected: more requests against Discord's rate limit for every connected channel,
  and still not live.
- **A third-party Gateway library:** rejected: Node 22 has a built-in WebSocket, and the protocol part we need is small.

## Later changes
- 2026-12-31: Polling is not slowed for everyone while the Gateway is switched on. The poll skips a connection only while its
  live state is `live`, except once every 5 minutes; every other connection is still polled every 30 seconds.
- 2027-01-01: The same process also answers button presses (`INTERACTION_CREATE`) for the Confirm button on a Discord announcement
  (issue #868). No new process or setting: the button is attached only while `DISCORD_GATEWAY_ENABLED` is true.
