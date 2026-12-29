---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-20
---

# Spec: First-time experience, from sign-up to a sent message

A new account no longer shows Spaces, and Partners and Segments appear only after the first channel is connected, marked optional with a one-line explanation. A channel you connect goes into the space you are working in. The compose page says before you write that a channel is needed, and the setup checklist ticks "Connect a channel" only when that space has a usable one. App pages sit centred at a comfortable width. The PRD sections that still name plan tiers are brought in line.

## Requirements

**Spaces hidden until there are two**
1. The Space picker in the sidebar, the "Spaces" sidebar item, the "Browse spaces" link and the space selector on the compose page are shown only when the organisation has two or more active spaces. `GET /api/spaces` returns `activeSpaceCount` (the organisation's active spaces, not only the caller's) so the web needs no extra call.
2. An organisation admin can create a second space from Settings → Organisation. The entry carries the one-line explanation "Spaces let you manage separate teams or topics independently." The page behind it is the existing Spaces page, which stays reachable by its address while the sidebar item is hidden. Once a second space exists, requirement 1 makes the picker and sidebar item appear.
3. An organisation that already has several spaces sees no change.

**A connected channel goes into the working space**
4. When the person connects a channel from Settings → Integrations, the web sends the space they are working in. Telegram's invite already accepts `spaceId`; Slack's and Discord's install-start routes accept an optional `spaceId` the same way. The api checks the person may manage that space (the same check Telegram's invite uses) and refuses otherwise.
5. For Slack and Discord the space travels in the signed OAuth state and is saved as `homeSpaceId` in the new connection's `meta`. Channels that connection later creates (Slack and Discord sync) are put in that space when they have none. Telegram keeps its existing invite session, which already carries the space. A channel already in a space stays there.
6. With no home space (older connections, other platforms), PR #369's rule still applies: the organisation's only space, when there is exactly one. Otherwise the channel stays in no space. In an organisation with several spaces, the Channels page then shows a notice listing channels in no space, each with a control to move it into a space (the existing `POST /api/channels/:channelId/assign`). The notice is absent when there are none.

**Before the first send**
7. The compose page, on load, checks the working space for a live channel. When there is none it shows a plain notice at the top: "Connect a channel first so there is somewhere to send." with a "Connect a channel" link to Settings → Integrations. "Format for all channels" is disabled while the notice shows, with the same reason beside it. The person can still type. In an organisation with several spaces the notice names the space.
8. The api's reply when formatting finds no channel is "There is no channel to send to yet. Connect one under Settings → Integrations." The `/format` route returns the error's message, not `String(err)`, so the text has no "Error:" prefix. It does not use the word "space".
9. `GET /api/onboarding/status` accepts an optional `spaceId` (the caller must belong to that space in their organisation). With it, `channelConnected` is true only when that space has a live channel; without it, the answer is organisation-wide as today. The sidebar checklist passes the working space.

**Partners and Segments**
10. The sidebar shows Partners and Segments only once the organisation has at least one channel. `GET /api/onboarding/status` returns `hasChannels` for this. Their addresses keep working for anyone who opens them.
11. The Partners and Segments page headers carry a small "Optional" label and one line each: Partners, "A partner is a company or person you send to. You can send to your channels without adding any."; Segments, "A segment is a saved group of partners, for example everyone tagged 'validators'." The "Send to exactly the right partners" banner shows only once the organisation has at least one partner, not on the empty Partners page.

**Layout**
12. A shared `PageContainer` centres page content and caps its width at 1040 px (the Spaces page keeps 720 px). It is used by Channels, Partners, Segments, the announcements list, the dashboard, Settings pages and Spaces. The compose page's two-panel layout is capped at 1440 px and centred. On screens narrower than the cap nothing changes. At 2,576 px wide the left and right margins of each of these pages are equal.

**PRD**
13. `SAAS_PRD.md` sections 7, 7.0, 7.0.2 and 7.0.3 are updated: the plan-tier gating ("Growth+", lines 2943, 2984, 3057 and 3060) is removed; step 0.5 ("What will you be sending announcements about?") is replaced by today's organisation-name step; the Space is hidden until a second exists, with the Settings entry from requirement 2; Partners and Segments are shown after the first channel and are optional; the first-channel success screen shows the channel and platform, with "Add a partner" as an optional action. `SAAS_PRD.html` is regenerated.

## Design

Everything the person sees changes in the web app, and the api changes are small and additive.

