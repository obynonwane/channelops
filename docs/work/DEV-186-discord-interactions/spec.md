---
stage: spec
status: accepted
intent: ./intent.md
author: claude
created: 2027-01-01
---

# Spec: Confirm a Discord announcement with a button

A Discord announcement that asks for confirmation carries a **Confirm** button when the live Discord connection (ADR 0042) is
switched on. A person presses it, sees a private "Thanks, you are confirmed", and ChannelOps records who pressed. The first
press marks the channel confirmed, as the ✅ reaction does today, and the operator sees the names on the announcement page.

## Requirements
1. When the worker sends a Discord announcement through a bot (not a webhook), the announcement asks for confirmation, the
   recipient has a confirmation token, and `DISCORD_GATEWAY_ENABLED` is `true`, the message carries one button labelled
   "Confirm". Its `custom_id` is `confirm:<ack token>`. In every other case the message is sent exactly as today.
2. The button is attached for text, announcement, voice and stage channels and for forum and media posts (inside the post's
   first message), with and without attachments.
3. The ✅ reaction is still added by the bot and still confirms, and the message text keeps its "Confirm: <link>" line.
4. When a person presses the button, the Gateway process receives `INTERACTION_CREATE` (type 3, button) and answers Discord
   within 3 seconds with a private message that only that person sees.
5. First press by a person on that message: a row is stored (announcement, confirmation, Discord user id, Discord display name,
   time), the channel's pending confirmation is marked acknowledged through the same code the reaction uses, and the person
   sees "Thanks, you are confirmed."
6. A second press by the same person stores nothing and shows "You already confirmed." A press by a different person on a
   channel already confirmed stores that person and shows "Thanks, you are confirmed."
7. A press with an unknown token, from a server none of this bot's connections cover, or from a bot, stores nothing. An
   unknown token shows "This confirmation is no longer open." and the other two get no reply.
8. If storing takes longer than 2.5 seconds or fails, the person sees "Something went wrong. Please press Confirm again." and
   no half-recorded state remains (the row and the acknowledgement are written in one transaction).
9. `GET /api/announcements/:id/acks` adds to each confirmation `confirmedCount` and `confirmedBy` (up to 10 newest, each with
   `name` and `at`). The fields are additive: an existing client ignores them.
10. The announcement page shows the names under a confirmed channel ("Confirmed by Ada, Ben and 3 others").
11. Announcements sent before this ships, and webhook channels, keep the reaction and link only. Nothing is edited after a send.
12. A customer's own bot works the same, with no extra Discord permission. The RUNBOOK says the application's Interactions
    Endpoint URL must stay empty, because Discord sends nothing over the Gateway while one is set.

## Design
**Send.** `senders/discord.ts` builds one message object (`embeds` plus, when asked, `components`) and uses it as the body of a
message send, as the `message` of a forum post, and inside `payload_json` for an upload. `Payload` gains `confirmToken`
(string, set by the dispatcher from `ackTokenFor`) and the sender adds the button only when `confirmToken` is present,
`requestAck` is true, the send is not webhook mode and `gatewayEnabled()` is true.

**Receive.** `worker/src/gateway/events.ts` handles `INTERACTION_CREATE`. It reads `data.custom_id`, ignores any that do not
start with `confirm:`, checks `guild_id` is in the bot's `guildIds` and the presser is not a bot, then races the work against
a 2.5 second timer. The work, in one transaction (`worker/src/services/discord-confirm.ts`):
1. find the acknowledgement by `ack_token` (unique);
2. insert into `announcement_confirmations` with `onConflictDoNothing()` on (`ack_id`, `discord_user_id`);
3. when a row was inserted and the acknowledgement is pending, call `markAcknowledged`.
The answer is `POST /interactions/{id}/{token}/callback` (no bot token needed) with type 4 and the ephemeral flag.

**Show.** `listAnnouncementAcks` keeps its query; a second bounded repository query returns counts and the newest names for
those acknowledgements, and the service joins them. The web list renders the names.

