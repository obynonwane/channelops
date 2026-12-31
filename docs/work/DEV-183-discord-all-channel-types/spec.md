---
stage: spec
status: accepted
intent: ./intent.md
author: claude
created: 2026-12-31
---

# Spec: Discord imports and sends to every channel type, and the owner picks what to leave out

Syncing a Discord server shows every channel that can receive a post (text, announcement, voice, stage, forum and media) as a
checklist, all ticked. The owner unticks what they do not want; those channels are not connected and are not offered again
as new. An announcement is sent to each connected channel (as a post in a forum or media channel), and replies and
confirmations come back from all of them. It ships in three PRs, in the order the intent set.

## Requirements
1. A Discord channel of type 0 (text), 2 (voice), 5 (announcement), 13 (stage), 15 (forum) or 16 (media) is importable. Types 4 (category), 14 (directory) and thread types are never listed.
2. `GET /api/connectors/discord/connections/:id/channels` lists the importable channels of the connection's server, each with `id`, `name`, `kind` (`text`, `voice`, `announcement`, `stage`, `forum`, `media`), `connected` (already a ChannelOps channel) and `leftOut` (the owner declined it earlier).
3. `POST /api/connectors/discord/connections/:id/sync` takes `channelIds` (the ticked channels). Only those are imported. Importable channels not in `channelIds`, and not already connected, are saved as left out on the connection. A channel that is in `channelIds` is no longer left out. Without `channelIds` the old behaviour holds (all importable channels not left out), so an older web release still works.
4. A channel id that is not in the server's importable list is ignored, never imported.
5. The checklist (web) shows the type of each channel in plain words, has every new channel ticked, left-out channels unticked, and already-connected channels ticked and not changeable. It has "Select all" and "Select none". The button reads "Connect N channels" and is off at zero.
6. A bot install asks for Create Public Threads and Send Messages in Threads as well as today's permissions. A server connected earlier keeps working for text, voice, stage and announcement channels, and says in plain words that forum and media posts need the server to be connected again.
7. Sending to a text, announcement, voice or stage channel posts the embed as a message, as today.
8. Sending to a forum or media channel creates a post: its title is the announcement title, else the first line of the text, cut to 100 characters; its first message is the embed. The stored message id is the post's id, which Discord also uses as the id of its first message.
9. The confirmation reaction and its check use the post's id as the channel id for a forum or media message, and the channel's own id for every other type.
10. A forum that requires a tag, or a bot that lacks the thread permissions, fails that delivery with a plain message naming the cause. It does not retry as a plain message.
11. The reply watcher reads voice and stage chat like a text channel. For a forum or media channel it reads the replies in each active post (a post with a message in the last 7 days, at most 25 posts per channel per poll, newest first), and stores each reply against the forum channel.
12. Every call to Discord stays inside its rate limits: a 429 is waited out for the time Discord asks and the poll continues with the next channel.

## Design
```
sync dialog -> GET .../channels            (api asks Discord: GET /guilds/{id}/channels)
            -> POST .../sync {channelIds}  (api imports the ticked ones, saves the rest as left out)
send        -> worker asks Discord the channel type -> message  or  POST /channels/{id}/threads
watch       -> worker polls channels (messages) and forum posts (active threads, then each post's messages)
```

- `api/src/services/discord-connector.ts`: `listDiscordChannels` (calls Discord, maps types to kinds, marks `connected` and `leftOut`), and `syncDiscordChannels` takes `channelIds`.
- The sync route reads the connection's meta through a validated shape (Zod) instead of `Record<string, string>`, because `leftOut` is a list.
- `worker/src/senders/discord.ts`: `sendDiscordMessage` finds the channel type first (one `GET /channels/{id}`), then posts a message or a forum post.
- `worker/src/processors/discord-monitor.ts` and the ack poll use the post id for forum and media messages (requirement 9).
- `web/src/components/DiscordSyncModal.tsx` becomes the checklist, using the new list route.

### Data
No migration. `platform_connections.meta.leftOut` is a list of Discord channel ids (strings). Discord reports a channel's type when asked, so the `channels` table needs no new column. Env: none new. The install permission integer changes from 68672 to 309237713984 (adds bits 1<<35 and 1<<38).

