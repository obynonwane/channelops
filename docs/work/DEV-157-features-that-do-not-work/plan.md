---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-157-features-that-do-not-work
---

# Plan: Features that look finished but do not work

Six pull requests, smallest risk and most visible first. Moving between pages stops reloading, then tracked and confirmation links
open, then reminders carry the organisation's name and logo, then request confirmation works on every platform (Slack gets a
button), then partner replies can be turned on from the Channels screen, and last announcements can be put in campaigns. Each pull
request stands alone, the unit can stop after any of them, and api, web and worker are released together at the end.

## Execution detail

### Files that change
- `web/src/components/AuthGuard.tsx` (modified): session, onboarding and profile calls once per mount.
- `web/src/app/(app)/{reminders,announcements}/page.tsx`, `announcements/[id]/page.tsx`, `templates/page.tsx`,
  `settings/{branded-reach,whatsapp-templates}/page.tsx`, `settings/crm/notion/pick/page.tsx` (modified): `router.push` / `next/link`.
- `worker/src/lib/web-app-url.ts` (modified): add `apiPublicUrl()`; `worker/src/lib/link-tracking.ts`, `worker/src/senders/email.ts`,
  `worker/src/processors/ack-poll.ts` (modified): build `/c/` and `/ack/` links from it; `worker/.env.example` (modified).
- `deploy/ansible/roles/app/defaults/main.yml` (modified): `APP_URL` in `app_env_worker_base`; `deploy/README.md` (note).
- `api/src/routes/ack.ts` (modified): `GET /extend` before `GET /:token`.
- `web/src/app/(app)/announcements/[id]/page.tsx`, `web/src/lib/api.ts` (modified): link clicks panel.
- `worker/src/processors/reminder.ts` (modified): load the organisation, pass branding to Slack and Telegram.
- `api/migrations/0111_ack_channel_confirmations.sql` (new): `announcement_acks.partner_id` nullable, `channel_label`, partial unique index; `ack_escalation_events.partner_id` nullable with `channel_id`, `channel_label`.
- `api/src/db/schema.ts`, `worker/src/db/schema.ts` (modified): the same column change in each app's inlined schema.
- `api/src/services/announcement.ts` (modified): one ack row per partner and per partnerless live channel.
- `api/src/repositories/{ack,ack-escalation,ack-configs,analytics,announcements,channel-stats,workspace-summaries}.ts`, `api/src/routes/{announcements,mcp,ack-escalation}.ts`,
  `api/src/services/ack-reminders.ts`, `worker/src/processors/{ack-escalation,ack-poll}.ts` (modified): channel label where a partner name was read; escalation handles a partnerless row.
- `worker/src/lib/ack-token.ts`, `worker/src/senders/slack.ts`, `worker/src/processors/{channel-dispatch,announcement}.ts` (modified): token by
  channel when no partner; Slack blocks with the button; `Confirm: <link>` line for platforms without a control.
- `api/src/routes/connectors/slack.ts`, `api/src/services/slack-ack.ts` (modified/new): `POST /interactions`, signature check, record, replace the button.
- `web/src/app/(app)/announcements/new/page.tsx` (modified): confirmation note; campaign choice (PR 6).
- `api/src/routes/channels.ts`, `api/src/repositories/channels.ts`, `api/src/services/channel-monitoring.ts` (new): `PATCH /api/channels/monitor`.
- `web/src/app/(app)/channels/page.tsx`, `web/src/app/(app)/conversations/page.tsx`, `web/src/app/(app)/settings/integrations/page.tsx`,
  `web/src/lib/api.ts` (modified): switch, bulk action, platform help panel, wording.