### Data
Migration `0143_announcement_confirmations.sql` (the latest is 0142):
- `announcement_confirmations`: `id uuid pk`, `announcement_id uuid not null` (cascade), `ack_id uuid not null` (cascade),
  `channel_id uuid` (set null), `discord_user_id text not null`, `display_name text not null`, `confirmed_at timestamptz not null default now()`.
- unique (`ack_id`, `discord_user_id`); index on `announcement_id`.
- DOWN drops the table. No existing table changes. All times UTC. The tables are mirrored in `api/src/db/schema.ts` and
  `worker/src/db/schema.ts`.
- The display name is the server nickname, else the Discord display name, else the username, cut to 80 characters. It is
  personal data of a partner's member: it leaves with its announcement (cascade) and is never written to logs.

### Interfaces
- Discord: button `custom_id` `confirm:<32 hex>` (the token is unguessable and under the 100 character limit); interaction
  callback type 4, flags 64.
- API: the two additive fields above on the existing route. No new route, so the role matrix and the unseen-space list do
  not change; the existing 404 for a Space the caller cannot see stays.
- Web wording: "Confirm", "Thanks, you are confirmed.", "You already confirmed.", "Confirmed by Ada, Ben and 3 others".
- Env: none new. `DISCORD_GATEWAY_ENABLED` is already in the worker and Gateway environments (`app_env_worker_base`).

### Role and route matrix
No route is added or changed in who may call it. `GET /api/announcements/:id/acks` keeps its current role and its 404 for an
unseen Space; a test confirms the new fields never appear for another org's announcement.

## Policy check
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Policy                                                                      | Result | Note                          |
+=============================================================================+========+===============================+
| Consistent with SAAS_PRD.md (or the departure is stated)                    | pass   | PRD Discord rows updated in   |
|                                                                             |        | the unit                      |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR               | pass   | Extends 0042; a "Later        |
|                                                                             |        | changes" note                 |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant    | pass   | One message per platform,     |
| per platform)                                                               |        | test untouched                |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Layering: routes HTTP only, services logic, repositories queries            | pass   | Logic in worker service and   |
|                                                                             |        | api service                   |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Migrations have a working DOWN and replay on an empty database              | pass   | 0143, run up, down, up        |
|                                                                             |        | locally                       |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Tenant isolation: no query can return another org's rows                    | pass   | Read through the org-scoped   |
|                                                                             |        | acks query                    |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Access: a role-by-route table names the role every changing route needs     | n/a    | No route changes              |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in          | pass   | No new variable; names never  |
| .env.example                                                                |        | logged                        |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| API contract change: api and web released together                          | pass   | Additive; old web ignores the |
|                                                                             |        | fields                        |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                     | pass   | CLAUDE.md data model,         |
|                                                                             |        | RUNBOOK, PRD                  |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Decision made or changed (write the ADR now)                                | no     | Same process, same Gateway    |
|                                                                             |        | (ADR 0042) |                  |
+-----------------------------------------------------------------------------+--------+-------------------------------+

## Flagged concerns
- **Two Confirm controls on one message.** With the button, the message still shows "Confirm: <link>" and the ✅ reaction.
  Recommended: keep both in this unit, so a webhook channel, a Gateway outage and an old message all behave alike. Dropping
  the link when the button is shown is a small later change. Owner decides.
- **Interactions Endpoint URL.** A customer who set one on their own bot will see "interaction failed" and ChannelOps cannot
  detect it. The RUNBOOK and the own-bot setup text say to leave it empty.
- **Gateway down.** A press while the Gateway is down shows "interaction failed" to the person; polling cannot recover it. The
  ✅ reaction and link still work. Accepted.

## Open questions resolved
- Per channel or per person -> every person who presses is recorded; the first press confirms the channel.
- Where people are stored -> new table `announcement_confirmations` (migration 0143).
- Slash commands -> not in this unit.
- Edit the message after a confirm -> no; the reply is private.
- Already-sent announcements -> unchanged.

## Out of scope
- Slash commands and the signed HTTPS interactions endpoint.
- Editing the message or button after a press, or showing a live count in Discord.
- A rule such as "all named people must confirm" before a channel counts as confirmed.
- Removing the reaction or link when the button is present.
