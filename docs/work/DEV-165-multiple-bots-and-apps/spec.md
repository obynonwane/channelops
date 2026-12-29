---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-24
---

# Spec: Several Telegram bots and Slack apps, each with its own look

An organisation can connect any number of Telegram bots and Slack apps. Each has its own name, picture and description,
with the organisation's look as the default and a Space able to brand it differently. When a Space has several, the
sender picks one, and the product confirms the bot or app is in every group or channel, both when sending and when
setting up a reminder or schedule, and names the ones it is missing from. A bot or app can be limited to audiences,
channels can be viewed by bot or app and back, and a bot or app can be deleted with a clear list of what goes with it.
Telegram is built first, then Slack.

## Requirements
1. **List and add.** Settings, Integrations lists every Telegram bot and Slack app of the organisation, with its name, picture,
   how many channels it reaches and whether it is the ChannelOps shared one. A person who can connect (Org Owner, Org Admin)
   can add more without limit. Customers with one see no new screen or question.
2. **Telegram, own bot.** "Add your own bot" takes the bot's token (step-by-step help in the page, no jargon) and creates a
   connection with its own name, picture and description. The existing single own-bot flow becomes this one.
3. **Slack, own app.** "Add your own Slack app" takes the app's client id, client secret and signing secret, then installs it
   to a workspace with that app's own OAuth, producing a connection whose posts carry that app's own name and picture. The
   install link for a workspace admin (ADR 0031) works for the chosen app.
4. **Ask us to create one.** The existing custom bot request becomes "Ask us to make a bot or app" for Telegram or Slack, with
   name, picture and description, several allowed at once (one pending request per name), with status shown, and finished by
   staff in the admin app by attaching the finished connection.
5. **Look per connection.** Each connection has a default look (display name, description, logo). Org Owner and Org Admin edit
   it. For Telegram the product pushes name, About text and picture to the bot (existing calls, one per bot); for Slack the page
   says the app's own name and picture are set in Slack and the product sends the display name and logo per message only where
   the app allows it.
6. **Look per Space.** A Space Admin can give a connection a look for their Space only. What partners see is the Space's look,
   else the connection's, else the organisation's.
7. **Choose at send.** When a Space has more than one connection for a platform, "Send to" shows a "Send through" choice for
   that platform, listing only connections allowed for the chosen channels (requirement 9). With one, no choice is shown. The
   choice is stored on the announcement and the reminder (`via_connections`) and used by the dispatcher for each channel.
