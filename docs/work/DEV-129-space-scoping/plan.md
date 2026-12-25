---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-21
branch: feat/dev-129-space-scoping
---

# Plan: Each Space keeps its own replies, numbers, labels, templates and integrations

First one shared rule for "may this person see this Space", then the two things that need no new data (Conversations and Analytics), because those are the privacy leaks. Then the four things that get their own Space, each with a migration that places existing rows safely (Audiences, Templates, Webhooks, Endpoint monitors), and last the email sender for Space Admins and the documentation. Each step starts with a failing test. It ships as seven pull requests that each leave the app working, and nothing is released until all are merged; the whole thing goes out in one release.

## Execution detail

### Files that change
- `api/src/lib/space-access.ts` (modified): `canSeeSpace` and `visibleSpaceIds`, next to the existing helpers.
- `api/src/repositories/space-channels.ts` (new): the channel-to-Space join moved out of `analytics.ts` so Conversations and Analytics share it.
- `api/src/routes/conversations.ts`, `repositories/conversations.ts`, `repositories/analytics.ts`, `routes/analytics.ts`, `routes/search.ts` (modified): Space filter and checks; `services/monitoring.ts` and the SLA reads follow.
- `api/migrations/0102_audience_spaces.sql`, `0103_template_spaces.sql`, `0104_webhook_spaces.sql`, `0105_monitor_spaces.sql` (new), with DOWNs; `api/src/db/schema.ts` and `worker/src/db/schema.ts` (modified).
- `api/src/repositories/audiences.ts`, `services/audiences.ts`, `routes/audiences.ts`, `repositories/channels.ts`, `routes/connectors/*.ts`, `routes/import.ts`, `services/announcement-recipients.ts`, `services/reminder-recipients.ts`, `routes/reminders.ts` (modified): Space on audiences.
- `api/src/repositories/announcement-templates.ts`, `routes/announcement-templates.ts` (modified).
- `api/src/repositories/outbound-webhooks.ts`, `routes/webhooks.ts` (modified); `worker/src/lib/emit-webhook.ts`, `processors/channel-dispatch.ts`, `processors/ack-poll.ts`, `lib/channel-disconnect.ts` (modified): event Space.
- `api/src/repositories/endpoint-monitors.ts`, `endpoint-monitor-mappings.ts`, `monitor-rules.ts`, `routes/endpoint-monitors.ts`, `monitor-partner-mappings.ts`, `monitor-rules.ts` (modified).
- `api/src/routes/email-domains.ts`, `routes/spaces.ts` (modified): Space Admin sender choice, restricted domain view.
- Web: `web/src/lib/api.ts`; the Conversations, Analytics (four pages), Channels, Templates (two pages), Webhooks, Endpoint monitors, Email domains and Space settings pages; `AudiencePicker`, `ChannelAudiences`, `NeedsYou` (modified).
- Tests next to each, named in the steps. `SAAS_PRD.md`, `SAAS_PRD.html`, `CLAUDE.md`, `docs/adr/0028-*.md`, `docs/adr/README.md`, `docs/work/DEV-129-space-scoping/*`.

### Order of work
PR 1 `feat/dev-129-conversations` (the rule, and replies)
1. Failing tests (real database): a member of Space A cannot list, open, update, reply to, reclassify or note a message on a channel only in Space B (list excludes it, id routes answer 404); a channel in A and B shows in both; an org admin sees all, including a channel in no Space; a member without `spaceId` sees the union of their Spaces. Verify: they fail on `main`.
2. Add `canSeeSpace` and `visibleSpaceIds`, the shared join, and apply them in the conversations repository and routes, the search route and SLA reads. Web: the Conversations page and the "needs you" count already send `spaceId`; add the "not found" state. Verify: api tests, with `TENANT_RLS=on`; web tests; typecheck, lint (ceilings not raised), format, jscpd.
3. Browser: two Spaces, one member each. Verify: each sees only their replies.

