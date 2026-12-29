---
stage: review
status: in-progress
author: Claude (for the owner)
created: 2026-12-23
---

# Review: Features that look finished but do not work

## PR 1: Navigation (#523)

`/code-review high 523`. 7 findings.

+---+---------------------------------------------+--------------------------------------------------------------------+
| # | Finding                                     | Disposition                                                        |
+===+=============================================+====================================================================+
| 1 | The campaign migration cannot keep "the     | Fixed in the spec and plan: keep the link of the most recently     |
|   | newest" link: the join table has no         | created campaign, tie-break by link id, log the count              |
|   | timestamp                                   |                                                                    |
+---+---------------------------------------------+--------------------------------------------------------------------+
| 2 | A nullable `partner_id` also breaks         | Fixed in the spec and plan: the escalation table gets a nullable   |
|   | `ack_escalation_events.partner_id` (NOT     | partner with a channel; the reader list is complete                |
|   | NULL) and readers in analytics,             |                                                                    |
|   | channel-stats and the worker                |                                                                    |
+---+---------------------------------------------+--------------------------------------------------------------------+
| 3 | A deleted channel (`ON DELETE SET NULL`)    | Fixed in the spec and plan: `channel_label` snapshot on the row    |
|   | leaves a partnerless row with no name       |                                                                    |
+---+---------------------------------------------+--------------------------------------------------------------------+
| 4 | `PATCH /api/channels/monitor` would be read | Fixed in the spec and plan: registered first, with a test          |
|   | as a channel id by `PATCH /:channelId`      |                                                                    |
+---+---------------------------------------------+--------------------------------------------------------------------+
| 5 | After the first check `AuthGuard` no longer | Accepted: the api client redirects on any 401, which covers the    |
|   | checks the session on page changes;         | app; the few raw-fetch pages show their own error. The session is  |
|   | raw-`fetch` pages would not redirect on 401 | still checked on a first load                                      |
+---+---------------------------------------------+--------------------------------------------------------------------+
| 6 | A failed `auth.me()` kept the guard         | Fixed: a failed profile read counts as checked for the rest of the |
|   | unsettled, so every click repeated the      | mount                                                              |
|   | calls                                       |                                                                    |
+---+---------------------------------------------+--------------------------------------------------------------------+
| 7 | The spec still named one migration 0111     | Fixed in the spec                                                  |
|   | where the plan has 0111 and 0112            |                                                                    |
+---+---------------------------------------------+--------------------------------------------------------------------+

## PR 2: Links (#524)

`/code-review high 524`. 5 findings.

+---+-------------------------------+----------------------------------------------------------------------------------+
| # | Finding                       | Disposition                                                                      |
+===+===============================+==================================================================================+
| 1 | A worker env with only        | Accepted: the fallback keeps older single-address setups working; the deploy     |
|   | `WEB_APP_URL` still builds    | defaults, worker `.env.example` and `deploy/backend.env.example` now say to set  |
|   | dead `/c/` and `/ack/` links  | `APP_URL`                                                                        |
|   | (same as before this PR)      |                                                                                  |
+---+-------------------------------+----------------------------------------------------------------------------------+
| 2 | `deploy/backend.env.example`, | Fixed                                                                            |
|   | the `webAppUrl()` docblock    |                                                                                  |
|   | and the PRD still described   |                                                                                  |
|   | the old addresses             |                                                                                  |
+---+-------------------------------+----------------------------------------------------------------------------------+
| 3 | The API's reminder email      | Fixed: `ack-reminders.ts` uses `apiPublicUrl()` and trims a trailing slash       |
|   | builds `/ack/` links from its |                                                                                  |
|   | own `APP_URL` default         |                                                                                  |
+---+-------------------------------+----------------------------------------------------------------------------------+
| 4 | Three existing worker tests   | Fixed: each stubs `APP_URL` to empty                                             |
|   | pass only while `APP_URL` is  |                                                                                  |
|   | unset                         |                                                                                  |
+---+-------------------------------+----------------------------------------------------------------------------------+
| 5 | The link panel loads for      | Partly fixed: shown only for sent messages. Accepted: no refresh and a quiet     |
|   | drafts, never refreshes, and  | failure, since the panel is a summary and a reload updates it                    |
|   | hides a failed read           |                                                                                  |
+---+-------------------------------+----------------------------------------------------------------------------------+

## PR 3: Reminder name and logo (#525)

`/code-review high 525`. 4 findings.

+---+-----------------------------------------------+------------------------------------------------------------------+
| # | Finding                                       | Disposition                                                      |
+===+===============================================+==================================================================+
| 1 | A failed organisation read sat inside the     | Fixed: the read is in `lib/reminder-branding.ts`, once per run,  |
|   | per-channel `try`, so every Slack and         | and a failure logs and sends without a name. Tests for a failed  |
|   | Telegram send failed and was counted as a     | and a missing organisation                                       |
|   | dead channel                                  |                                                                  |
+---+-----------------------------------------------+------------------------------------------------------------------+
| 2 | Reminders used the organisation name for      | Fixed: the organisation name is the fallback only for a shared   |
|   | every channel; announcements do that only for | channel                                                          |
|   | shared channels                               |                                                                  |
+---+-----------------------------------------------+------------------------------------------------------------------+
| 3 | Discord reminders carry no name or logo       | Accepted: the Discord sender has no branding input and           |
|   |                                               | announcements pass none either; out of scope for this unit       |
+---+-----------------------------------------------+------------------------------------------------------------------+
| 4 | Tests missed the failing and missing read     | Fixed                                                            |
+---+-----------------------------------------------+------------------------------------------------------------------+

## PR 4: Confirmation (#526)

`/code-review high 526`. 6 findings.

