---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: claude
created: 2026-12-31
branch: feat/dev-183-discord-all-channel-types
---

# Plan: Discord imports and sends to every channel type

This ships in three pull requests. The first lets the owner see every Discord channel in a checklist and choose which to
connect. The second makes announcements reach voice, stage, forum and media channels (a new post in a forum). The third
brings replies back from all of them. Each PR can be released and tried on its own, and a server connected earlier works for
what it did before until it is connected again.

## Execution detail

### Files that change
- `api/src/services/discord-connector.ts` (modified): `listDiscordChannels`; `syncDiscordChannels` takes the ticked ids and saves the rest as left out; the permission integer; a Zod shape for the connection's meta.
- `api/src/routes/connectors/discord.ts` (modified): the new `GET .../connections/:id/channels`; `channelIds` on the sync body.
- `api/src/__tests__/discord-connector.test.ts` (modified) and `api/src/__tests__/discord-channel-picker.test.ts` (new): kinds, left-out memory, ignored ids, old behaviour without `channelIds`.
- `api/src/__tests__/role-route-matrix-connectors.test.ts` (modified): the new route's rows.
- `web/src/lib/api.ts` (modified): `connectors.discord.channels` and `sync` with `channelIds`.
- `web/src/components/DiscordSyncModal.tsx` (modified) and `web/src/__tests__/discord-sync-modal.test.tsx` (modified): the checklist.
- `worker/src/senders/discord.ts` (modified) and `worker/src/__tests__/discord-sender.test.ts` (modified): channel type lookup; forum and media posts; plain failure messages.
- `worker/src/processors/discord-monitor.ts`, the ack poll and their tests (modified): voice, stage and forum replies; the post id for forum confirmations.
- `deploy/RUNBOOK.md`, `SAAS_PRD.md` (and the generated `SAAS_PRD.html`) (modified): the Discord section and the channel text.

### Order of work
PR 1: list, pick and import (api and web, released together).
1. Write the failing api tests: the list route's kinds, `connected` and `leftOut`; sync with `channelIds` imports only those and saves the rest as left out; a foreign id is ignored; no `channelIds` keeps the old result. Verify: `cd api && npx vitest run src/__tests__/discord-channel-picker.test.ts` fails on main (throwaway local Postgres).
2. Add `listDiscordChannels`, the meta shape, the new route and the `channelIds` handling; add the permission bits. Verify: the same tests pass; `npm run typecheck && npm run lint` (ceiling 92).
3. Add the route to the role matrix and run it. Verify: `npx vitest run src/__tests__/role-route-matrix-connectors.test.ts`.
4. Write the failing web test for the checklist (kinds in words, all new ticked, left-out unticked, connected locked, select all and none, "Connect N channels" off at zero). Verify it fails on main.
5. Build the checklist in `DiscordSyncModal` and pass `channelIds` through `connectors.discord.sync`. Verify: web tests, typecheck, lint (ceiling 204), duplicates.
6. Check in a real browser against a local api with Discord calls stubbed by a local fake. Verify: open Integrations, Sync, tick and untick, sync twice.
7. Update the RUNBOOK Discord section. Verify: `python3 tools/docs/grid-tables.py --check deploy/RUNBOOK.md`.

PR 2: send to every type (worker).
8. Failing sender tests: message for text, announcement, voice and stage; a post for forum and media with the title rules; the 100-character cut; a tag-required forum and a missing permission give the plain messages; the ack reaction uses the post id for forum and media. Verify they fail on main.
9. Implement the type lookup and the post; use the post id in the ack check. Verify: `cd worker && npm test && npm run typecheck && npm run lint` (ceiling 60).
10. Try a real send on the test server (forum, voice, stage). Verify in Discord.

PR 3: replies from every type (worker).
11. Failing monitor tests: voice and stage like text; a forum's active posts, the 7-day and 25-post limits; replies stored against the forum channel; a 429 is waited out. Verify they fail on main.
12. Implement; verify the worker suite and, on the test server, a reply in a forum post, a voice chat and a stage chat shows in ChannelOps.

### Pull requests
- PR 1: steps 1 to 7. Gate: api and web checks, `/code-review`, browser check, role matrix green.
- PR 2: steps 8 to 10. Gate: worker checks, review, a real send to each type.
- PR 3: steps 11 and 12. Gate: worker checks, review, a real reply from each type.
- The plan's status goes to `done` in the last commit of PR 3.

### Risks and mitigations
- Discord's rate limits with many more channels polled -> a 429 is waited out and the poll goes on; forum posts are capped at 25 per channel per poll.
- A forum that needs a tag cannot be posted to -> a plain failure naming the cause; a default tag is later work.
- A server connected before PR 2 lacks the thread permissions -> text, voice and stage still work; forum and media say to connect the server again.
- The old web release calling the new sync -> `channelIds` is optional, so the old behaviour holds.
- Discord's channel kinds drift (new types) -> unknown types are not listed.

### Proof
- Tests: requirements 1 to 4 by the api tests (step 1); 5 by the web test (step 4); 6 by the permission test; 7 to 10 by the sender tests (step 8); 11 and 12 by the monitor tests (step 11).
- Manual: on the test server with a text, voice, stage, forum and media channel: all five listed; one unticked and left out, and not offered again as new; an announcement lands in each connected one; a reply in each shows in ChannelOps.

## Deviations log

- PR 2: the confirmation check (requirement 9) needs no stored kind. `pollDiscordReactions` asks with the channel id and, when Discord answers not found, asks again with the message id as the channel id (a forum or media post is its own channel). The worker lint ceiling goes from 60 to 59 because the sender was split into smaller functions.
- PR 3: voice and stage chat needed no change (same messages endpoint as text). Forum and media posts are found through `GET /guilds/{id}/threads/active`, so only active posts are read, and a post's replies are read newest-first and skipped when already stored, since the single per-channel cursor cannot follow several posts. The channel kind is read once per process. The worker lint ceiling goes from 59 to 57 because the watcher was split into smaller functions.
