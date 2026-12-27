---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
---

# Spec: Send to Discord announcement channels

A connected Discord server's announcement channels are imported with its text channels and shown in the picker like any
other channel. Sending to one uses the same call as a text channel, so the sender does not change. A post is only posted,
not published to servers that follow the channel.

## Requirements
1. `syncDiscordChannels` imports channels of Discord type 0 (text) and type 5 (announcement), and no other type.
2. An imported announcement channel is stored as a normal `channels` row (`platform: 'discord'`, same `env`, audience and Space
   rules as a text channel). No new column and no label that tells it apart.
3. Re-syncing a server that already has the channel updates it in place (the existing `upsertChannel` match on `externalId`).
4. The Discord sender posts to an announcement channel with the same request as to a text channel (`POST /channels/{id}/messages`).
   It does not call Discord's publish endpoint.
5. Voice (2), category (4), stage (13), forum (15) and thread channels, and direct messages, are still not imported.
6. The count `imported` returned by the sync includes announcement channels.

## Design
One filter in `api/src/services/discord-connector.ts` changes from `type === 0` to membership of a named set of the two
supported types. A constant with a short name is used so the next supported type is a one-line change. Discord accepts a
normal message post to an announcement channel with the permissions the install already asks for (view channel, send
messages), so the worker sender needs no code change; a test proves it posts to the channel id it is given.

### Data
None. No migration.

### Interfaces
No route, schema, env var or queue change. The UI is unchanged: the channel appears in the existing picker.

### Role and route matrix
Not applicable. No route changes who may see or change anything.

## Policy check
| Policy | Result | Note |
|--------|--------|------|
| Consistent with SAAS_PRD.md (or the departure is stated) | pass | §5.8 line "lists all text channels" is updated to say text and announcement channels |
| Locked stack and accepted ADRs not contradicted, or a new ADR | pass | |
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per platform) | pass | no UI wording added; `env` handling unchanged |
| Layering: routes HTTP only, services logic, repositories queries | pass | change is in a service |
| Migrations have a working DOWN and replay on an empty database | n/a | |
| Tenant isolation: no query can return another org's rows | n/a | |
| Access: a role-by-route table names the role every changing route needs | n/a | |
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example | pass | none added |
| API contract change: api and web released together | n/a | response shape unchanged |
| CLAUDE.md, deploy docs and the PRD updated in this unit | pass | PRD §5.8 and its HTML |
| Decision made or changed (write the ADR now) | no | |

## Flagged concerns
- Not tried against a real Discord server. A bot that cannot view an announcement channel will not see it in the list, the same
  as a private text channel.
- A message posted to an announcement channel stays in that server until someone publishes it. Operators who expect followers
  to receive it will not get that. The intent defers publishing to a separate issue.

## Open questions resolved
- Publish to followers too? -> no, post only (owner, 2026-12-27).
- Mark announcement channels in the picker? -> no, show like any channel (owner, 2026-12-27).

## Out of scope
- Publishing a post to following servers.
- Voice, stage and forum channels, threads, categories, direct messages.
- Any change to the picker, to webhook mode, or to the shared Discord app.
