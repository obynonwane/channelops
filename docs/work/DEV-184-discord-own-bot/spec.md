---
stage: spec
status: accepted
intent: ./intent.md
author: claude
created: 2026-12-31
---

# Spec: A customer connects their own Discord bot

An admin opens "Use your own bot" on the Discord card, pastes the bot token from their own Discord application, and ChannelOps
checks it and lists the servers the bot is in. They choose a server and connect it. From then on every send, reply and
confirmation for that server goes through their bot, so partners see its name and picture. The shared ChannelOps bot is
unchanged and stays the default.

## Requirements
1. `POST /api/connectors/discord/own-bot/check` takes `{ token }` and asks Discord who the bot is (`GET /users/@me`) and which
   servers it is in (`GET /users/@me/guilds`). It answers `{ bot: { id, name }, servers: [{ id, name }], installUrl,
   messageContentIntent }` and stores nothing. A token Discord refuses answers 400 "Discord did not accept that bot token.
   Copy it again from the Bot tab of your application."
2. `installUrl` is Discord's authorise link for that bot (`client_id` = the bot's id, the same permissions as the shared bot,
   scope `bot applications.commands`, no redirect), so the customer can add the bot to a server and check again.
3. `messageContentIntent` is true or false from the application's flags (`GET /applications/@me`), or null when Discord
   does not say. False or null does not block; the screen says replies are read only when it is on.
4. `POST /api/connectors/discord/own-bot/connect` takes `{ token, guildId, spaceId? }`, checks again, refuses a server the bot
   is not in ("Your bot is not in that server yet. Add it, then check again."), and probes the server's channels: a 403 answers
   "Your bot cannot see the channels of that server. Give it the View Channels permission."
5. A successful connect saves a `platform_connections` row (platform `discord`, name = the server's name, status `active`)
   with `meta` = `{ guildId, guildName, token (encrypted), mode: 'bot', own: true, botId, botName }`, remembers the home
   Space as the shared install does, and answers `{ connectionId }`. If the organisation already has a bot connection for the
   same server, that row gets the new token and bot instead of a second row.
6. Everything that reads a Discord connection's token (sync, channel list, send, reply watcher, confirmation check, bot-access
   marking) uses the token in that connection's `meta`. An own-bot connection works with `DISCORD_CLIENT_ID`,
   `DISCORD_CLIENT_SECRET` and `DISCORD_BOT_TOKEN` unset.
7. A pasted token is never returned by any route, never logged, and encrypted with `encryptSecret`.
8. Both routes need an org admin (`requireConnectorAdmin`), as the shared install does.
9. Web: the Discord card gets "Use your own bot" next to Connect. It opens a dialog with the steps (create an application, copy
   the bot token from the Bot tab, turn on Message Content Intent), a field for the token, "Check bot", the bot's name, the
   Message Content Intent notice, a server picker (or the add link and "Check again" when the list is empty) and "Connect
   server". After connecting, the channel picker opens for the new connection.
10. A connection with `own: true` shows "Your bot: NAME" under its server name. **Reconnect** on such a connection opens the same
    dialog instead of the shared install.
11. No change to the shared-bot install, its 503 guard or its permission integer.

## Design
```
paste token -> POST own-bot/check -> bot + servers + install link
choose server -> POST own-bot/connect -> connection (meta.own) -> channel picker (DEV-183)
```
- `api/src/services/discord-own-bot.ts` (new): `checkOwnBot(token)` and `connectOwnBot(db, orgId, input)`; shares the Discord request
  helper and permission integer with `discord-connector.ts` (the integer moves to one exported constant).
- `api/src/routes/connectors/discord.ts`: the two routes, Zod bodies, error mapping.
- `web/src/components/DiscordOwnBotModal.tsx` (new), the Discord card in `settings/integrations/page.tsx`, `ChannelStatus.tsx`
  (Reconnect for an own bot), `web/src/lib/api.ts`.
- Worker: no change expected; requirement 6 is proved by a test that sends and polls with only `meta.token`.
- `publicConnection` (`api/src/lib/public-connection.ts`) already hides `meta`; it gains `ownBot: { name } | null` and nothing else.

### Data
No migration. New keys in `platform_connections.meta`: `own` (boolean), `botId`, `botName` (strings). Env: none new.

