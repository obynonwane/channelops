---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
---

# Spec: Features that look finished but do not work

Six fixes, each small to medium, in one unit and several PRs. Moving between pages stops reloading. Tracked links and email
confirmation links are built from the API's address, so they open. Request confirmation works on Slack (a "Confirm" button) and,
through a link, on every platform without a button, and a channel with no partner confirms for itself. Reminders carry the
organisation's name and logo. An operator turns on partner replies from the Channels screen and is told what each platform needs.
An announcement can be put in a campaign and the campaign shows what is in it.

## Requirements
Navigation
1. Opening a reminder or an announcement from its list, and every in-app link listed in the design, changes the page without a
   full page load. The sign-in spinner page does not appear.
2. Moving between pages inside the app does not repeat the session, onboarding and profile calls that `AuthGuard` makes on a first
   load. A first load, a sign-out and a leave to another site still load the page fully.

Links
3. The worker builds tracked links (`/c/<code>`) and confirmation links (`/ack/<token>`, `/ack/extend?token=`) from the API's public
   address (`APP_URL`), not the web address. Unsubscribe and dashboard links stay on `WEB_APP_URL`.
4. `GET /ack/extend` answers a page that asks for more time for the token in `?token=`, and is no longer read as the token
   "extend". The email's "Need more time" link works.
5. The announcement page shows the link clicks of that announcement (each tracked link, its clicks and first click), from
   `GET /api/announcements/:id/link-stats`.

Confirmation
6. A Slack message sent with "Request confirmation" carries a "Confirm" button. Clicking it records the confirmation, replaces the
   button with "Confirmed", and answers Slack within 3 seconds. The click is accepted only when it comes from a channel that
   belongs to that confirmation, and its Slack signature is valid; otherwise it records nothing.
7. Telegram keeps its "Confirm" button. Email keeps its link. Google Chat keeps its card button.
8. Every other platform's message carries one plain line `Confirm: <APP_URL>/ack/<token>` when confirmation was asked for.
9. A channel that has no partner gets a confirmation of its own (its channel is the confirming party). Operators see its channel
   name where a partner name would be, in the announcement's Confirmations list, the export and the reminders to the unconfirmed.
10. The Slack emoji poll keeps working for confirmations it already counts, and is not changed by this unit.

Reminders
11. A reminder sent to Slack posts with the organisation's display name and logo, as an announcement does. A reminder sent to
    Telegram starts with the organisation's name as its first line, as an announcement does. A reminder to a shared Slack channel
    falls back to the organisation name, as announcements do.

Partner replies
12. Each channel row on the Channels screen has a "See partner replies" switch (`channels.monitor`). The Conversations page's
    instruction ("Enable partner replies... Channels, select a channel") matches a control that exists.
13. A person with the right role can turn partner replies on for every channel of one platform in the current Space in one action.
14. Turning replies on for a Slack channel shows what is missing, in plain words: the extra Slack permission (with a button that
    starts the existing re-authorisation), and the one-time step of subscribing the Slack app to message events, with the address
    to paste. Turning it on for a Telegram channel shows the one-time step of turning off the bot's Group Privacy in BotFather.
    Nothing is shown for a platform that needs nothing.
15. The Slack banner "Monitoring needs extra permissions" reads "See partner replies needs extra permissions".

Campaigns
16. The composer has an optional "Campaign" choice; a draft saved with it is in that campaign. The announcement page shows its
    campaign (name, link). The campaign page has "Add an announcement" that lists drafts and sent announcements not yet in any
    campaign. An announcement belongs to at most one campaign; choosing another moves it.
17. The campaign page shows how many of its announcements are draft, scheduled and sent, can change the campaign's status
    (draft, active, completed, archived), and its empty state describes controls that exist.
18. Removing an announcement from a campaign, and deleting a campaign, leave the announcements themselves unchanged.

Release and checks
19. Every change is covered by tests; the confirmation, link and Slack-signature paths by tests that fail on today's code.
20. `SAAS_PRD.md` (confirmations, link tracking, "See partner replies", Campaigns 27) and the deploy docs say what is built.

