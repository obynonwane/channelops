---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-21
---

# Spec: Each Space keeps its own replies, numbers, labels, templates and integrations

Seven things stop being shared across the organisation and become per Space. Replies and numbers follow the Space of their channel. Audiences, templates, webhooks and monitors get their own Space. The email sender is chosen per Space from the organisation's verified domains. One api rule decides who may see a Space's rows, and every existing row is placed in a Space so nothing is lost.

## Requirements
1. **Access rule.** A person can read a Space's rows if they are a member (any role), and change them with the role the feature already asks for. Org owners and admins can read and change every Space. A request for a row in a Space they cannot see answers "not found". This is one helper in `api/src/lib/space-access.ts`, used by every route below.
2. **Conversations.** The list, detail, update, reply, reclassify, note and suggest-reply routes only return and change messages whose channel is assigned to a Space the person can see. `spaceId` on the list narrows to one Space (a Space the person cannot see is "not found"). Without `spaceId`, a member sees the union of their Spaces; an org owner or admin also sees messages on channels in no Space. The count that drives "needs you" and the SLA breaches follow the same rule.
3. **Analytics.** Every analytics route (delivery, trend, confirmations, by partner, weekly trend, platforms, links, classification) takes `spaceId`; classification gets it for the first time. The web passes the Space you are in by default and offers "All my Spaces", which sends no `spaceId` and means the union of the Spaces the person can see.
4. **Audiences.** An audience has one Space; its name is unique within that Space (case-insensitive), not within the organisation. A channel in a Space must have at least one audience of that Space. An announcement or reminder may only name audiences of its own Space. Connecting a channel (every platform and the imports) creates or finds the audiences by name in the Space the channel is added to.
5. **Announcement templates.** A template has one Space, or none, meaning shared with every Space. The picker for a Space lists its own and the shared ones (still hiding other people's personal ones). Saving defaults to "this Space only" with a switch "Share with every Space". The WhatsApp templates are unchanged.
6. **Outbound webhooks.** A webhook has one Space. An event fires only the webhooks of the event's Space; `channel.disconnected` fires for each Space the channel is in. Creating, editing and deleting need Space Admin of that Space, or org admin. Delivery history is listed per webhook as today.
7. **Endpoint monitors.** A monitor, and its rules, have one Space. Its partner mappings and rule destinations may only name partners and channels of that Space (checked when saved). Managing needs Space Admin of that Space, or org admin.
8. **Email sender.** Domains are still added and verified by org admins only. A Space Admin chooses, for their own Space, which verified domain it sends from and its from name and address (already stored on the Space). The org primary domain stays the fallback, so nothing changes until someone chooses. Space Admins see domain names and status, not the provider ids or DNS records.
9. **Existing data** is placed by the rules below; after the migrations no audience, webhook or monitor is left without a Space, and every channel still has an audience of each Space it is in.
10. **Nothing else changes.** Platform connections, billing, credits, team, branding, SSO, API keys, security, legal holds, data requests and WhatsApp templates stay organisation-wide.

## Design
The api has no "current Space": each request names it (query or body), as announcements do. The new helper has two forms: "may this person see Space X" (membership or org admin) and "which Spaces may this person see" (for the union views). Repositories take `orgId` plus either one Space or a list of Spaces (ADR 0017, ADR 0028). Row-level security is unchanged and org-only.

Conversations and analytics reuse the channel-to-Space join already in `repositories/analytics.ts` (`spaceChannelIds`), moved to one shared place. No column is added to `monitored_messages`.

The worker changes in three places: `emitWebhookEvent` now filters on the event's Space (the field exists and no caller sets it; callers pass the announcement's Space, and `channel.disconnected` emits once per Space of the channel); the sender resolution is already per Space; and `worker/src/db/schema.ts` gets the new columns.

### Data
Migration numbers are the next free from 0102, one per PR, each with UP and DOWN and replaying on an empty database. Row-level security stays as is; new columns are covered by the existing org policy.
- **0102 audiences:** `audiences.space_id uuid NOT NULL REFERENCES spaces(id)`; drop `audiences_org_name_idx`, add unique `(space_id, lower(name))`. Backfill: for each audience and each Space that has at least one channel in it, create a copy in that Space, move those channels' `channel_audiences` rows to the copy, and move `announcement_audiences` rows to the copy in the announcement's Space. An audience with no channel and no announcement goes to the organisation's oldest Space. A channel in no Space keeps its audiences by moving them to the oldest Space's copies. The original org-level rows are then removed. DOWN: merge copies back by lowercase name per organisation (documented as lossy if the same name was reused for different meanings).
- **0103 announcement templates:** `announcement_templates.space_id uuid NULL REFERENCES spaces(id)`. Backfill: templates with `visibility = 'org'` stay NULL (shared with every Space, so nothing is lost); `personal` ones stay NULL and personal (only their creator sees them). New templates set a Space unless shared. DOWN drops the column.
- **0104 outbound webhooks:** `outbound_webhooks.space_id uuid NOT NULL`. Backfill: each existing webhook is copied into every Space of its organisation (same url, secret and events; a new id), so each event still reaches the URL once, as before, and the original is removed. Delivery history stays with the copy of the oldest Space. DOWN: keep the oldest Space's copy per (org, url, events).
- **0105 endpoint monitors:** `endpoint_monitors.space_id` and `endpoint_monitor_rules.space_id`, `NOT NULL`. Backfill: a monitor with a `partner_id` takes that partner's Space; one without, the oldest Space of the organisation; a rule takes its monitor's Space. Monitors are not copied, because copies would poll the same endpoint twice and send duplicate alerts. DOWN drops the columns.
- Conversations, analytics, email domains: no schema change.