PR 2 `feat/dev-129-analytics`
4. Failing tests: classification takes `spaceId`; a non-member's `spaceId` is 404; no `spaceId` gives the union of the person's Spaces. Verify: fail on `main`.
5. Apply the rule to every analytics route; web passes the active Space on all four pages and adds "All my Spaces". Verify: tests; browser check of each page.

PR 3 `feat/dev-129-audiences-per-space` (migration 0117)
6. Failing tests: unique per (Space, lowercase name) and two Spaces may share a name; the migration on a seeded database (live channel in A only, in A and B, in no Space; test channel; audience with nothing; announcement and reminder using audiences; a connection limited to audiences) leaves every live channel with an audience of each of its Spaces, every announcement with audiences of its own Space and every limit on every copy of its names; an announcement or reminder naming another Space's audience is refused; connecting a channel finds or creates by name in its Space; `channelsOnlyIn` is per Space; the default-Space order and each caller-less flow; create, rename, delete and a new Space update the bot and app limits. Verify: fail on `main`.
7. Migration 0117 with UP and DOWN, both schema copies, repository, service, routes, every connector path and import, recipients services, web sends `spaceId` (the Space the person is in). Verify: migration up, down, up on an empty local Postgres and on a seeded one; api and worker suites, with `TENANT_RLS=on`; web tests; browser check of add channel and send.

PR 4 `feat/dev-129-templates` (migration 0103)
8. Failing tests: a Space lists its own and shared templates, never another Space's; personal ones only to their author; save defaults to "this Space"; "Share with every Space" stores none. Verify: fail on `main`.
9. Migration 0103, repository, routes, both web pages with the switch. Verify: migration round trip; tests; browser.

PR 5 `feat/dev-129-webhooks` (migration 0104)
10. Failing tests: an event fires only its Space's webhooks; `channel.disconnected` fires for each Space of the channel; creating needs Space Admin of that Space; the migration copies each webhook to every Space and each event still reaches the URL once. Verify: fail on `main` (api and worker).
11. Migration 0104, repository, routes, `emitWebhookEvent` filter and its callers, the web page. Verify: round trip; api and worker suites; browser.

PR 6 `feat/dev-129-monitors` (migration 0105)
12. Failing tests: monitors and rules are listed and changed only for visible Spaces; a mapping or rule destination naming another Space's partner or channel is refused; the migration places a monitor with a partner in the partner's Space and the rest in the oldest. Verify: fail on `main`.
13. Migration 0105, repositories, routes, web pages. Verify: round trip; api and worker suites; browser.

PR 7 `feat/dev-129-sender-and-record`
14. Failing tests: a Space Admin sets their Space's domain and from fields and sees domain names without provider ids or DNS records; a Space Admin cannot add or verify a domain; the fallback to the primary domain holds. Verify: fail on `main`.
15. Route and web changes. Then the record: `SAAS_PRD.md` (and `SAAS_PRD.html`), `CLAUDE.md` data model lines, ADR 0028 stays Accepted (it was accepted with the plan), spec "As built", `review.md`, `notes/verification.md`, plan status done. Verify: all suites, format, `python3 build_prd_html.py`.

### Pull requests
Seven, in the order above, each branched from an up-to-date `main`, each with its own `/code-review high`, and each safe to deploy alone. The migrations (0102 to 0105) arrive with their code, so the release runs them in order as the separate migrate step. The release tag is the owner's, after PR 7 and a check on the running app.

### Risks and mitigations
- A route is missed and leaks across Spaces, with no database guard -> the helper is the only way a Space route may read rows, one test per route for the 404, and `/code-review` checks it.
- The audience migration is the riskiest (copies, re-pointing the channel and announcement link tables) -> it is tested on a seeded database and on an empty one, and DOWN is documented as lossy.
- Copied webhooks double-deliver if an event is matched twice -> the filter takes exactly one Space per event; a test counts deliveries.
- A channel moved between Spaces moves history -> stated in the spec and the PRD; no data is deleted.
- Lint and duplicate-code ceilings -> new code adds none; repeated routes share the helper.