8. **Check the bot is there.** Before an announcement is approved or scheduled, before a reminder is saved, and again when a
   send runs, the api asks the platform whether the chosen connection is in each channel. Not in: the step is refused with the
   names of the groups or channels and a plain reason ("ChannelOps bot is not in these groups: A, B. Add it there, then try
   again."), and the person may remove those channels from the send and continue. Could not check: shown as such, and the
   person decides. A send that reaches a channel the bot has since left fails that channel with the same words and sends the
   rest. Results are stored per channel and connection, and a "Check again" action refreshes them.
9. **Limit to audiences.** An Org Admin can limit a connection to chosen audiences. A limited connection is not offered for a
   channel none of whose audiences it has; the server refuses it too. A channel no connection can send to is reported as "No bot
   or app can send here".
10. **Organise both ways.** The Channels page can filter and group by bot or app and shows each channel's bots and apps. Each
    connection's page lists its channels, with the check result.
11. **Delete.** Deleting a connection first shows the channels only it reaches and what else goes with it, asks to confirm, then
    removes the look, links, audience limits and stored keys, disconnects its webhook, and marks channels only it reached as
    removed. Delivery history stays readable. The shared ChannelOps bot or app cannot be deleted.
12. **No change for one.** With one connection per platform, sends, reminders and screens behave as before.
13. **Permissions.** Connect, edit default look, limit audiences and delete: Org Owner and Org Admin. Space look: Space Admin of that
    Space (ADR 0028). Choose at send: anyone who can send in the Space.
14. **Plain language.** "Bot" and "Slack app"; never "token", "scope", "BotFather" or "manifest" in the UI.

## Design
Flow at send: the sender picks channels and, per platform, a connection. The api builds the list of (channel, connection) pairs,
checks the audience rule, then asks the platform about each pair (Telegram `getChatMember` with the bot's own id; Slack
`conversations.info` with that app's token, `is_member`). `channel_connections.presence` is updated. The dispatcher uses the
stored connection's token and the resolved look for each channel.

What each platform can tell us (to confirm against the vendor documentation while building; sources: Slack `users.conversations` and `conversations.info` docs, Telegram Bot API `getChatMember`):
- Telegram: a bot can query its own membership in a group; "left", "kicked" or a chat-not-found error means not in. Channels need the bot as admin to post, so "member" in a broadcast channel is read as "not an admin" where the status says so.
- Slack: `conversations.info` returns whether the app is a member of a channel it can see. A private channel the app was never added to is invisible to it, which is read as not in. Missing permissions give "could not check".
- A temporary failure or rate limit is "could not check", never "not in".

### Data
Migration `0115_bots_and_apps.sql`, additive, with a DOWN that drops the new tables and columns:
- `connection_brandings`: `id`, `org_id`, `connection_id` (FK platform_connections), `space_id` (nullable FK spaces), `display_name`, `description`, `logo_url`, timestamps; unique on `(connection_id, space_id)` with nulls not distinct. Backfill none: absent rows fall back to the organisation's look.
- `channel_connections`: `channel_id`, `connection_id`, `org_id`, `presence` (`present|absent|unknown`), `checked_at`; unique `(channel_id, connection_id)`. Backfill: one `present` row per existing channel for its home connection.
- `connection_audiences`: `connection_id`, `audience_id`, `org_id`; unique pair.
- `announcements.via_connections` and `reminder_configs.via_connections`: `jsonb` NOT NULL DEFAULT `'{}'`.
- `managed_bot_requests`: platform column already `telegram`; allow `slack`, drop the one-pending-per-org rule in code (not the schema).
- Secrets of own bots and apps stay encrypted in `platform_connections.meta` (ADR 0033, decision 8). Tables use RLS like the other tenant tables (ADR 0025).

### Interfaces
Routes (api, Zod on every input, repositories with `orgId`, paged lists per ADR 0030):
- `GET /api/connections?platform=` list with look, channel count, shared flag. `POST /api/connectors/telegram/own-bot` (token), `POST /api/connectors/slack/own-app` (client id, secret, signing secret), the existing OAuth and install-link routes take a connection id.
- `PUT /api/connections/:id/branding` (default look), `PUT /api/connections/:id/branding/spaces/:spaceId`, `DELETE` of either.
- `PUT /api/connections/:id/audiences`.
- `POST /api/connections/check` body `{ pairs: [{channelId, connectionId}] }` returns per-pair result; used by the send screen, reminder form and "Check again".
- `GET /api/connections/:id/delete-preview`, `DELETE /api/connections/:id`.
- Announcement and reminder create/update accept `viaConnections`; approval, schedule and reminder save run requirement 8 and 9 and return a plain list on refusal.
- `GET /api/channels` gains `connectionId`; channel items include their connections.
- Web: Integrations (list, add, edit look, limit audiences, delete preview), Send screen "Send through", reminder form, Channels page filter and group by, connection page. Worker: dispatcher and reminder processor resolve connection, look and re-check.
- Env vars: none new for Telegram; Slack own apps carry their own keys. The shared app's `SLACK_CLIENT_ID` and `SLACK_CLIENT_SECRET` stay.
- API contract changes: api and web release together.

## Policy check
+-----------------------------------------+--------+-------------------------------------------------------------------+
| Policy                                  | Result | Note                                                              |
+=========================================+========+===================================================================+
| Consistent with SAAS_PRD.md (or the     | pass   | PRD 5.5.8 and the branded-bot rows say "not built yet"; this      |
| departure is stated)                    |        | builds them and the PRD is updated in this unit                   |
+-----------------------------------------+--------+-------------------------------------------------------------------+
| Locked stack and accepted ADRs not      | pass   | ADR 0033 is new; 0017, 0028, 0029, 0030, 0031 hold                |
| contradicted, or a new ADR              |        |                                                                   |
+-----------------------------------------+--------+-------------------------------------------------------------------+
| CLAUDE.md product rules hold (plain     | pass   | `env` gate is unchanged; one variant per platform stays: the look |
| language, env gate, UTC, one variant    |        | is applied at dispatch, not by rendering again                    |
| per platform)                           |        |                                                                   |
+-----------------------------------------+--------+-------------------------------------------------------------------+
| Layering: routes HTTP only, services    | pass   | membership checks and look resolution in services                 |
| logic, repositories queries             |        |                                                                   |
+-----------------------------------------+--------+-------------------------------------------------------------------+
| Migrations have a working DOWN and      | pass   | 0115 additive                                                     |
| replay on an empty database             |        |                                                                   |
+-----------------------------------------+--------+-------------------------------------------------------------------+
| Tenant isolation: no query can return   | pass   | every new table has `org_id`; repositories require it; a          |
| another org's rows                      |        | connection id from another org is refused                         |
+-----------------------------------------+--------+-------------------------------------------------------------------+
| Secrets stay out of code, logs, images, | pass   | encrypted in `meta`, never returned by any route; no new env var  |
| telemetry; new env vars in .env.example |        |                                                                   |
+-----------------------------------------+--------+-------------------------------------------------------------------+
| API contract change: api and web        | pass   | named above                                                       |
| released together                       |        |                                                                   |
+-----------------------------------------+--------+-------------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD      | pass   | CLAUDE.md data model line, PRD 5.5.8, 7, 9                        |
| updated in this unit                    |        |                                                                   |
+-----------------------------------------+--------+-------------------------------------------------------------------+
| Decision made or changed (write the ADR | yes    | ADR 0033 (Proposed)                                               |
| now)                                    |        |                                                                   |
+-----------------------------------------+--------+-------------------------------------------------------------------+

## Flagged concerns
- **Inbound routing for several apps.** Slack events and Telegram updates arrive per app and per bot. Telegram own bots already have their own webhook per connection; Slack needs a lookup by app id and verification with that app's signing secret. This is the riskiest part; it is built and tested before any Slack own-app UI.
- **Telegram channel membership.** A bot added to a channel as a plain member cannot post; the check reports "not an admin" for those. Wording to be confirmed with real groups.
- **Creating a bot for the customer** needs a person in Telegram, and a Slack app's picture can only be set in Slack's own settings, so "ask us to make it" stays a staff task finished in the admin app (owner decision 1).
- **Scale.** A send to thousands of channels runs one membership call per channel. Results are batched, rate limited per platform, and reused for ten minutes except at send time, where a failing channel is simply failed (never silently skipped).

## Open questions resolved
- Several bots or apps reaching one channel -> yes, `channel_connections`.
- Per-Space look -> name, picture, description, Space Admin.
- Audience limit -> not offered, and a channel with no allowed connection is reported.
- Delete -> preview and confirm; channels only it reached go with it; history stays.
- Reminders -> the chosen connection, checked when saved and at send.
- What Slack and Telegram can tell us -> section "Design" above; confirmed against vendor docs while building.

## Out of scope
- Creating bots or apps automatically for customers (stays a staff task).
- Setting a Slack app's own picture from ChannelOps (Slack does not allow it).
- Other platforms' second app (Discord, Teams and others keep one connection model for now).
- Moving a channel between connections; the person adds the other connection instead.
- WhatsApp, email and SMS senders.