+---+--------------------------------------------------+---------------------------------------------------------------+
| # | Finding                                          | Disposition                                                   |
+===+==================================================+===============================================================+
| 1 | Correcting a Slack message sent with a button    | Fixed: the correction rebuilds the blocks (button, or         |
|   | did not touch its blocks, so readers kept the    | "Confirmed" once confirmed) with the shared `confirmBlocks`   |
|   | old text                                         |                                                               |
+---+--------------------------------------------------+---------------------------------------------------------------+
| 2 | The confirm line starts with a blank line, which | Fixed: WhatsApp gets the link on the same line. The template  |
|   | a WhatsApp template parameter rejects            | response is not checked (pre-existing, unchanged)             |
+---+--------------------------------------------------+---------------------------------------------------------------+
| 3 | SMS cut at 1,600 characters could cut the link   | Fixed: `clipKeepingConfirm` shortens the text and keeps the   |
|   |                                                  | line whole, used by both SMS paths                            |
+---+--------------------------------------------------+---------------------------------------------------------------+
| 4 | A channel with no partner counts in "Remind      | Accepted: recorded in the plan; re-posting the control in the |
|   | unconfirmed" but cannot be emailed               | channel is out of scope                                       |
+---+--------------------------------------------------+---------------------------------------------------------------+
| 5 | The announcement list counts channel             | Accepted: recorded in the plan and the PRD; analytics are per |
|   | confirmations; partner analytics do not          | partner by design                                             |
+---+--------------------------------------------------+---------------------------------------------------------------+
| 6 | A missing or unreadable token sends the message  | Accepted: same behaviour as the Telegram and email paths      |
|   | without a control and without a note             | before; the message matters more than its button              |
+---+--------------------------------------------------+---------------------------------------------------------------+

## PR 5: Partner replies (#527)

`/code-review high 527`. 8 findings.

+---+--------------------------------------------------------+---------------------------------------------------------+
| # | Finding                                                | Disposition                                             |
+===+========================================================+=========================================================+
| 1 | "Re-authorize with Slack" fails silently for anyone    | Fixed: the click is caught and says only an Org Owner   |
|   | who is not an Org Owner or Org Admin (the route needs  | or Org Admin can do it. Test added                      |
|   | a connector admin)                                     |                                                         |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 2 | After the bulk bar the help box had no connection, so  | Fixed: the bulk route returns the connections it        |
|   | the missing-permission warning never showed            | changed and the help checks each one. Test added        |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 3 | Bulk change also touched channels shared into the      | Fixed: those are left alone, the owning Space decides.  |
|   | Space as view only                                     | Test added                                              |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 4 | The per-channel switch uses `PATCH /:channelId`, which | Accepted here: the route predates this unit and checks  |
|   | has no role check, so a Viewer can flip it             | nothing for any field. Recorded as a follow-up to put   |
|   | (pre-existing for every field of that route)           | the Space role check on it                              |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 5 | The changed count included channels already in the     | Fixed: only changed rows are counted and returned. Test |
|   | target state                                           | added                                                   |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 6 | The bulk list includes platforms that cannot read      | Accepted: the setting is harmless there and unused;     |
|   | replies (email, SMS)                                   | narrowing the list needs a single list of reply-capable |
|   |                                                        | platforms, which does not exist yet                     |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 7 | Hardcoded colours in the new components                | Fixed: CSS variables from `globals.css`                 |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 8 | The "not read as a channel id" test repeated the first | Fixed: removed; the first test's                        |
|   | test                                                   | `{ changed, connectionIds }` shape and the 200 already  |
|   |                                                        | prove the route order                                   |
+---+--------------------------------------------------------+---------------------------------------------------------+

## PR 6: Campaigns (#529)

`/code-review high 529`. 9 findings.

+---+----------------------------------------+-------------------------------------------------------------------------+
| # | Finding                                | Disposition                                                             |
+===+========================================+=========================================================================+
| 1 | The composer picker reads 100          | Fixed: a choice missing from the page is looked up by id and kept when  |
|   | campaigns; a draft in a later one was  | it is in this Space, cleared only when it is not. Tests added           |
|   | cleared and the next save took it out  |                                                                         |
|   | of its campaign                        |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 2 | PATCH changed recipients before it     | Fixed: the campaign is checked first. Test added (the title is          |
|   | refused a wrong-Space campaign         | unchanged after a 400)                                                  |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 3 | POST can leave a draft if the link     | Accepted: the campaign was just checked, so only a delete between the   |
|   | insert fails afterwards                | two calls can do it, and a retry makes a duplicate draft, not a lost    |
|   |                                        | one                                                                     |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 4 | Two moves of one announcement at once  | Fixed: the announcement row is locked at the start of the move          |
|   | hit the unique index and answer 500    |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 5 | Campaign announcements sorted by       | Fixed: tie-break on the link id                                         |
|   | `send_order` alone, which is tied for  |                                                                         |
|   | older campaigns                        |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 6 | Campaign routes have no role check in  | Accepted: same gap as #528 (all campaign routes and the channel         |
|   | the Space, and "add" now also moves    | update); a role check on every campaign route is that issue's work      |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 7 | The add route does not refuse          | Accepted: the page and the composer limit the choices; the API stays    |
|   | cancelled or failed announcements or   | looser on purpose, as the other campaign routes are                     |
|   | archived campaigns                     |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 8 | The migration drops older links, its   | Accepted: the spec chose the newest campaign's link; the runner wraps   |
|   | DOWN cannot bring them back, and the   | each migration in a transaction, which rules out CONCURRENTLY, and the  |
|   | index is not CONCURRENTLY              | table is small                                                          |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 9 | A test used `any`                      | Fixed: a typed response shape                                           |
+---+----------------------------------------+-------------------------------------------------------------------------+
