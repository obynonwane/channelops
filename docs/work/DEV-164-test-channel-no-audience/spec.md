---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-24
---

# Spec: A test channel can be added without an audience, the same way on every platform

Every add-channel step gets one shared first choice, "Live or Test?". Live asks for an audience as today; Test does not. A test channel may have no audience, and making it live asks for one then. The same shared control is used on every platform, so the way to add a test channel is the same everywhere. ADR 0032 records the rule.

## Requirements
1. Every add-channel route accepts `env` (`live` or `test`, default `live`). With `env: 'live'` it still refuses a request with no audience, with the same message ("Pick an audience for this channel."). With `env: 'test'` it accepts a request with no audiences.
2. A channel created with `env: 'test'` and no audiences exists with no `channel_audiences` rows. `upsertChannel` requires an audience only when the channel's `env` is not `test`. A live channel with none is still refused a live channel with none.
3. `PATCH /api/channels/:channelId` with `env: 'live'` on a channel that has no audience needs `audiences` (names) in the same body, resolved like on add, and applies both in one transaction. Without it, the api answers 400 "Pick an audience before making this channel live." A channel that already has an audience switches without one.
4. `PATCH` with `env: 'test'` keeps the channel's audiences.
5. `PUT /api/channels/:channelId/audiences` accepts an empty list for a test channel and still refuses one for a live channel.
6. A Telegram invite carries `env` in its session. For `test` an empty audience list is valid: the group is registered as a test channel. A session with no `env` (made before this change) is treated as live and an empty list is still an old invite.
7. The audience list's `channelCount` and the "channels only in this audience" delete check count live channels only. Deleting an audience that is the only one of a test channel is allowed and leaves that test channel with none.
8. In the web, one shared control, "Live or Test?" with the audience picker shown only for Live, replaces the audience picker in every add-channel step: Slack import, Telegram (invite and chat ID), Discord (webhook and server sync), Teams (picker and webhook), Google Chat (picker and webhook), LINE, WhatsApp, Mattermost and Rocket.Chat. Its wording is the same on each.
9. The Channels page "Make this a live channel" on a channel with no audience shows the audience picker before it switches (requirement 3). "Make this a test channel" is unchanged.
10. A test channel with no audience shows "No audience" (plain text) where its audiences are listed, and appears everywhere a channel is listed.
11. Nothing that read audiences breaks: sending to Everyone, an audience or specific channels, one-from-each-audience, channel lists, pick, summary and recent all work with an audienceless test channel in the Space, and a real send never reaches it.

## Design
Shared web control `ChannelEnvAndAudience`: props `{ value: { env; audienceNames }, onChange, platformLabel? }`; it renders two radios, "Live: real announcements go here" and "Test: only test sends go here", and, for Live, the existing `AudiencePicker`. It reports `ready` (live with at least one audience, or test). Each form keeps its own submit button and disables it on `!ready`.

Api: `audienceBodyFields` becomes `envAndAudienceFields` (`env`, `audiences`, `audiencesByChannel`) with a refinement "live needs at least one audience" and a shared `PICK_AUDIENCE` message; routes keep one zod object. `resolveAudienceChoice` returns an empty set for test with no names. `upsertChannel` throws only when `data.env !== 'test'` and no audience exists.

### Data
No migration: there is no database rule to remove (`channel_audiences` has no minimum). `telegram_invite_sessions`-style session JSON (`services/telegram-invites.ts`) gains an optional `env`; old sessions lack it and mean live.

### Interfaces
- Add routes (Slack `/connections/:id/channels`, Discord webhook and `/connections/:id/sync`, Telegram invite and `/channels` add, Teams, Google Chat, WhatsApp, LINE, Mattermost, Rocket.Chat): body gains `env`; `audiences` required only for live.
- `PATCH /api/channels/:channelId`: body gains optional `audiences: string[]`.
- `PUT /api/channels/:channelId/audiences`: `audienceIds` may be `[]` for a test channel.
- UI wording: "Live or Test?", "Test: only test sends go here. No audience needed.", "No audience", "Pick an audience before making this channel live."
- Email and SMS contact imports keep `env: 'live'` and require audiences (bulk lists).

## Policy check
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Policy                      | Result | Note                                                                          |
+=============================+========+===============================================================================+
| Consistent with SAAS_PRD.md | pass   | Departs from 47.15 "every channel has at least one" for test channels; PRD    |
| (or the departure is        |        | 47.15 and the test-channel paragraph are updated in this unit                 |
| stated)                     |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Locked stack and accepted   | pass   | New ADR 0032; ADR 0027 does not state the rule (the intent's citation of it   |
| ADRs not contradicted, or a |        | was wrong), 0028 unaffected                                                   |
| new ADR                     |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| CLAUDE.md product rules     | pass   | `env` gate is unchanged and is what makes the exemption safe; wording is      |
| hold (plain language, env   |        | plain                                                                         |
| gate, UTC, one variant per  |        |                                                                               |
| platform)                   |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Layering: routes HTTP only, | pass   | The rule moves into `upsertChannel` and the shared field schema               |
| services logic,             |        |                                                                               |
| repositories queries        |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Migrations have a working   | n/a    | No migration                                                                  |
| DOWN and replay on an empty |        |                                                                               |
| database                    |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Tenant isolation: no query  | pass   | No new queries without `orgId`                                                |
| can return another org's    |        |                                                                               |
| rows                        |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Secrets stay out of code,   | pass   | None                                                                          |
| logs, images, telemetry;    |        |                                                                               |
| new env vars in             |        |                                                                               |
| .env.example                |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| API contract change: api    | pass   | Release rule: api and web from the same tag; the api change is backward       |
| and web released together   |        | compatible (`env` defaults to live)                                           |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| CLAUDE.md, deploy docs and  | pass   | PRD 47.15 and the test-channel paragraph; CLAUDE.md data-model line "at least |
| the PRD updated in this     |        | one per channel" updated                                                      |
| unit                        |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Decision made or changed    | yes    | `../../adr/0032-a-test-channel-needs-no-audience.md`                          |
| (write the ADR now)         |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+

## Flagged concerns
- **Email and SMS contact imports stay live-only.** They are bulk lists (a CSV makes many channels). A contact channel can be made a test channel on the Channels page. Say if you want the Live/Test choice on those imports too.
- **A reminder can already name a test channel by id** (`services/reminder-recipients.ts` does not filter `env`). It is not changed here and is a separate issue (the `env` gate should hold for reminders).
- **The Space rule in DEV-129 ("a channel in a Space must have at least one audience of that Space")** is prose only, with no code; this unit does not add that check.

## Open questions resolved
- Exempt or default audience -> exempt (owner).
- Live made test keeps its audiences -> kept (owner).
- Counts by audience leave out test channels -> requirement 7; the full list of read paths is in the research notes below.

## Where audiences are read (checked)
Audienceless test channels are kept or correctly skipped: `getChannelsBySpace` (`?? []`), channel list and filter, `channels/pick`, `summary` (counted in totals, in no audience bucket), `one-per-audience` (dropped, intended), `recent`, `resolveRecipients` (live only), `platformsToPreview` and test send (include test). Changed: `listAudiencesPage` count, `channelsOnlyIn`, Telegram `registerInvitedChannel`.

## Out of scope
- Email and SMS contact import Live/Test choice (flagged above).
- Reminders and the `env` gate (separate issue).
- A database-level rule, and the DEV-129 per-Space audience check.
- Viber (it takes no audience today).