### Interfaces
- `GET /api/connectors/discord/connections/:id/channels` answers `{ channels: [{ id, name, kind, connected, leftOut }] }`, in Discord's order, at most 500 (Discord's own limit for a server), so it is not paged (ADR 0030 targets lists that can grow).
- `POST .../sync` body: `{ env, audiences, spaceId?, channelIds?: string[] }`; answers `{ imported, leftOut }`.
- Web wording: "Choose the channels to connect", kinds "Text", "Announcement", "Voice", "Stage", "Forum", "Media", "Already connected", "Left out earlier". Error: "Forum posts need the ChannelOps bot to have permission to create posts. Connect this server again to grant it."
- RUNBOOK (Discord section): the thread permissions, and that private channels appear only when the bot can see them.

### Role and route matrix
| Route | Needs | No membership | Viewer | Drafter | Operator | Space Admin | Org Admin |
| --- | --- | --- | --- | --- | --- | --- | --- |
| GET connections/:id/channels (new) | sender | 404 | refused | refused | allowed | allowed | allowed |
| POST connections/:id/sync | sender | 404 | refused | refused | allowed | allowed | allowed |

The new route uses `orgContext` and `requireSender`, as the sync route does. It goes in `role-route-matrix*.test.ts`.

## Policy check
+-------------------------------------------------------------------------+--------+-----------------------------------+
| Policy                                                                  | Result | Note                              |
+=========================================================================+========+===================================+
| Consistent with SAAS_PRD.md (or the departure is stated)                | pass   | extends the Discord connector     |
|                                                                         |        | (DEV-169)                         |
+-------------------------------------------------------------------------+--------+-----------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR           | pass   | ADR 0033 and 0034 unchanged       |
+-------------------------------------------------------------------------+--------+-----------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one        | pass   | one Discord variant renders to    |
| variant per platform)                                                   |        | every channel                     |
+-------------------------------------------------------------------------+--------+-----------------------------------+
| Layering: routes HTTP only, services logic, repositories queries        | pass   | listing and sync stay in the      |
|                                                                         |        | service                           |
+-------------------------------------------------------------------------+--------+-----------------------------------+
| Migrations have a working DOWN and replay on an empty database          | n/a    | no migration                      |
+-------------------------------------------------------------------------+--------+-----------------------------------+
| Tenant isolation: no query can return another org's rows                | pass   | the connection is loaded with the |
|                                                                         |        | caller's orgId                    |
+-------------------------------------------------------------------------+--------+-----------------------------------+
| Access: a role-by-route table names the role every changing route needs | pass   | table above                       |
+-------------------------------------------------------------------------+--------+-----------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in      | pass   | the bot token stays encrypted; no |
| .env.example                                                            |        | new variable                      |
+-------------------------------------------------------------------------+--------+-----------------------------------+
| API contract change: api and web released together                      | pass   | optional `channelIds` keeps the   |
|                                                                         |        | old web working                   |
+-------------------------------------------------------------------------+--------+-----------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                 | pass   | RUNBOOK Discord section; PRD      |
|                                                                         |        | channel section                   |
+-------------------------------------------------------------------------+--------+-----------------------------------+
| Decision made or changed (write the ADR now)                            | no     | an extension, not a new           |
|                                                                         |        | architecture                      |
+-------------------------------------------------------------------------+--------+-----------------------------------+

## Flagged concerns
- A forum can require a tag on every post. We cannot guess one, so such a forum fails with a plain message (requirement 10). Choosing a default tag per forum is a later feature.
- Watching many forum posts is more Discord calls. The 25-post and 7-day limits bound it; if a large server needs more, that is a later change.
- A server connected before PR 2 must be connected again for forum and media sending (requirement 6).

## Open questions resolved
- Remember left-out channels? -> yes, in `meta.leftOut`.
- Forum post title? -> the announcement title, else the first line, cut to 100 characters.
- Order of delivery? -> three PRs: (1) list, pick and import; (2) send to every type; (3) watch replies in every type.

## Out of scope
- Threads inside text channels; categories and directory channels.
- Webhook-mode connections (one fixed channel).
- Editing the left-out list after import (a connected channel is removed from the channel list as today).
- Choosing a forum tag, or a per-forum default.