- **Hiding Spaces:** `SidebarNav` reads `activeSpaceCount` from the space context (`SpaceContext` already loads `GET /api/spaces`) and renders the picker and "Spaces" item only when it is 2 or more. The compose page's space selector uses the same value. The working space is still chosen automatically (`activeSpaceId`, first space), so nothing else changes.
- **Home space:** one function in a new service, `channel-home.ts`, decides a channel's space: the connection's `homeSpaceId` if set, else the only active space, else none. Connectors call it where they create channels (Slack sync, Discord sync, Telegram detection). The repository only reads and writes assignments (ADR 0017). The listing-time repair from #369 stays as the fallback for older channels.
- **OAuth state:** the signed state `userId:timestamp:sig` gains an optional space: `userId:timestamp:spaceId:sig`. A state made before the release still verifies for its 10 minutes. The callback reads the space from the verified state, checks it still belongs to the organisation, and writes `meta.homeSpaceId`.
- **Compose and checklist:** the compose page already loads the working space's channels (`channelsApi.list(spaceId)` into `connectedPlatforms`); the notice and the disabled button read that list. The checklist uses the new `spaceId` parameter.
- **Layout:** `PageContainer` replaces each page's own `maxWidth` wrapper. Pages keep their padding.

### Data
No migration. `platform_connections.meta` (jsonb) gains an optional `homeSpaceId` (uuid string); the schema comment that lists meta keys is updated. No new tables or columns.

### Interfaces
- `GET /api/spaces` response: adds `activeSpaceCount: number`.
- `GET /api/onboarding/status`: optional query `spaceId` (uuid, Zod); response adds `hasChannels: boolean`.
- Slack and Discord install-start routes: optional query `spaceId` (uuid, Zod); same rights check as Telegram's invite.
- `POST /api/announcements/:id/format` error: message text as in requirement 8.
- Web: `PageContainer`; a "Move to a space" control and notice on the Channels page; the compose notice; the Settings → Organisation entry; "Optional" labels and one-liners.
- No new environment variables.

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | pass   | This applies the PRD's own onboarding design; section 7 text is updated where it names     |
| with           |        | tiers the product no longer has.                                                           |
| SAAS_PRD.md    |        |                                                                                            |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | pass   | ADR 0017 followed; ADR 0020 is why the tier wording is removed.                            |
| and accepted   |        |                                                                                            |
| ADRs not       |        |                                                                                            |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | The word "Space" appears only once an organisation has two spaces, or on the Settings      |
| product rules  |        | entry that creates the second.                                                             |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | pass   | The home-space rule is in a service; counting and assignment queries are in repositories.  |
| routes HTTP    |        |                                                                                            |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | n/a    | No migration.                                                                              |
| have a working |        |                                                                                            |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | pass   | New queries take `orgId`; a `spaceId` from the web is checked against the organisation     |
| isolation: no  |        | before use. The existing org-scope test covers the repository.                             |
| query can      |        |                                                                                            |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | No new variables or secrets. The OAuth state stays signed.                                 |
| out of code,   |        |                                                                                            |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | flag   | Additive fields and parameters, but the web depends on `activeSpaceCount` and              |
| change: api    |        | `hasChannels`: release api and web together (same tag).                                    |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | PRD sections 7 to 7.0.3 and `SAAS_PRD.html` (requirement 13). The runbook sections on      |
| deploy docs    |        | connecting Slack and Telegram get a line if they mention spaces; checked in the plan.      |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | no     | A product rule from the PRD, not an architectural decision.                                |
| or changed     |        |                                                                                            |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
- **A way to create the second space (requirement 2).** Hiding Spaces needs somewhere to create the second one. The PRD's answer is a nudge when a second team signs up, which is a larger feature. I propose only an admin link in Settings → Organisation for now. Please confirm.
- **Other platforms (Teams, WhatsApp, SMS and the rest) get no home space in this unit.** Requirement 6's notice and move control cover them when an organisation has several spaces. Slack, Discord and Telegram are the Phase 1 platforms. Please confirm that is enough.
- **OAuth state format.** A small change to a security-relevant string. Old states still verify, and the callback checks the space belongs to the organisation. I will have the review look at it closely.

## Open questions resolved
- Hide Spaces or explain? -> Hide until a second exists (requirements 1 to 3).
- PRD step 0.5? -> Replaced by today's organisation-name step, PRD updated (13).
- Partners and Segments? -> Shown after the first channel, optional, one-line explanations (10, 11).
- What must be true before the first send? -> A usable channel in the working space; the app says so before writing (7, 8).
- Setup checklist? -> Ticks only for the working space (9).
- Layout? -> Capped and centred (12).
- Which space does a connected channel get? -> The one the person is working in (4 to 6).

## Out of scope
- The nudge when a second team signs up (PRD 7.0.2).
- The email-verified requirement and any other gate before the first send.
- The PRD 7.1 "send a test first" screen, which is unchanged.
- A home space for platforms other than Slack, Discord and Telegram.
- Mobile layout (DEV-073) and any dark theme.
- Renaming "Space".
