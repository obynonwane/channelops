---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-21
branch: feat/dev-114-audiences
---

# Plan: Audiences

First the database and the server rules for audiences, with a safety net so no channel is ever without one while the work is in progress. Then every way of adding a channel is changed to require an audience. Then the web: the audience box on every add screen, and the Channels page. After that the sending side: the recipients of a send are fixed when it is approved and the worker sends to exactly those, then reminders, then the "Send to" choice in the app. Tests come before the code each time. It ships as seven pull requests that each leave the app working; nothing is released until all of them are merged, and the whole thing goes out in one release.

## Execution detail

### Files that change
- `api/migrations/0099_audiences.sql`, `0100_audience_targeting.sql` (new): tables, policies, grants, the "General" backfill, with DOWNs.
- `api/src/db/schema.ts`, `worker/src/db/schema.ts` (modified): the new tables and columns.
- `api/src/repositories/audiences.ts`, `api/src/services/audiences.ts`, `api/src/routes/audiences.ts` (new): queries, rules, HTTP.
- `api/src/repositories/channels.ts` (modified): `upsertChannel` and `insertChannelIfNew` take audiences and write the links; channel lists carry audiences.
- `api/src/routes/connectors/*.ts`, `api/src/services/*-connector.ts`, `api/src/routes/import.ts`, `api/src/routes/channels.ts` (modified): require `audiences`.
- `api/src/services/announcement.ts`, `api/src/routes/announcements.ts`, `api/src/repositories/delivery.ts` (modified): targeting, recipients, approval.
- `api/src/routes/reminders.ts`, `api/src/repositories/reminders.ts` (modified): audiences and the original-announcement rule.
- `worker/src/processors/announcement.ts`, `reminder.ts`, `sandbox-setup.ts` (modified): send to the stored rows; sandbox audience.
- `web/src/components/AudiencePicker.tsx` (new); `web/src/lib/api.ts`, the Integrations page and its connect forms, the Teams and Google Chat pick pages, the Channels page, the announcement compose and reminders pages (modified).
- New tests next to each, listed in the steps.
- `SAAS_PRD.md`, `SAAS_PRD.html`, `CLAUDE.md`, `docs/adr/0027-*.md`, `docs/work/DEV-114-audiences/*`.

### Order of work
PR 1 `feat/dev-114-audiences-core` (database and server rules)
1. Failing tests (real database): audiences are unique per organisation ignoring case; another organisation never sees them; the backfill puts every existing channel (removed ones too) in "General"; `GET /api/audiences`, `POST`, `PATCH`, `DELETE` including the refusal when a channel would be left with none; `PUT /api/channels/:id/audiences` keeps at least one; `GET /api/channels` rows carry `audiences`; a channel added by a path not yet converted gets "General" (the safety net). Verify: they fail on `main`.
2. Migration 0099, both schema copies, repository, service (`resolveAudiences`, delete rule), routes, the safety net in `upsertChannel` and `insertChannelIfNew`. Verify: tests pass; migrations up, down, up on local Postgres; typecheck, lint (ceilings 98 and 61 not raised), format, jscpd.
3. Whole api and worker suites, also with `TENANT_RLS=on` (policies, grants, tenant-isolation sweep). Verify: green.

PR 2 `feat/dev-114-audiences-connectors` (every add path requires one)
4. Failing tests per connector (Slack picker with batch and per-channel audiences, Telegram invite carrying audiences and the old-invite refusal, Telegram manual add, Discord webhook and sync, Teams, Google Chat, WhatsApp, LINE, Mattermost, Rocket.Chat, email and SMS imports): each refuses a request without `audiences` and links the given ones. One test fails if any code other than the two repository functions inserts into `channels`. Verify: fail on `main`.
5. Each connector route and service takes `audiences`; the Telegram invite session stores them; the safety net is removed; the sandbox job links a "Sandbox" audience. Verify: tests pass; whole api suite and `TENANT_RLS=on`.

PR 3 `feat/dev-114-audiences-web-add` (web: add and manage)
6. Failing component tests: `AudiencePicker` suggests, creates on a new name, needs at least one, removes chips; the Channels page shows audiences, filters, edits and keeps at least one. Verify: fail on `main`.
7. `AudiencePicker` and its use on every add screen listed in the spec, the Channels page column, filter and edit, API client. Verify: web typecheck, tests, lint (ceiling 212 not raised), format; check in a browser on the local stack: add a Slack channel, a Telegram group by chat ID and a CSV import, each with an audience; refused without one.

