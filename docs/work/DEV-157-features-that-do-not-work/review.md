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

## PR 4: Confirmation (#526)

`/code-review high 526`. 6 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | Correcting a Slack message sent with a button did not touch its blocks, so readers kept the old text | Fixed: the correction rebuilds the blocks (button, or "Confirmed" once confirmed) with the shared `confirmBlocks` |
| 2 | The confirm line starts with a blank line, which a WhatsApp template parameter rejects | Fixed: WhatsApp gets the link on the same line. The template response is not checked (pre-existing, unchanged) |
| 3 | SMS cut at 1,600 characters could cut the link | Fixed: `clipKeepingConfirm` shortens the text and keeps the line whole, used by both SMS paths |
| 4 | A channel with no partner counts in "Remind unconfirmed" but cannot be emailed | Accepted: recorded in the plan; re-posting the control in the channel is out of scope |
| 5 | The announcement list counts channel confirmations; partner analytics do not | Accepted: recorded in the plan and the PRD; analytics are per partner by design |
| 6 | A missing or unreadable token sends the message without a control and without a note | Accepted: same behaviour as the Telegram and email paths before; the message matters more than its button |

## PR 5: Partner replies (#527)

`/code-review high 527`. 8 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | "Re-authorize with Slack" fails silently for anyone who is not an Org Owner or Org Admin (the route needs a connector admin) | Fixed: the click is caught and says only an Org Owner or Org Admin can do it. Test added |
| 2 | After the bulk bar the help box had no connection, so the missing-permission warning never showed | Fixed: the bulk route returns the connections it changed and the help checks each one. Test added |
| 3 | Bulk change also touched channels shared into the Space as view only | Fixed: those are left alone, the owning Space decides. Test added |
| 4 | The per-channel switch uses `PATCH /:channelId`, which has no role check, so a Viewer can flip it (pre-existing for every field of that route) | Accepted here: the route predates this unit and checks nothing for any field. Recorded as a follow-up to put the Space role check on it |
| 5 | The changed count included channels already in the target state | Fixed: only changed rows are counted and returned. Test added |
| 6 | The bulk list includes platforms that cannot read replies (email, SMS) | Accepted: the setting is harmless there and unused; narrowing the list needs a single list of reply-capable platforms, which does not exist yet |
| 7 | Hardcoded colours in the new components | Fixed: CSS variables from `globals.css` |
| 8 | The "not read as a channel id" test repeated the first test | Fixed: removed; the first test's `{ changed, connectionIds }` shape and the 200 already prove the route order |

## PR 6: Campaigns (#529)

`/code-review high 529`. 9 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | The composer picker reads 100 campaigns; a draft in a later one was cleared and the next save took it out of its campaign | Fixed: a choice missing from the page is looked up by id and kept when it is in this Space, cleared only when it is not. Tests added |
| 2 | PATCH changed recipients before it refused a wrong-Space campaign | Fixed: the campaign is checked first. Test added (the title is unchanged after a 400) |
| 3 | POST can leave a draft if the link insert fails afterwards | Accepted: the campaign was just checked, so only a delete between the two calls can do it, and a retry makes a duplicate draft, not a lost one |
| 4 | Two moves of one announcement at once hit the unique index and answer 500 | Fixed: the announcement row is locked at the start of the move |
| 5 | Campaign announcements sorted by `send_order` alone, which is tied for older campaigns | Fixed: tie-break on the link id |
| 6 | Campaign routes have no role check in the Space, and "add" now also moves | Accepted: same gap as #528 (all campaign routes and the channel update); a role check on every campaign route is that issue's work |
| 7 | The add route does not refuse cancelled or failed announcements or archived campaigns | Accepted: the page and the composer limit the choices; the API stays looser on purpose, as the other campaign routes are |
| 8 | The migration drops older links, its DOWN cannot bring them back, and the index is not CONCURRENTLY | Accepted: the spec chose the newest campaign's link; the runner wraps each migration in a transaction, which rules out CONCURRENTLY, and the table is small |
| 9 | A test used `any` | Fixed: a typed response shape |