## Design
**Navigation (1, 2).** `reminders/page.tsx:66` and `announcements/page.tsx:91` become `router.push(...)` (a row with a real link is
better: `<Link>` on the title so it can open in a new tab). Six `<a href>` internal links become `next/link`:
`settings/branded-reach/page.tsx:306,338`, `settings/crm/notion/pick/page.tsx:64`, `settings/whatsapp-templates/page.tsx:231`,
`templates/page.tsx:232`, `announcements/[id]/page.tsx:60`. `components/AuthGuard.tsx` runs its checks in an effect that depends on
`[router, pathname]`: it keeps its `ready` state, and the session, onboarding and profile calls run once per mount; the
choose-Space and two-factor redirects that depend on the path are decided from what it already loaded. External redirects (Stripe,
OAuth, SSO) and `lib/api.ts`'s 401 redirect stay as they are.

**Links (3 to 5).** The worker gets `apiPublicUrl()` next to `webAppUrl()` (`worker/src/lib/web-app-url.ts`), reading `APP_URL` with
the same local default as the api's `public-url.ts`. `lib/link-tracking.ts`, `senders/email.ts` and `processors/ack-poll.ts` use it
for `/c/`, `/ack/`. In `api/src/routes/ack.ts`, `GET /extend` is registered before `GET /:token` and shows the same extension form.
The worker deploy env gains `APP_URL` (API address) in `deploy/ansible/roles/app/defaults/main.yml` (`app_env_worker_base`), and
`worker/.env.example` says `APP_URL` is the API's address. Where the web and API share one address nothing changes.
`GET /api/announcements/:id/link-stats` already exists; the announcement page calls it.

**Confirmation (6 to 10).**
- Data: migration 0111 makes `announcement_acks.partner_id` nullable, and adds a unique index on `(announcement_id, channel_id)`
  where `partner_id IS NULL`. The existing `unique(announcement_id, partner_id)` stays (a partner has one row, as today).
  DOWN: delete the rows whose `partner_id` is null, drop the index, restore NOT NULL.
- `services/announcement.ts` (where the rows are made when an announcement is approved) makes one row per partner, and one row per
  live channel that has no partner. `ackTokenFor` and `ackStateFor` in the worker find the row by partner, or by channel when the
  channel has no partner.
- Slack: `senders/slack.ts` takes an optional `ackToken` and posts `blocks`: section blocks of at most 3,000 characters each for the
  message text, then an actions block with a button (`action_id: confirm_ack`, `value: <token>`, label "Confirm"). `text` stays as
  the fallback. The new route `POST /api/connectors/slack/interactions` (form body `payload`) checks the signature the same way as
  `/events` (`SLACK_SIGNING_SECRET`, 503 if unset), finds the row by token, checks the click's channel is the row's channel or one of
  its partner's channels, calls `markAckAcknowledgedByToken(db, token, 'slack')`, then posts to Slack's `response_url` to replace
  the button with "Confirmed". A bad signature answers 401, an unknown token or foreign channel a quiet 200.
- Other platforms: the dispatch adds the line `Confirm: <url>` to the text when an `ackToken` exists and the platform is not
  Slack, Telegram, email or Google Chat. One constant lists the platforms with a native control.
- Composer note: when "Request confirmation" is on, the existing selected-channels summary lists nothing new for a channel with
  no partner (it confirms itself); it says "Slack, Telegram and email confirm with a button or link; other platforms get a link in
  the message."
- Views: `listAcksWithPartner`, the export, the analytics and channel-stats reads, the escalation (api repository and worker processor) and the
  unconfirmed-reminder paths read `channel_label` when `partner_id` is null.

**Reminders (11).** `worker/src/processors/reminder.ts` reads the organisation once per job (as `channel-dispatch.ts:189-194`
does), builds the same `senderBranding`, and passes it at the Slack and Telegram calls. The shared-channel fallback is copied
from `channel-dispatch.ts:214`.