- `api/migrations/0112_campaign_one_per_announcement.sql` (new): unique index on `campaign_announcements(announcement_id)` after removing older duplicates.
- `api/src/{routes,services,repositories}/campaigns.ts`, `announcements.ts` (modified): move, `campaign` on an announcement, `totals`, `campaignId` on create and update.
- `web/src/app/(app)/campaigns/page.tsx`, `announcements/[id]/page.tsx`, composer (modified): add, show, totals, status.
- Tests (new): `web/src/__tests__/navigation-links.test.tsx`, `worker/src/__tests__/link-tracking-url.test.ts`, `worker/src/__tests__/reminder-branding.test.ts`,
  `api/src/__tests__/ack-extend-route.test.ts`, `api/src/__tests__/slack-interactions.test.ts`, `api/src/__tests__/ack-channel-confirmations.test.ts`,
  `worker/src/__tests__/slack-confirm-button.test.ts`, `api/src/__tests__/channel-monitor-bulk.test.ts`, `api/src/__tests__/campaign-attach.test.ts`,
  plus page tests in `web/src/__tests__/`.
- `SAAS_PRD.md` (+ `python3 build_prd_html.py`), `CLAUDE.md` if a rule is added: confirmations, link tracking, See partner replies, Campaigns.

### Order of work
1. **Navigation.** Row clicks use `router.push`, titles are links; six `<a href>` become `next/link`; `AuthGuard` loads once per mount.
   Verify: web tests (a row click calls the router and not `window.location`; `AuthGuard` makes its calls once across two path
   changes); web typecheck, lint, format; browser: open a reminder and an announcement and see no spinner page.
2. **Links.** `apiPublicUrl()`; the three builders; `GET /ack/extend`; deploy env and `.env.example`; link clicks panel on the announcement page.
   Verify: worker tests (links start with `APP_URL`, unsubscribe with `WEB_APP_URL`); api test (`/ack/extend?token=` shows the form, `/ack/<token>` unchanged); browser on the local stack with different web and api ports: click a tracked link, see the count.
3. **Reminder name and logo.** Verify: worker test (Slack gets `username` and `icon_url`, Telegram text starts with the name, shared channel falls back); worker suite.
4. **Confirmation.** Migration 0111 (UP, DOWN, UP on an empty database); schema; ack rows per channel; token lookup by channel; read paths show the channel name; Slack blocks and button; `POST /api/connectors/slack/interactions`; `Confirm:` line for other platforms; composer note.
   Verify: api tests (a signed click confirms, a bad signature 401 and records nothing, a click from another channel records nothing, a partnerless channel gets a row and its name shows); worker tests (button present only when asked, long text split into sections, link line on a non-button platform); migration round trip; api and worker suites.
5. **Partner replies.** `PATCH /api/channels/monitor`; switch, bulk action, help panel (Slack scope check and events address, Telegram privacy step); wording.
   Verify: api test (Space rule, role, only that platform, counts); web tests; browser: switch a channel on and see the help.
6. **Campaigns.** Migration 0112; move on attach; `campaign` on the announcement; `totals`; `campaignId` on create and update; composer choice; campaign page add, totals, status, empty state.
   Verify: api tests (one campaign per announcement, totals, cross-org and cross-Space refused); web tests; migration round trip; browser: create a campaign, add from the composer and from the campaign.
7. PRD and deploy notes in the PR that changes each area; plan status `done` in the last PR.

### Pull requests
1. Navigation (step 1). Web only.
2. Links (step 2). Worker, api, web, deploy.
3. Reminder name and logo (step 3). Worker only.
4. Confirmation (step 4). Migration 0111; api, worker, web.
5. Partner replies (step 5). Api, web.
6. Campaigns (step 6). Migration 0112; api, web.
Each links #522, carries its own `/code-review high`, and is merged on green by the merge rule. A release tag is cut only on the owner's say; the
Slack button needs the owner to set the Interactivity Request URL on the platform Slack app first.

