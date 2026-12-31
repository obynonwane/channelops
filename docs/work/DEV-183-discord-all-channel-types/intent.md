---
stage: intent
status: accepted
author: claude
created: 2026-12-31
branch: feat/dev-183-discord-all-channel-types
adr: none
implements: []
external_refs: ["DEV-169 Discord connector"]
---

# Intent: Discord imports and sends to every channel type, and the owner picks what to leave out

## Problem
Connecting a Discord server imports only text and announcement channels. Voice, stage, forum and media channels are silently
skipped, so the owner cannot send to them or see replies there, and nothing says why. The server owner also has no way to say
"not this one": every importable channel is added.

## Proposed outcome
- Syncing a server lists every channel that can receive a post: text, announcement, voice, stage, forum and media.
- Before importing, the owner sees the list with every channel ticked and can untick any. Unticked channels are not
  connected, and stay unticked the next time they sync.
- An announcement reaches all of them. In a forum or media channel it appears as a new post (the announcement title is the post title).
- Replies in each of them come back as partner replies, and a reaction confirms, as in text channels.

## Affected users and systems
- Users: org admins and operators who connect and send; the server owner who decides what is connected; partners reading and replying in Discord.
- Systems: api (`discord-connector` sync, a new list-channels route, the connection's saved exclusions in its meta), web
  (`DiscordSyncModal` becomes a checklist), worker (`senders/discord.ts`, `processors/discord-monitor.ts`), the Discord install
  permissions in `buildDiscordInstallUrl`, `deploy/RUNBOOK.md`. No table change: Discord reports a channel's type when asked, and exclusions are kept in `platform_connections.meta`.
- Governing ADRs: 0033 and 0034 (bots and apps), 0030 (paged lists), 0028 (Space rows).

## Constraints
- Plain language in the UI: "Choose the channels to connect", not channel type numbers; show the type as "Voice", "Forum".
- Forum and media channels need the bot to create posts; the install permissions must add Create Public Threads and Send Messages in Threads, so a server connected earlier must be connected again to grant them.
- Discord's rate limits apply to polling many more channels; the 30-second poll must stay inside them.
- Threads inside text channels, and categories and directories (not postable), stay out of scope.

## Open questions
- [x] Remember left-out channels? Recommended: yes, in the connection's meta, so a later sync does not re-offer them as new. Owner: owner.
- [x] Forum post title: the announcement title, else its first line. Recommended; confirm. Owner: owner.
- [x] Order of delivery: three PRs (1 list, pick and import; 2 send to voice, stage, forum and media; 3 watch replies in them). Confirm. Owner: owner.

## Acceptance
- A test server with a text, voice, stage, forum and media channel: the picker shows all five, an unticked one is not connected, and a second sync does not bring it back.
- A test announcement lands in each connected channel (a post in the forum and media ones), and a reply in each shows in ChannelOps.