**Partner replies (12 to 15).** `PATCH /api/channels/:channelId` already accepts `monitor`. New
`PATCH /api/channels/monitor` (registered before `PATCH /:channelId`, which would otherwise read "monitor" as a channel id) body `{ platform, spaceId, monitor }` sets it for that platform's channels in that Space (Space rule
ADR 0028; operators and above). The Channels screen row gets the switch, and a "See partner replies on all <platform> channels"
action. The platform help is a panel shown on turning it on: for Slack it calls the existing `GET .../slack/connections/:id/scope-check`
and, when missing, shows the re-authorise button (`/connections/:id/reauth`) and the events address
`<APP_URL>/api/connectors/slack/events`; for Telegram it shows the Group Privacy step. The words "monitor" and "monitoring" do not
reach the screen.

**Campaigns (16 to 18).** The join table `campaign_announcements` exists. Migration 0112 adds a unique index on
`campaign_announcements.announcement_id` (after removing duplicates, keeping the link of the most recently created campaign). `POST /api/campaigns/:id/announcements`
becomes "move": it removes any earlier link in the same transaction. `GET /api/announcements/:id` answers
`campaign: { id, name } | null`; `GET /api/campaigns/:id` answers `totals: { draft, scheduled, sent }` (counted in the
database) beside `announcements`. `POST /api/announcements` and `PATCH` accept `campaignId` (checked to be in the same org and
Space). The campaign list is read through the existing paged route.

### Data
- Migration 0111 (PR 4; UP and DOWN): `announcement_acks.partner_id` nullable; new column `announcement_acks.channel_label text` (the channel's
  name when the row was made, so a deleted channel still has a name); partial unique index `(announcement_id, channel_id) WHERE partner_id IS NULL`;
  `ack_escalation_events.partner_id` nullable with `channel_id` and `channel_label` beside it. The DOWN deletes the null-partner rows of both
  tables, drops the indexes and columns, restores NOT NULL. It replays on an empty database.
- Migration 0112 (PR 6; UP and DOWN): unique index on `campaign_announcements(announcement_id)`. That table has no timestamp, so where an
  announcement is in several campaigns the migration keeps the link whose campaign was created last (ties: the highest link id) and logs how many
  it removed. The DOWN drops the index.
- No new table. All times stay UTC.

### Interfaces
- New: `POST /api/connectors/slack/interactions` (public, signed); `PATCH /api/channels/monitor` body
  `z.object({ platform: z.string(), spaceId: z.string().uuid(), monitor: z.boolean() })`; `GET /ack/extend`.
- Changed: `GET /api/announcements/:id` adds `campaign`; `GET /api/campaigns/:id` adds `totals`; announcement create and update accept
  `campaignId`; the confirmation views show a channel name for a partnerless row.
- Environment: worker `APP_URL` (API address; documented in `worker/.env.example`; set by the deploy defaults). The api reads the
  existing `SLACK_SIGNING_SECRET`. A customer with their own Slack app sets its Interactivity Request URL to
  `<APP_URL>/api/connectors/slack/interactions` (the platform app is set once by the owner).
- Release: api, web and worker together (same tag), and the deploy defaults change.

