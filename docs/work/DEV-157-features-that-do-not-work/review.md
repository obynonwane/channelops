---
stage: review
status: in-progress
author: Claude (for the owner)
created: 2026-12-23
---

# Review: Features that look finished but do not work

## PR 1: Navigation (#523)

`/code-review high 523`. 7 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | The campaign migration cannot keep "the newest" link: the join table has no timestamp | Fixed in the spec and plan: keep the link of the most recently created campaign, tie-break by link id, log the count |
| 2 | A nullable `partner_id` also breaks `ack_escalation_events.partner_id` (NOT NULL) and readers in analytics, channel-stats and the worker | Fixed in the spec and plan: the escalation table gets a nullable partner with a channel; the reader list is complete |
| 3 | A deleted channel (`ON DELETE SET NULL`) leaves a partnerless row with no name | Fixed in the spec and plan: `channel_label` snapshot on the row |
| 4 | `PATCH /api/channels/monitor` would be read as a channel id by `PATCH /:channelId` | Fixed in the spec and plan: registered first, with a test |
| 5 | After the first check `AuthGuard` no longer checks the session on page changes; raw-`fetch` pages would not redirect on 401 | Accepted: the api client redirects on any 401, which covers the app; the few raw-fetch pages show their own error. The session is still checked on a first load |
| 6 | A failed `auth.me()` kept the guard unsettled, so every click repeated the calls | Fixed: a failed profile read counts as checked for the rest of the mount |
| 7 | The spec still named one migration 0111 where the plan has 0111 and 0112 | Fixed in the spec |

## PR 2: Links (#524)

`/code-review high 524`. 5 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | A worker env with only `WEB_APP_URL` still builds dead `/c/` and `/ack/` links (same as before this PR) | Accepted: the fallback keeps older single-address setups working; the deploy defaults, worker `.env.example` and `deploy/backend.env.example` now say to set `APP_URL` |
| 2 | `deploy/backend.env.example`, the `webAppUrl()` docblock and the PRD still described the old addresses | Fixed |
| 3 | The API's reminder email builds `/ack/` links from its own `APP_URL` default | Fixed: `ack-reminders.ts` uses `apiPublicUrl()` and trims a trailing slash |
| 4 | Three existing worker tests pass only while `APP_URL` is unset | Fixed: each stubs `APP_URL` to empty |
| 5 | The link panel loads for drafts, never refreshes, and hides a failed read | Partly fixed: shown only for sent messages. Accepted: no refresh and a quiet failure, since the panel is a summary and a reload updates it |

## PR 3: Reminder name and logo (#525)

`/code-review high 525`. 4 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | A failed organisation read sat inside the per-channel `try`, so every Slack and Telegram send failed and was counted as a dead channel | Fixed: the read is in `lib/reminder-branding.ts`, once per run, and a failure logs and sends without a name. Tests for a failed and a missing organisation |
| 2 | Reminders used the organisation name for every channel; announcements do that only for shared channels | Fixed: the organisation name is the fallback only for a shared channel |
| 3 | Discord reminders carry no name or logo | Accepted: the Discord sender has no branding input and announcements pass none either; out of scope for this unit |
| 4 | Tests missed the failing and missing read | Fixed |