PR 4 `feat/dev-114-audiences-send-api` (decide recipients at approval)
8. Failing tests: migration 0100; `PATCH` accepts the mode, audiences and channels; `GET /:id/recipients` resolves (everyone, audiences, channels; a channel in two audiences once; only live channels of the team); format builds variants for the chosen platforms only; submit refuses an empty selection and a platform with no preview; approval writes one delivery row, hold and acknowledgement row per resolved channel; the worker sends only to the stored rows, so a channel added after scheduling receives nothing; the test send is unchanged. Verify: fail on `main`.
9. Migration 0100, resolution service, routes, `approveAndSend` using the resolved set, worker reading `delivery_log` (ADR 0027). Verify: tests pass; whole api and worker suites, `TENANT_RLS=on`; up, down, up.

PR 5 `feat/dev-114-audiences-reminders` (reminders)
10. Failing tests: a reminder with `announcementId` refuses a channel or audience that did not receive that announcement; without one it accepts any of the team; audiences resolve to channels once. Verify: fail on `main`.
11. `reminder_configs.announcement_id`, validation, repository, route, worker unchanged in what it sends. Verify: tests pass; suites green.

PR 6 `feat/dev-114-audiences-web-send` (web: send and remind)
12. Failing component tests: "Send to" modes, the one-from-each shortcut, the confirm sentence, the "Preview again to include Telegram" refusal, reminders limited to the original announcement's channels. Verify: fail on `main`.
13. The compose "Send to" section, confirm text, reminders page, API client. Verify: web checks; browser check on the local stack with two audiences: send to one audience, to specific channels, to one from each, and a scheduled send; read the numbers on the confirm step against the delivery rows.

PR 7 `feat/dev-114-audiences` (the unit record, last)
14. PRD section and §29 pointer, `SAAS_PRD.html` regenerated, `CLAUDE.md` data model, ADR 0027 to Accepted if not yet, `review.md`, `verification.md`, spec "As built", plan `done`. Verify: `python3 build_prd_html.py` clean; all checks green.

### Pull requests
Seven, in the order above. Each PR leaves `main` working. The web add screens (PR 3) must be merged before any release, because from PR 2 the api refuses a channel without an audience. No tag is made until PR 7 is merged and the owner approves the release.

### Risks and mitigations
- Changing every connector at once could break one platform -> a test per connector, and the safety net keeps unconverted paths working until PR 2 removes it.
- The worker has its own schema copy -> both copies change in the same PR, and a worker test runs against the new tables.
- A big change to what the worker sends -> ADR 0027, tests that a send reaches exactly the stored rows, and an immediate send matches today's behaviour (everyone is the default).
- Existing Slack, Telegram and Discord users hit a new required field -> the box is quick (suggestions, "General" exists), and bulk adds take one choice for the batch.
- Lint and copy-paste ceilings -> new code adds no warnings; shared helpers instead of copying the picker wiring per form.
- Row-level security on new tables -> policies and grants in the migration, the tenant suites run with `TENANT_RLS=on`.

### Proof
- Tests: requirements 1 to 8 by PRs 1 to 3 (real database and component tests); 9 to 13 by PR 4 and PR 6; 14 by PR 5; 15 by the tenant suites with `TENANT_RLS=on`; 16 by the existing suites staying green.
- Manual: on the local stack, add channels with audiences on three platforms, send to an audience, to specific channels and to one from each; schedule a send, add a channel to the audience afterwards and confirm it does not receive. The owner then checks the wording and the flow on the live app after the release.

## Deviations log

- Migrations are `0099_audiences`, `0100_announcement_recipients` and `0101_reminder_announcement` (not `0100_audience_targeting`).
- `insertChannelIfNew` added so connectors share one insert path with audiences.
- Connector tests were written after the implementation for some platforms, not before.
- Approval check limited to an empty choice (see spec "As built").
- Direct send stored the org id as approver (FK violation): fixed in #427 (issue #425).
- WhatsApp connect form sent the wrong fields: fixed in #428 (issue #426).
- Discord sync modal now asks for an audience; covered by tests only, not checked in a browser.
