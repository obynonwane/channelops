---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-27
branch: feat/dev-169-discord-announcement-channels
adr: none
implements: []
external_refs: ["#719", "SAAS_PRD.md §5.8"]
---

# Intent: Send to Discord announcement channels

## Problem
When a Discord server is connected, ChannelOps lists only ordinary text channels. A server's announcement channel (the one
other servers can follow) is skipped, so an operator cannot pick it as a destination. That is a likely home for partner
news. It was found by reading the sync code (`syncDiscordChannels`), not yet tried against a real server.

## Proposed outcome
- After a Discord server is connected or synced, its announcement channels appear in the channel picker next to its text
  channels, looking the same.
- A message sent to one is posted there with the permissions the bot already asks for.
- Nothing changes for text channels, and voice, stage and forum channels, threads, categories and direct messages stay out.

## Affected users and systems
- Users: operators and admins who send to Discord.
- Systems: api (`api/src/services/discord-connector.ts`, its test), worker (`worker/src/senders/discord.ts`, its test),
  SAAS_PRD.md §5.8. No migration, no new env var expected.
- Governing ADRs: 0032 (a live channel needs an audience), 0033 and 0034 (bots and apps).

## Constraints
- Plain language in the UI: no word like "type 5" shown to people.
- Webhook mode (send-only) is untouched.
- Lint and duplicate ceilings do not rise.

## Open questions
- [x] (owner, 2026-12-27: accepted, post only) Should a post to an announcement channel also be "published" so servers following it receive it? Discord needs a
  second call for this, and it can only be done a limited number of times per hour. Owner: Obinna. Recommendation: not in
  this unit; post only, and open a separate issue if wanted.
- [x] (owner, 2026-12-27: accepted, show like any channel) Should the picker mark announcement channels (for example a small "Announcement" tag), or show them like any other
  channel? Owner: Obinna. Recommendation: show them like any other channel.

## Acceptance
- A connected server with an announcement channel lists it after sync, and a test send to it succeeds.
- Tests in `discord-connector.test.ts` and `discord-sender.test.ts` cover the new channel kind and the old behaviour.