### Interfaces
- Routes keep their paths. Added `spaceId` (uuid): `audiences` list and create; `announcement-templates` list and create; `webhooks` list and create; `endpoint-monitors` list and create; analytics classification; conversations list already sends it. An id route (get, patch, delete) derives the Space from the row and applies requirement 1. Responses add `spaceId` (and for templates `shared: boolean`).
- Web: each page sends the Space you are in. Audiences pickers show only that Space's. Templates: "Share with every Space" switch. Webhooks and Endpoint monitors list the current Space's and say so in the heading ("Webhooks in Support Space"). Space settings gets the sender domain choice for Space Admins. Wording stays plain: "this Space", "every Space", "Not found" pages as today.
- No new environment variable, queue or dependency.
- API and web change together; each PR is safe to deploy alone (columns are added and backfilled before code relies on them within the same PR).

## PR plan
1. Access helper + Conversations + the shared channel-to-Space join.
2. Analytics.
3. Audiences (migration 0102, connect flows, announcement and reminder checks, pickers). The largest.
4. Announcement templates (0103).
5. Outbound webhooks (0104, worker `emitWebhookEvent`).
6. Endpoint monitors (0105).
7. Email sender per Space for Space Admins, then the unit record (PRD §47, CLAUDE.md data model, ADR to Accepted).

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | pass   | PRD sections on Spaces, conversations, analytics, audiences (§47.15), webhooks and         |
| with           |        | monitors are updated in PR 7; §47.15 says audiences are organisation-wide today and is     |
| SAAS_PRD.md    |        | changed                                                                                    |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | pass   | 0017 extended by ADR 0028; 0027 holds (audiences inside one Space)                         |
| and accepted   |        |                                                                                            |
| ADRs not       |        |                                                                                            |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | no send path changes                                                                       |
| product rules  |        |                                                                                            |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | pass   | access helper in `lib`, queries in repositories                                            |
| routes HTTP    |        |                                                                                            |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | pass   | 0102 and 0104 DOWN are lossy by design and say so; replay is tested in CI                  |
| have a working |        |                                                                                            |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | pass   | `orgId` stays on every query; the Space check is extra                                     |
| isolation: no  |        |                                                                                            |
| query can      |        |                                                                                            |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | webhook secrets are copied inside the database only; no new variable                       |
| out of code,   |        |                                                                                            |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | pass   | one tag, as always                                                                         |
| change: api    |        |                                                                                            |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | in PR 7                                                                                    |
| deploy docs    |        |                                                                                            |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | yes    | ADR 0028, Accepted with the plan (the plan gate flips it)                                  |
| or changed     |        |                                                                                            |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
1. **No database guard.** Row-level security does not know Spaces. A missed check leaks across Spaces. Mitigation: one helper, and a test per route that a member of another Space gets "not found". Space-level security in the database is out of scope.
2. **Copies.** The migration copies audiences and webhooks into each Space so no team loses anything. People will find duplicates to delete. I think that is better than losing data silently; say if you prefer to place them in the oldest Space only.
3. **Moving a channel moves its history.** Replies and numbers follow the channel's Space assignments, so removing a channel from a Space removes its history from that Space.
4. **Event names (found while researching, not fixed here).** The api accepts webhook events `announcement.sent`, `announcement.failed`, `announcement.approved`, `ack.received`, `reminder.fired` that the worker never emits; the worker emits `announcement.delivery_failed` and `ack.completed`. A separate issue will be filed.
5. **Channels in no Space.** Their replies are visible to org owners and admins only, and their audiences move to the oldest Space.