### Proof
- Tests: each requirement in the spec has a failing-first test named in the steps; the migrations are proven on seeded databases; api and worker suites also run with `TENANT_RLS=on`.
- Manual: in the running app, two Spaces and two people: each sees only their own replies, analytics, audiences, templates, webhooks and monitors; an admin sees both; a Space Admin sets their sender domain.

## Deviations log
- 2026-12-21: plan wording fixed after review (two audience link tables, not three; ADR 0028 accepted at the plan gate, not in PR 7). The spec gained a clarifications section binding the migration rules for audiences, monitors and webhooks, and read access for webhooks and monitors. Steps 6, 10 and 12 each gain the seeded-database case named there.
- 2026-12-22: migrations 0104 (DEV-141) and 0105 (DEV-144) are taken. The migration numbers above (0102 to 0105) move to the next free numbers, 0106 and later, when each PR is built; check `api/migrations` for the next free number at that time.
- 2026-12-25 (accepted by the owner with the merge of #612 on 2026-12-25): progress and a change to PR 3 (audiences), because ADR 0032 (a test channel needs no audience) and ADR 0033 (a bot or app can be limited to audiences, `connection_audiences`) were accepted after this plan.
  - Done: PR 1 (Conversations), PR 2 (Analytics) and, outside this plan, #448 (search, Ask AI and MCP counts follow the Space).
  - Migration numbers: each remaining migration takes the next free number under `api/migrations` when its PR is built; the 0102 to 0105 names above are placeholders.
  - **Live channels only.** "A channel must have at least one audience of its Space" means a live channel (ADR 0032). A test channel needs none, so the backfill creates no audience copy for a Space only because a test channel sits in it.
  - **Bot and app limits.** `connection_audiences` keeps pointing at audiences. The backfill links every limited connection to every Space's copy of each audience it was limited to, so the limit means the same label in every Space and nothing is lost. Setting a limit chooses audiences by name and stores a row for each Space's copy of that name. A connection is still offered for a channel when it has any audience of that channel (ADR 0033, unchanged). The link rows follow the audiences: creating an audience in a Space (including a new Space's first copy of a name), renaming one or deleting one updates the link rows of every connection limited to that name, so a limit never goes stale. Tests cover create, rename, delete and a new Space.
  - **Which Space a new channel joins.** Every add-channel and import request takes `spaceId`; the web app sends the Space the person is in. Without one, the api decides in this order: the caller's only Space; else, for an Org Owner or Admin in several Spaces, the organisation's oldest Space; else "Choose a Space first." (400) for a member of several; a person in no Space who is not an Org Owner or Admin is refused (403). Audience names in the request are found or created in that Space. Flows with no caller (a Telegram invite link or `/connect` code, a bot added by hand, a Slack install, an inbound webhook) take the Space and audiences stored when the invite or connect token was made in ChannelOps; one with none stored links nothing and tells the person to start again from ChannelOps. Tests cover each order case and each caller-less flow.
  - **A channel in several Spaces.** Each Space labels it separately: changing a channel's audiences from a Space changes that Space's audiences only; the channel's audience list in a Space shows only that Space's audiences. A live channel needs at least one audience in each Space it is in. Making a test channel live takes audiences for every Space the channel is in; if the caller cannot see one of those Spaces, the api refuses (400) and says a person in that Space, or an Org Owner or Admin, must do it.
  - The audience PR is not split between the migration and the Space choice on the connect flows: a channel connected from any Space but the oldest would get its audiences in the wrong Space in between. Templates, webhooks, monitors and the email sender stay separate PRs.
  - Renaming an audience keeps the link rows it already has, so a limit is never lifted by a rename, and links the renamed audience to every connection limited to its new name.
- 2026-12-25: built as seven pull requests (#447, #450, #616, #618, #620, #622 and the sender PR). Migrations are 0117 to 0120. Webhook copies deliver `channel.disconnected` once per Space, not once per URL (see the spec's "As built"). Monitors also scrub `alert_channel_ids`.
