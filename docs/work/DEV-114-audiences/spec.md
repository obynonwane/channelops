---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-20
---

# Spec: Audiences

Every channel and group belongs to one or more audiences (RPC, Validators, Exchanges, any name the person types), chosen when it is added. A send picks its recipients: everyone, chosen audiences, or hand-picked channels, with a shortcut to pick one channel from each audience. A reminder picks the same way, but only from channels that received the original announcement. The channels a send goes to are fixed when it is approved (ADR 0027).

## Requirements
1. An **audience** belongs to an organisation and has a name, unique within the organisation ignoring case and surrounding spaces, 1 to 60 characters.
2. A channel has **one or more** audiences. The api never leaves a channel with none: every insert into `channels` goes through `upsertChannel` or `insertChannelIfNew`, and both require at least one audience and write the links in the same transaction. A test fails if any other code inserts into `channels`.
3. Every way of adding a channel accepts `audiences` (a list of names, at least one) and refuses a request without it, with the plain message "Pick an audience for this channel." Names that do not exist yet are created. The ways are: Slack picker import, Telegram invite and manual add, Discord webhook and server sync, Teams (picker and webhook), Google Chat (picker and webhook), WhatsApp, LINE, Mattermost, Rocket.Chat, and the email and SMS contact and CSV imports.
4. Where one request adds several channels (Slack picker, Discord sync, imports) the request carries the audiences for the batch and may carry different audiences for individual channels.
5. The Telegram invite link carries the audiences chosen before the link is made. A group that starts with a code that has no audiences (an invite made before this release) is not connected; the bot answers "Open ChannelOps and start the invite again so you can pick an audience." No channel is ever created without an audience, so nothing needs to be held.
6. The migration puts every existing channel (removed ones too) in one audience named "General", created for each organisation that has channels. It can be renamed or changed afterwards.
7. A person who may send (space operator and above) can create audiences, rename them, and change a channel's audiences. A viewer sees them read-only. An audience cannot be deleted while a channel would be left without one; the person moves those channels first.
8. The Channels page shows each channel's audiences, filters by audience, and changes a channel's audiences (at least one stays).
9. The send step (compose stage, before the preview is built) has a "Send to" choice: **Everyone** (the default, today's behaviour), **Audiences** (tick one or more), or **Specific channels** (tick channels, grouped by audience). A shortcut, **One from each audience**, lets the person pick one channel per audience and stores the result as Specific channels. A channel in several chosen audiences receives the message once.
10. Only live channels of the announcement's team are offered and sent to; the `env` gate is unchanged. A test send is unchanged and goes to the team's test channels.
11. The preview is built for the platforms of the chosen channels only. Submitting is refused, with a plain message, when a chosen channel's platform has no preview ("Preview again to include Telegram.").
12. The confirm step says in plain words who receives it: "Sending to 12 channels in Validators and Exchanges", with the platform and Slack workspace of each channel on request.
13. At approval the api resolves the chosen channels and writes one `delivery_log` row, credit hold and acknowledgement row for each. The worker sends to the channels of those rows only (ADR 0027). A scheduled send does not pick up channels added later.
14. A reminder created from an announcement (`announcementId`) may only target channels that have a `delivery_log` row for it with a sent status, or audiences resolved to those channels; anything else is refused with "That audience did not receive the first message." A reminder without an announcement may target any audience or channel of the team.
15. The api, web and worker enforce the same tenant rules as the rest: every audience query carries `orgId`, and the new tables follow the row-level-security rules (ADR 0025).
16. Partner segments, test sends, acknowledgement follow-ups sent by email, and the platforms' formatting are unchanged.

## Design
```
add channel (any platform) --audiences[]--> resolveAudiences(orgId, names) --> upsertChannel(..., audienceIds)
                                                                 \--> channel_audiences (same transaction)
compose: Send to (mode, audienceIds, channelIds) --PATCH--> announcements + announcement_audiences/_channels
approve: resolveRecipients(announcement) --> delivery_log rows, credit holds, ack rows --> queue job
worker : read delivery_log rows of the announcement (env, not removed) --> send
```
Layering follows ADR 0017: routes validate and call services; `services/audiences.ts` holds `resolveAudiences`, rename, delete rules and `resolveRecipients`; `repositories/audiences.ts` holds the queries and every function takes `orgId`.

### Data
Migration `0099_audiences.sql`:
- `audiences` (`id`, `org_id` not null, `name`, `created_by`, `created_at`), unique on (`org_id`, `lower(name)`), index on `org_id`. Row-level security policy on `org_id` and a grant to `channelops_app`.
- `channel_audiences` (`channel_id` references `channels` on delete cascade, `audience_id` references `audiences` on delete restrict), primary key on both, index on `audience_id`. Policy through the channel's `org_id`, and a grant.
- Backfill in the same migration: one "General" audience for each organisation that has channels, linked to all its channels.
- DOWN drops the policies, then both tables.

Migration `0100_audience_targeting.sql`:
- `announcements.audience_mode` text not null default `'all'` (`all`, `audiences`, `channels`).
- `announcement_audiences` (`announcement_id`, `audience_id`) and `announcement_channels` (`announcement_id`, `channel_id`): join tables with cascade, policy through the announcement's `org_id`, grants.
- `reminder_configs.announcement_id` nullable, references `announcements`.
- DOWN drops them in reverse order.

The worker keeps its own schema copy (`worker/src/db/schema.ts`): it gets the same tables and columns. `worker/src/processors/sandbox-setup.ts` (never queued today) links its channel to an audience named "Sandbox" so the rule holds there too.

### Interfaces
Api (Zod on every body; roles checked with the existing helpers, routes never import the database):
- `GET /api/audiences` returns `[{id, name, channelCount}]`. `POST /api/audiences {name}` creates. `PATCH /api/audiences/:id {name}` renames. `DELETE /api/audiences/:id` refuses with the list of channels that would be left without one.
- `PUT /api/channels/:id/audiences {audienceIds: uuid[] (min 1)}` replaces a channel's audiences. `GET /api/channels` rows gain `audiences: [{id, name}]`.
- Every channel-adding body gains `audiences: string[]` (min 1, each 1 to 60 characters) and, where it adds several channels, `audiencesByChannel?: Record<string, string[]>`. The Telegram `POST /invite` body gains `audiences`; the invite session stores them.
- `PATCH /api/announcements/:id` gains `audienceMode`, `audienceIds`, `channelIds`. `GET /api/announcements/:id/recipients` returns the resolved channels (id, name, platform, workspace name, audiences) and the platforms without a preview. `POST /:id/format` builds variants for those platforms. `POST /:id/submit` and approval refuse an empty or unsupported selection.
- `POST /api/reminders` gains `announcementId?`, `audienceIds?` (channel ids stay allowed); at least one target must result, and rule 14 applies.

Web (plain language; light screens, CSS variables only):
- `AudiencePicker`: a box that suggests existing audiences, creates a new one when the name is new, shows chips, and needs at least one. Used by the Slack picker, the Telegram invite and manual add, every connect form on Integrations, the Teams and Google Chat pick pages, and the contact and CSV imports on the Channels page.
- Channels page: an Audiences column, an audience filter, and edit.
- Announcement compose: a "Send to" section (Everyone, Audiences, Specific channels, One from each audience) before the preview; the confirm step's text changes from "all live channels in the space" to the resolved sentence.
- Reminders: the same choice, limited to the original announcement's channels when one is linked.
- Wording: "Audience" everywhere; error messages in plain English. `SAAS_PRD.md` gets a new section on audiences and sending, §29 gets a pointer saying segments group partners and audiences group channels, `CLAUDE.md`'s data-model list gets the two tables.

## Policy check
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Policy                              | Result | Note                                                                  |
+=====================================+========+=======================================================================+
| Consistent with SAAS_PRD.md (or the | pass   | Adds a section; §29 stays and gains a pointer                         |
| departure is stated)                |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Locked stack and accepted ADRs not  | pass   | New ADR 0027; no stack change                                         |
| contradicted, or a new ADR          |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| CLAUDE.md product rules hold (plain | pass   | `env` filter kept in resolution; one variant per platform kept; no    |
| language, env gate, UTC, one        |        | jargon ("Audience")                                                   |
| variant per platform)               |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Layering: routes HTTP only,         | pass   | New service and repository; routes call the service                   |
| services logic, repositories        |        |                                                                       |
| queries                             |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Migrations have a working DOWN and  | pass   | 0099 and 0100 each reverse fully; CI round trip checks it             |
| replay on an empty database         |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Tenant isolation: no query can      | pass   | `orgId` on every repository function; policies and grants on all new  |
| return another org's rows           |        | tables; tenant-isolation suite sweeps the new routes                  |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Secrets stay out of code, logs,     | pass   | No new variables                                                      |
| images, telemetry; new env vars in  |        |                                                                       |
| .env.example                        |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| API contract change: api and web    | pass   | One release tag for api, web and worker                               |
| released together                   |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD  | pass   | PRD section, §29 pointer, data-model list                             |
| updated in this unit                |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Decision made or changed (write the | yes    | ADR 0027, Accepted with the plan                                      |
| ADR now)                            |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+

## Flagged concerns
- The accepted intent said an unattached group would be "held as Waiting for an audience". Reading the code shows the bot never creates a channel by itself (`handleMyChatMember` only confirms known groups); a group is connected only by an invite code or a manual add, and both can carry audiences. So nothing needs holding and requirement 5 refuses an invite that has none. This is simpler and keeps "no channel without an audience" true; flagged because it departs from the intent's wording.
- Requirement 13 changes scheduled sends: channels added to an audience after scheduling do not receive it. The intent says a scheduled send keeps the audience it was created with; this is the stricter reading (the channels, not just the audience names). Confirmed by the owner when accepting the spec and the plan.
- The worker's reminder sender supports only Slack, Telegram and Discord today. Audience reminders inherit that; other platforms are skipped as now.

## Open questions resolved
- Per team or per organisation -> per organisation; a send reaches only the team's channels.
- More than one audience per channel -> yes.
- Unsorted -> none; every channel has an audience; existing ones start in "General".
- Who creates audiences -> anyone who can send (operators and above).
- Reminders -> yes, limited to channels that received the original announcement.
- A group that arrives by itself -> cannot happen today; an invite with no audiences is refused (requirement 5).

## Out of scope
- Audience rules or live membership (segments cover partners); audiences for partners.
- Reminder sending on platforms other than Slack, Telegram and Discord.
- The never-queued sandbox job beyond giving its channel an audience; cleaning it up.
- Changing which team a channel is in; the auto-assign of loose channels to the only team.

## As built

Delivered in seven PRs: #412, #422, #424 (audiences, tagging, add-channel flows), #429 (recipients API, worker sends from stored delivery rows, migration 0100), #431 (reminders, migration 0101), #433 (web Send to and reminder screens) and this record.
Differences from the spec:
- Approval re-checks only that recipients are not empty; the missing-platform check runs at submit (several existing paths approve without previews).
- Migrations as built: `0099_audiences.sql`, `0100_announcement_recipients.sql`, and `0101_reminder_announcement.sql` (the reminder column moved out of 0100).
- `GET /api/announcements/:id/recipients` runs a write (`assignLooseChannelsToOnlySpace`): #430.
- Reminder creation has no Space access check: #432. Add-channel routes need only org membership: #423.