## Clarifications from review (2026-12-21)
`/code-review` of the unit record found gaps in the placement rules. They stay inside what the owner accepted (nothing is lost, every row has a Space) and are binding on the build:
1. **Audience backfill.** A channel in N Spaces gets N links, one to each Space's copy (the original link is duplicated, not moved). If an announcement used an audience that has no copy in the announcement's Space, a copy is created there on demand and linked, so no `announcement_audiences` row is lost to the cascade when the original is removed. Test: a sent announcement whose audience has channels only in another Space keeps its audience. Reminders hold no audience link of their own (they read the announcement's), so the "own Space" rule is enforced once, on the announcement.
2. **Monitor backfill.** After placing a monitor, any partner mapping or rule destination that names a partner or channel outside the monitor's Space is removed, and the monitor is flagged "needs attention" with a plain note listing what was removed, so an edit is never refused later for an old row. Test on a seeded database.
3. **Webhook events.** `channel.disconnected` is delivered once per distinct webhook URL and secret, carrying all the Space ids of the channel, so copies of one webhook in several Spaces never deliver the same event twice. An event on a channel in no Space goes to the webhooks of the organisation's oldest Space. The delivery-count test covers a channel in two Spaces.
4. **Webhook history.** Before the original is removed, its `outbound_webhook_deliveries` rows are re-pointed to the oldest Space's copy. DOWN keeps the oldest Space's copy per (organisation, url, events, secret).
5. **Who may read.** Reading webhooks, their delivery history and endpoint monitors needs Space Admin of that Space or org admin (URLs and payloads can carry tokens and message content). Other features follow requirement 1 (any member reads).
6. **Admins and channels in no Space.** For an org owner or admin, "All my Spaces" in Analytics includes channels in no Space, so Conversations and Analytics agree.

## Open questions resolved
- Audience labels for a channel in two Spaces -> one audience per Space; each Space labels the channel itself.
- Replies on a channel with no Space -> visible to org owners and admins only until it gets a Space.
- Order of PRs -> as in the PR plan above.
- "All my Spaces" in Analytics -> anyone in several Spaces, limited to the Spaces they are in.
- First sign-in note -> none.

## Out of scope
- Space-level row-level security in the database.
- Fixing the webhook event-name mismatch.
- Moving platform connections, billing, credits, team, SSO or WhatsApp templates to Spaces.
- Letting a Space have its own verified domain (domains stay verified once, by an org admin).

## As built (2026-12-25)
Seven pull requests, in the order planned. The migrations are numbered 0117 to 0120, not 0102 to 0105 (other work took the numbers in between).
- **Conversations and analytics** (#447, #450): replies and numbers follow the Space of their channel; no schema change.
- **Audiences** (#616, migration 0117): an audience has a Space, unique by name within it; each live channel got an audience of each of its Spaces. The vitest config gained a `ddl` project, run alone and last, for migration tests that change tables other tests read.
- **Templates** (#618, 0118): `announcement_templates.space_id`, null = shared with every Space; existing templates stayed shared. Saving defaults to the Space you are in.
- **Webhooks** (#620, 0119): the original webhook, with its history, went to the oldest active Space; the other active Spaces got copies. `channel.disconnected` fires once for each Space of the channel, so a channel in two Spaces sends the same URL two events (one per Space's webhook): this departs from clarification 3 (one delivery per URL and secret), because Spaces keep independent webhooks. A channel in no Space emits nothing.
- **Endpoint monitors** (#622, 0120): `space_id` on monitors and rules, `attention_note` on monitors. A monitor took its partner's Space, else the oldest. Mappings, rule destinations and alert channels of another Space were removed and the monitor says so. Listing and managing need Space Admin of that Space (clarification 5).
- **Email sender** (this PR): `GET /api/email-domains` answers a Space Admin with names, status and primary flag only; every other email-domain route needs an Org Owner or Org Admin; a Space may only choose a verified domain. The fallback to the primary domain was already in the worker (`processors/announcement.ts`) and is unchanged.
- No new decisions beyond ADR 0028.

## Role and route matrix (added 2026-12-25)
The access rule above said "the role the feature already asks for" without naming routes and roles. That left routes with no role at all, found one by one after the work shipped (#624, #626, #628, #629, #630, #632). This is the missing table, and it is a first measurement, not a complete one.

How it was measured: one organisation, a draft or row made by its Space Admin in Space A, then each route called by five callers: a member of another Space only (no membership in A), a Viewer, a Drafter and an Operator of A, and A's Space Admin. The numbers are in `notes/role-route-matrix.txt`. The probe is a vitest file that lands with the fixes for #634 and #635, so the numbers can be re-run. Org Owner and Org Admin were not probed as separate callers; the Space Admin in the probe is the Org Owner.

Rule the table checks: a caller who cannot see the Space gets 404 or 403 and nothing changes; a caller who can see it but lacks the role gets 403. A 400 or 200 for a caller who should be refused is a defect.

Two things are proven separately. **Refusals**: callers below the needed role were refused. **Allowed**: a caller at the needed role got through the check (a 2xx, or a 400 about the body after the role check). Only a row with both is "pass".

+---------------------------------------+----------------+----------------+----------------+---------------------------+
| Route                                 | Needs          | Refusals       | Allowed        | Result                    |
+=======================================+================+================+================+===========================+
| POST /announcements, PATCH, DELETE    | Drafter        | Viewer,        | Drafter,       | pass                      |
| /announcements/:id                    |                | outsider       | Operator,      |                           |
|                                       |                |                | Admin 2xx      |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST /announcements/:id/acks/remind,  | Operator       | Viewer,        | Operator,      | pass                      |
| /retry-sms-failed                     |                | Drafter,       | Admin 200      |                           |
|                                       |                | outsider       |                |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST /announcements/:id/test,         | Operator       | Viewer,        | Operator and   | refusals proven, allowed  |
| /submit, /approve, /reject, /cancel   | (approve:      | Drafter,       | Admin got 400  | **not proven** (approve:  |
|                                       | approver of    | outsider       | on a draft, so | whether an Operator may   |
|                                       | the Space)     |                | the success    | approve is not shown)     |
|                                       |                |                | path was not   |                           |
|                                       |                |                | reached        |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST /announcements/:id/improve       | Drafter        | Viewer,        | Drafter and    | refusals proven, allowed  |
|                                       |                | outsider       | above got 400  | not proven                |
|                                       |                |                | (no AI key     |                           |
|                                       |                |                | locally)       |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| PUT                                   | Drafter        | Viewer,        | everyone above | refusals proven, allowed  |
| /announcements/:id/variants/:platform |                | outsider       | got 404 (no    | not proven                |
|                                       |                |                | such preview)  |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST /announcements/:id/versions      | Drafter        | none: 201 for  | 201            | **defect** (#635)         |
|                                       |                | everyone,      |                |                           |
|                                       |                | outsider       |                |                           |
|                                       |                | included       |                |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST /announcements/:id/format,       | Drafter,       | refused        | 400            | **not proven** (#635)     |
| /correct                              | Operator       | callers got    |                |                           |
|                                       |                | 400, not 403   |                |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST, PUT, DELETE /campaigns          | Operator       | Viewer,        | Operator,      | pass                      |
|                                       |                | Drafter,       | Admin 2xx      |                           |
|                                       |                | outsider       |                |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST /reminders                       | Operator       | Viewer,        | Operator and   | refusals proven, allowed  |
|                                       |                | Drafter,       | Admin got 400  | not proven                |
|                                       |                | outsider       | (no recipients |                           |
|                                       |                |                | in the probe)  |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST /reminders/:id/pause             | Operator       | Viewer,        | Operator,      | pass                      |
|                                       |                | Drafter,       | Admin 200      |                           |
|                                       |                | outsider       |                |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| PATCH /reminders/:id                  | Operator       | Viewer,        | Operator and   | refusals proven, allowed  |
|                                       |                | Drafter,       | Admin got no   | **not proven**, possible  |
|                                       |                | outsider       | answer in 6    | stall (#637)              |
|                                       |                |                | seconds        |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST, PATCH, DELETE /audiences        | Operator       | Viewer,        | Operator,      | pass                      |
|                                       |                | Drafter,       | Admin 2xx      |                           |
|                                       |                | outsider       |                |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST, PATCH /announcement-templates   | Drafter        | Viewer,        | Drafter,       | pass                      |
|                                       |                | outsider       | Operator,      |                           |
|                                       |                |                | Admin 2xx      |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| DELETE /announcement-templates/:id    | creator, or    | Viewer,        | Admin 200      | refusals proven; the      |
|                                       | Space Admin    | Drafter,       |                | creator half is **not     |
|                                       |                | Operator,      |                | proven**                  |
|                                       |                | outsider (none |                |                           |
|                                       |                | was the        |                |                           |
|                                       |                | creator)       |                |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST, DELETE /webhooks, POST          | Space Admin    | Viewer,        | Admin 201/200  | pass                      |
| /endpoint-monitors                    |                | Drafter,       |                |                           |
|                                       |                | Operator,      |                |                           |
|                                       |                | outsider       |                |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+
| POST, PATCH, DELETE /partners         | Operator       | none: allowed  | 2xx            | **defect** (#634)         |
|                                       |                | for everyone,  |                |                           |
|                                       |                | outsider       |                |                           |
|                                       |                | included       |                |                           |
+---------------------------------------+----------------+----------------+----------------+---------------------------+

Not probed at all: PATCH and DELETE /endpoint-monitors/:id and their pause, resume, maintenance and test routes; PATCH /webhooks/:id and its test and resend routes; PATCH /announcements versions restore; routes outside this unit (channels, connectors, team, billing); every GET.

The defects are #634 (partners), #635 (versions, and the unproven /format and /correct) and #637 (the reminder stall). They are fixed with a test that runs this table, including the success cases the probe could not reach.
