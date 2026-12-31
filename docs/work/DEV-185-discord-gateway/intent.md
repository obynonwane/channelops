---
stage: intent
status: accepted
author: claude
created: 2026-12-31
branch: feat/dev-185-discord-gateway
adr: none
implements: [0033, 0034]
external_refs: ["DEV-183 Discord channel types", "DEV-184 Discord own bot"]
---

# Intent: Discord replies and confirmations arrive live

## Problem
ChannelOps reads Discord replies and confirmation reactions by asking Discord every 30 seconds, channel by channel. A
reply can take up to 30 seconds to appear, and every check is a request that counts against Discord's rate limits, which
grows with the number of connected channels. Operators watching a send see Discord lag behind Slack and Telegram.

## Proposed outcome
- A reply or confirmation reaction in a connected Discord channel appears in ChannelOps within a few seconds, not up to 30.
- It works for the shared ChannelOps bot and for a customer's own bot (DEV-184), for every channel type from DEV-183
  (text, announcement, voice, stage, forum posts, media).
- If the live connection drops, nothing is lost: it reconnects and catches up, and the existing polling remains as the
  safety net so no reply is missed.
- Operators can tell when a Discord connection is not live, in plain words.

## Affected users and systems
- Users: operators and org admins watching replies and confirmations; partners notice nothing.
- Systems: worker (a long-running Gateway client next to the job queues; today it only runs short jobs), api (health of the
  live connection, if shown), `deploy/` (a process kept running and watched on a 2 GB server), `.env.example` files,
  `deploy/RUNBOOK.md` Discord section, PRD Discord rows. No new table expected.
- Governing ADRs: 0033 and 0034 (a connection's own bot token lives encrypted in its `meta`), 0001 (one AWS server, Docker).

## Constraints
- The server has about 2 GB of memory: the live client must stay small, and one connection per bot, not per channel.
- Discord requires a heartbeat, resume after a drop, and one connection (shard) per 2,500 servers per bot; the shared bot
  needs Discord's Message Content approval at 100 servers, an own bot does not.
- Tokens are never logged; own-bot tokens are decrypted only inside the worker.
- The Message Content switch in the Discord developer portal is the owner's step; code asks for the intents.
- Deploys, tags and server changes stay the owner's.
- Plain language in any UI text; no new plan or gate.

## Open questions
- [x] Where does the live client run: inside the existing worker process, or as a separate container? Recommended: a
  separate small process from the worker image, so a crash or restart of job processing never drops the connection and
  the reverse. Owner: owner.
- [x] Do the 30-second polls stay as a safety net at a slower rhythm (for example every 5 minutes), or go entirely once the
  live feed is trusted? Recommended: keep them slower for now. Owner: owner.
- [x] Is a "Not live" notice shown in the app, or only in the runbook and an alert? Recommended: a small note on the
  Discord connection only when it has been down for a while. Owner: owner.
- [x] Do reactions on a message that was sent before this ships still count? Recommended: yes, through the same polling
  catch-up. Owner: owner.

## Acceptance
- With a test server, a reply and a confirmation reaction show in ChannelOps within a few seconds, with polling switched off.
- Killing the connection and restoring it loses no reply sent in between.
