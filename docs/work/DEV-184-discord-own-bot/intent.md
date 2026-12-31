---
stage: intent
status: accepted
author: claude
created: 2026-12-31
branch: feat/dev-184-discord-own-bot
adr: none
implements: [0033, 0034]
external_refs: ["#855", "DEV-183 Discord channel types"]
---

# Intent: A customer connects their own Discord bot

## Problem
Every Discord server connects through the one shared ChannelOps bot, so partners see "ChannelOps" as the sender and the
ChannelOps team holds one token for every customer. Telegram bots and Slack apps already let a customer bring their own
(ADR 0033, 0034); Discord does not. The shared bot is also capped at 100 servers until Discord verifies it, and one
rotated or revoked token breaks every customer at once.

## Proposed outcome
- A customer can connect their own Discord bot: they create an application in the Discord developer portal, paste its bot
  token, and ChannelOps checks it, lists the servers it is in, and connects the one they choose.
- Messages then come from the customer's bot, with the name and picture they gave it in Discord, and the shared ChannelOps
  bot is not involved.
- Everything built in DEV-183 works the same through an own bot: pick channels, send (posts in forums and media), the
  confirmation reaction, replies, and "Bot has no access" marking.
- The shared bot stays the default, so a customer who does nothing sees no change.

## Affected users and systems
- Users: org admins who connect Discord; partners who see the bot's name and picture; the ChannelOps team, who stop
  being the single holder of every customer's token.
- Systems: api (`discord-connector`, `routes/connectors/discord.ts`: a connect route that verifies a pasted token and lists
  its servers), web (the Discord card in Settings, Integrations: a "Use your own bot" path with plain setup steps),
  worker (no change expected: it already reads the token from each connection's meta), `deploy/RUNBOOK.md`, PRD Discord rows.
  The token is stored encrypted in the connection's `meta`, as the shared one is today.
- Governing ADRs: 0033 (several bots and apps per platform, secrets encrypted in `meta`), 0034 (an own bot keeps its own
  name and picture; no organisation fallback), 0029 (no new plan gate).

## Constraints
- Plain language: "Use your own bot", "Bot token"; the setup steps say where to click in Discord.
- The bot's name and picture come from Discord; ChannelOps cannot set them per message in bot mode, so nothing in the look
  form should promise it.
- The customer must turn on Message Content Intent in the portal for replies to be read; the connect step should say so
  and, where Discord reports it, check it.
- A pasted token is a secret: never logged or returned by the api, encrypted with `encryptSecret`.
- No migration expected; no new plan, price or gate.

## Open questions
- [x] How does the customer add their bot to the server? Either ChannelOps builds the install link from their application id
  (they paste id and token), or they use the link from their own portal. Recommended: ChannelOps builds it, with the same
  permissions as the shared bot, so thread permissions are right. Owner: owner.
- [x] Which server? A bot can be in several. Recommended: list the servers the token is in and let the person choose one per
  connection (a second server is a second connection). Owner: owner.
- [x] What happens to existing shared-bot connections? Recommended: nothing; an owner may connect again with their own bot.
  Owner: owner.
- [x] Reading replies by polling every 30 seconds stays as it is; a live Gateway connection is a separate later unit. Confirm. Owner: owner.

## Acceptance
- With a throwaway application, an admin pastes the token, picks a test server, syncs channels, and an announcement arrives
  under the bot's own name; a reply is read back.
- A wrong or revoked token is refused with a plain sentence, and nothing is stored.
- The shared-bot path still works unchanged.