## Policy check
+-----------------------+--------+-------------------------------------------------------------------------------------+
| Policy                | Result | Note                                                                                |
+=======================+========+=====================================================================================+
| Consistent with       | pass   | Campaigns keep the join table, not `announcements.campaign_id` of PRD 27.5;         |
| SAAS_PRD.md (or the   |        | timeline and templates (27.2, 27.4) stay out of this unit and are said so           |
| departure is stated)  |        |                                                                                     |
+-----------------------+--------+-------------------------------------------------------------------------------------+
| Locked stack and      | pass   | Slack interactivity follows the existing `/events` pattern in Hono                  |
| accepted ADRs not     |        |                                                                                     |
| contradicted, or a    |        |                                                                                     |
| new ADR               |        |                                                                                     |
+-----------------------+--------+-------------------------------------------------------------------------------------+
| CLAUDE.md product     | pass   | "Confirmation", "See partner replies"; the confirm line is added to the one         |
| rules hold (plain     |        | rendered variant, not per channel. Test sends keep the `env` gate                   |
| language, env gate,   |        |                                                                                     |
| UTC, one variant per  |        |                                                                                     |
| platform)             |        |                                                                                     |
+-----------------------+--------+-------------------------------------------------------------------------------------+
| Layering: routes HTTP | pass   | Totals and the move are repository functions with `orgId`; the Slack route calls a  |
| only, services logic, |        | service                                                                             |
| repositories queries  |        |                                                                                     |
+-----------------------+--------+-------------------------------------------------------------------------------------+
| Migrations have a     | pass   | 0111 and 0112                                                                       |
| working DOWN and      |        |                                                                                     |
| replay on an empty    |        |                                                                                     |
| database              |        |                                                                                     |
+-----------------------+--------+-------------------------------------------------------------------------------------+
| Tenant isolation: no  | pass   | Every new read takes `orgId`; the Slack click is matched by token then channel; the |
| query can return      |        | bulk switch takes `spaceId` and checks it                                           |
| another org's rows    |        |                                                                                     |
+-----------------------+--------+-------------------------------------------------------------------------------------+
| Secrets stay out of   | pass   | `APP_URL` is not a secret; the signing secret is read from the environment and      |
| code, logs, images,   |        | never logged                                                                        |
| telemetry; new env    |        |                                                                                     |
| vars in .env.example  |        |                                                                                     |
+-----------------------+--------+-------------------------------------------------------------------------------------+
| API contract change:  | pass   | Stated above; worker too                                                            |
| api and web released  |        |                                                                                     |
| together              |        |                                                                                     |
+-----------------------+--------+-------------------------------------------------------------------------------------+
| CLAUDE.md, deploy     | pass   | PRD, `worker/.env.example`, `deploy/` defaults and README note                      |
| docs and the PRD      |        |                                                                                     |
| updated in this unit  |        |                                                                                     |
+-----------------------+--------+-------------------------------------------------------------------------------------+
| Decision made or      | no     | Nullable partner on a confirmation and one campaign per announcement are data       |
| changed (write the    |        | rules, recorded here, not architecture                                              |
| ADR now)              |        |                                                                                     |
+-----------------------+--------+-------------------------------------------------------------------------------------+

## Flagged concerns
All accepted by the owner on 2026-12-23 ("accepted with your recommendations"): the link line for platforms without a button, the partner replies design, and one campaign per announcement.

- **Non-button platforms get a link line (requirement 8).** This goes slightly beyond the intent ("works on every platform that
  can support it") and is the simplest way to make it work everywhere. Say if you would rather the composer only warn.
- **Partner replies design (12 to 15)** is my recommendation for the open question: a switch per channel plus one action per
  platform, with the help shown when switching on. Connecting a platform does not ask; the Slack permission is requested through the
  existing re-authorisation when needed.
- **Campaign rule:** one campaign per announcement (a unique index); an announcement already linked to several campaigns, if any
  exist, keeps only the link of the most recently created campaign. Check on the live data is not possible from here; the migration logs how many it changed.
- The Slack button works only after the owner sets the Interactivity Request URL on the platform Slack app. I cannot do that.

## Open questions resolved
- Link address -> API's public address (`APP_URL`) built in the worker.
- Slack confirmation -> button plus interactivity address; emoji polling stays.
- Channels without a partner -> the channel confirms for itself.
- Partner replies -> per-channel switch and per-platform action (flagged above).
- Campaign scope -> attach, show, status, totals; timeline and templates later.
- Reminder name on Telegram -> first line, as announcements.

## Out of scope
- Campaign timeline, conflict detection, templates and campaign analytics beyond totals (PRD 27.2 to 27.4).
- Showing a person's name for a Slack reply (it stays the Slack user id).
- Discord's reaction confirmation (the link line covers Discord).
- Reminder editor, timezone, scheduled-message edit and cancel, date pickers, bot logos for Telegram, optional AI formatting,
  partner tags, and the Partners/Segments explanations (other groups of the same feedback).