### Risks and mitigations
- `AuthGuard` redirects (choose a Space, two-factor setup) stop firing on path changes -> keep the redirect decisions, driven by what was loaded once and the current path; test each redirect.
- A channel deleted after sending leaves a partnerless row with no channel -> `channel_label` snapshot keeps its name; `channel_id` stays `ON DELETE SET NULL`.
- `PATCH /api/channels/monitor` is read as a channel id by `PATCH /:channelId` -> register it first; a test calls it and checks the per-channel handler is not hit.
- Making `partner_id` nullable breaks a reader that assumes a partner -> search every reader of `announcement_acks` (listed above) and type the column as nullable so the compiler finds each one.
- A Slack click is forged -> signature check with timestamp tolerance, token plus channel match, quiet 200 on anything else.
- Slack message over 3,000 characters per section, or over 50 blocks -> split at line breaks, cap the blocks, fall back to plain text (no button) with the link line if the text cannot fit.
- Worker `APP_URL` was a legacy fallback for the web address -> `webAppUrl()` keeps `WEB_APP_URL` first; the deploy sets both; `.env.example` explains.
- Duplicate campaign links when the unique index is added -> migration keeps the link of the most recently created campaign per announcement (the join table has no timestamp) and logs how many it removed.

### Proof
- Tests: requirement 1 and 2 by the navigation tests; 3 and 4 by the link tests; 5 by a web page test; 6 to 10 by the Slack interactions, ack channel and worker sender tests; 11 by the reminder branding test; 12 to 15 by the monitor tests; 16 to 18 by the campaign tests; the confirmation, link and signature tests fail on today's code (committed first on a branch where they would be fix-style).
- Manual: each PR is clicked through on the local stack. The Slack button and the live address layout are not testable without the owner's Slack app and server; the PR says so.

## Deviations log
- 2026-12-23: the spec's single migration 0111 is split: 0111 (confirmations, PR 4) and 0112 (campaign index, PR 6), so each PR carries its own migration.
- 2026-12-23: PR 1 review changed the spec's data rules: `channel_label` snapshot on acks, `ack_escalation_events` partner nullable, campaign duplicate rule uses the campaign's creation time, route order for `/monitor`.
- 2026-12-23 (PR 4): Telegram and email are the only platforms whose sender builds a confirm control; Teams and Google Chat have receivers but no button in the sender. So only Slack, Telegram and email count as native, and Teams, Google Chat and the rest get the `Confirm: <link>` line (the spec listed Google Chat as keeping a card button).
- 2026-12-23 (PR 4): analytics by partner (`getAckTotals`, per-partner and per-week rates) keep counting partner confirmations only; a channel that confirms for itself shows in the announcement's Confirmations list, the export, the escalation and the reminders to the unconfirmed. Channel stats already count by channel.
- 2026-12-23 (PR 4): the `deploy/RUNBOOK.md` Slack section is not edited here because it has uncommitted changes of the owner's in their checkout; the Interactivity step is in the PRD and the PR body instead.
- 2026-12-23 (PR 4): a bad Slack signature on `/interactions` answers 401 as the spec says; the existing `/events` keeps its 403. Both share `lib/slack-signature.ts`.
- 2026-12-23 (PR 4 review): a channel with no partner has no email address, so the manual "Remind unconfirmed" and the overdue email do not reach it; it is named in the list, the export and the escalation email. Re-posting the confirm control in the channel is not part of this unit.
- 2026-12-23 (PR 6): the campaign totals count only draft, scheduled and sent announcements (as the spec says); a message waiting for approval, sending, failed or cancelled is in the list but in no total.
- 2026-12-23 (PR 6): the campaign page's "take out" button sent the link id where the route reads the announcement id, so it never removed anything, and "move" wrote the position over equal values. Both are fixed here (the button sends the announcement id; a move gives every item its own place; additions go to the end).
- 2026-12-23 (PR 6): the "add an announcement" list is its own paged route, `GET /api/campaigns/:id/available-announcements`, since "in no campaign" cannot be asked of the announcements list.
- 2026-12-23 (PR 6): the campaign routes check the organisation and, now, the Space, but not the caller's role in the Space, as before; that gap is the same as #528 and is left to it.