### Interfaces
- `POST /api/connectors/discord/own-bot/check` body `{ token: string (min 20, max 200) }`.
- `POST /api/connectors/discord/own-bot/connect` body `{ token, guildId: string, spaceId?: uuid }`.
- Errors are plain English with 400 (bad token, bot not in server, no channel access) and 403 (not an admin).
- Wording: "Use your own bot", "Bot token", "Check bot", "Your bot: NAME", "Connect server".

### Role and route matrix
| Route | Needs | No membership | Viewer | Drafter | Operator | Space Admin | Org Admin |
| --- | --- | --- | --- | --- | --- | --- | --- |
| POST own-bot/check (new) | admin | 404 | refused | refused | refused | refused | allowed |
| POST own-bot/connect (new) | admin | 404 | refused | refused | refused | refused | allowed |

Both use `orgContext` and `requireConnectorAdmin`, like `GET /install`. They go in `role-route-matrix-connectors.test.ts`;
the success path is proved against a faked Discord.

## Policy check
+------------------------------------------------------------------------+--------+------------------------------------+
| Policy                                                                 | Result | Note                               |
+========================================================================+========+====================================+
| Consistent with SAAS_PRD.md (or the departure is stated)               | pass   | extends the Discord connector      |
|                                                                        |        | (DEV-169)                          |
+------------------------------------------------------------------------+--------+------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR          | pass   | ADR 0033 and 0034 are carried out, |
|                                                                        |        | not changed                        |
+------------------------------------------------------------------------+--------+------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one       | pass   | plain wording; one Discord variant |
| variant per platform)                                                  |        |                                    |
+------------------------------------------------------------------------+--------+------------------------------------+
| Layering: routes HTTP only, services logic, repositories queries       | pass   | checking and connecting are in the |
|                                                                        |        | service                            |
+------------------------------------------------------------------------+--------+------------------------------------+
| Migrations have a working DOWN and replay on an empty database         | n/a    | no migration                       |
+------------------------------------------------------------------------+--------+------------------------------------+
| Tenant isolation: no query can return another org's rows               | pass   | the connection is saved and read   |
|                                                                        |        | with the caller's orgId            |
+------------------------------------------------------------------------+--------+------------------------------------+
| Access: a role-by-route table names the role every changing route      | pass   | table above                        |
| needs                                                                  |        |                                    |
+------------------------------------------------------------------------+--------+------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in     | pass   | a pasted token is encrypted, never |
| .env.example                                                           |        | returned or logged; no new         |
|                                                                        |        | variable                           |
+------------------------------------------------------------------------+--------+------------------------------------+
| API contract change: api and web released together                     | pass   | two new routes the web needs;      |
|                                                                        |        | release together                   |
+------------------------------------------------------------------------+--------+------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                | pass   | RUNBOOK Discord section; PRD       |
|                                                                        |        | Discord rows                       |
+------------------------------------------------------------------------+--------+------------------------------------+
| Decision made or changed (write the ADR now)                           | no     | carries out ADR 0033 and 0034      |
+------------------------------------------------------------------------+--------+------------------------------------+

## Flagged concerns
- A customer's bot token is as sensitive as a Slack token; it is encrypted at rest like the shared one, but ChannelOps now holds
  one per customer. Rotating it means pasting it again (requirement 5 updates the row).
- Discord shows the bot's name and picture from the developer portal. ChannelOps cannot change them, so the look form must not
  promise it for Discord (ADR 0034 already treats an own bot this way).
- Message Content Intent needs Discord's approval for bots in 100 or more servers; a customer's own bot is small, so this
  rarely applies.

## Open questions resolved
- How does the customer add the bot? -> ChannelOps shows the install link built from the bot's id (requirement 2).
- Which server? -> the person chooses from the servers the bot is in; one connection per server (requirement 4, 5).
- Existing shared-bot connections? -> unchanged (requirement 11); reconnecting the same server with an own bot updates that row.
- Polling or Gateway? -> polling stays; Gateway is a later unit.

## Out of scope
- A live Gateway connection.
- Changing the bot's name or picture from ChannelOps.
- Moving existing connections to an own bot automatically.
- Slash commands, buttons or announcement-channel following.
- A second server on one token as a single connection (each server is its own connection).
