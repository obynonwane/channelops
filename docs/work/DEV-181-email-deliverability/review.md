---
stage: review
status: open
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-29
---

# Review: Protect email deliverability

One section per pull request, appended in order. Disposition: **fix**, **accept** (reason given), **later** (issue named).

## PR #770: the block list on the email path (2026-12-29)

`/code-review high 770`

| # | Where | Finding | Severity | Disposition |
|---|-------|---------|----------|-------------|
| 1 | `worker/src/processors/announcement.ts` | The main send (immediate and scheduled sends) never read the block list, so the common case still reached blocked addresses | Important | **fix**: the check sits in the per-channel loop for email and SMS; test through `processAnnouncement` |
| 2 | `worker/src/processors/channel-dispatch.ts` | A suppressed delivery returned without checking whether the announcement was finished, so it could stay `sending` | Important | **fix**: both suppression returns call `completeIfDone`; test |
| 3 | `worker/src/lib/suppression.ts` | `lower(identifier)` is not served by the unique index, so each lookup scans the organisation's block rows | Nit | **accept**: the scan is limited to one organisation's block list, which is small next to a send; a functional index can come with the limits work if measurements ask for it |
| 4 | `api/src/repositories/block-list.ts` | Lower-casing only when the platform is `email`; an entry with no platform and an `@` kept its case; `isEmailBlocked` ignored entries with no platform | Nit | **fix**: any identifier with `@` is lower-cased; `isEmailBlocked` also reads no-platform entries; test. Rows stored earlier with capitals still match, because both reads compare lower-case |
| 5 | `worker/src/processors/channel-dispatch.ts` | The check runs after link tracking is prepared | Nit | **accept**: no side effect before the check, the cost is negligible |
| 6 | `api/src/__tests__/block-list-case.test.ts` | The second test depended on rows from the first | Nit | **fix**: assertions look only at their own addresses |
| 7 | unit docs | Unit documents travel with the fix PR | Nit | **accept**: same as earlier units; the gates are recorded by commits on the branch |

### Process
- Four existing announcement tests got a `blockList` read in their fake database; no assertion changed. Own commit.

## PR #771: events once, soft bounces, signed unsubscribe (2026-12-29)

`/code-review high 771`

| # | Where | Finding | Severity | Disposition |
|---|-------|---------|----------|-------------|
| 1 | `api/migrations/0136_email_events_columns.sql` | The soft-bounce settings cannot be edited in the admin app yet, and their names differ from the spec's | Nit | **accept**: spec 13 puts every number on one deliverability page, built in PR 5, so the generic settings page does not list them. Names follow the existing flat setting names; recorded in the plan's Deviations log |
| 2 | `api/src/services/unsubscribe-token.ts` | Unsigned links are still read until 2027-03-31, so an unsubscribe can be forged for that time | Pre-existing | **accept**: the old body route had the same hole; the spec accepted 90 days so links in inboxes keep working (spec risk 5). The cut-off is a fixed day in code |
| 3 | `api/src/__tests__/unsubscribe.test.ts` | A wall-clock assertion would fail after the cut-off day | Nit | **fix**: removed; the unit test passes a fixed date |
| 4 | `web/src/app/unsubscribe/[token]/page.tsx` | An unreadable 200 body showed a network error after the address was unsubscribed | Nit | **fix**: the page is marked done first and the body is read defensively |
| 5 | `worker/src/senders/email.ts` | The one-click address falls back to the web address when `APP_URL` is unset | Nit | **accept**: `APP_URL` is documented in `worker/.env.example` and already builds every confirmation link; a deployment without it is already broken for those |

### Process
- Existing tests changed in their own commit; reasons in the plan's Deviations log.

## PR #774: replies by sending domain, DMARC policy, platform configuration set (2026-12-29)

`/code-review high 774`

| # | Where | Finding | Severity | Disposition |
|---|-------|---------|----------|-------------|
| 1 | `ses-client.ts` (api and worker) | The new function was inserted between a doc comment and its function | Nit | **fix**: each comment sits above its own function |
| 2 | `ses.ts` (api and worker) | A configuration set name that does not exist would make SES refuse all platform mail | Nit | **accept**: the variable is optional and empty by default; `deploy/ses/README.md` now says to create the set before naming it |
| 3 | `inbound-email.ts` | A reply with an unconfirmed sender flows through sorting and charging like any other, and the warning shows only in the email details | Nit | **accept**: the spec asks for the reply to be kept with a note, which it is; the note is on the reply's details where the sender is read. Holding such replies out of sorting is a product choice for the owner, not made here |
| 4 | `sending-identity.ts` | An address saved with a name or spaces would miss its domain | Nit | **fix**: the bare address is read first; test |
| 5 | `ses-adapter.test.ts` | Inline `unstubAllEnvs` calls repeat the `afterEach` | Nit | **fix**: removed |

## PR #775: domain checks and consent

`/code-review high 775`, fixed in the commit after 9301f105.

| # | File | Finding | Severity | Disposition |
|---|---|---|---|---|
| 1 | `repositories/channels.ts` | A contact that already exists keeps no consent record when re-imported with the box ticked | Nit | **accept**: re-importing never changes an existing contact (the plan leaves earlier lists unchanged); the record belongs to the import that created the contact |
| 2 | `email-domain-checks.ts` | SPF was looked up only on the sending domain, but the provider's SPF record sits on the return-address name | Nit | **fix**: SPF is read on the sending domain and on each name the provider lists for SPF; test |
| 3 | `email-domain-checks.ts` | DMARC looked up only one label up | Nit | **fix**: walks up the labels until a record is found; test |
| 4 | `routes/email-domains.ts` | Up to three DNS lookups run before the answer, each with a 3 second limit | Nit | **accept**: SPF and DMARC run in parallel, a failure shows "could not check", and the panel is opened by hand |
| 5 | `web/src/lib/api.ts` | The helpers always send `consentConfirmed: true` | Nit | **accept**: both buttons are disabled until the box is ticked and the api refuses a missing field; the helpers have one caller each |
| 6 | `DomainChecks.tsx` | Crashes if the api answers without `checks` | Nit | **fix**: `checks` is optional and the list is hidden when missing |
| 7 | `dns-lookup.ts` | No test of its own | Nit | **fix**: `dns-lookup.test.ts` |

## PR #776: daily limits and the settings page

`/code-review high 776`, fixed in the commit after 98907248.

| # | File | Finding | Severity | Disposition |
|---|---|---|---|---|
| 1 | `channel-dispatch.ts`, `announcement.ts` | An email held for the limit was charged and refunded again on every sweep | Important | **fix**: email pays after its place under the limit is taken, inside the limit call, so a held delivery charges nothing. The sweep still runs the setup queries for each held row; accepted, bounded by one send per row every 15 minutes |
| 2 | `email-limit.ts` | The limit grew on days where every send failed | Important | **fix**: only earlier days with `sent > 0` count |
| 3 | `held-sends.ts` | A delivery held for the limit never expired and was exempt from the 7-day give-up | Important | **fix**: every held delivery ages from its send time or, for an immediate send, its creation; after 7 days it fails with the reason (the daily email limit) and the payer and admins are told; test |
| 4 | `worker/src/__tests__/setup.ts` | The global mock hid the hold path | Important | **fix**: tests for the refund-and-hold branch (`email-limit-hold.test.ts`) and the give-up reason (`held-sends.test.ts`); the mock stays global because every send test would otherwise need a limit table |
| 5 | `email-limit.ts` | A failed settings read fell back to the defaults, so a throttled organisation could send past its cap | Nit | **fix**: the read goes through the database handle and throws, so the send is retried |
| 6 | `email-limit.ts` | The count is per organisation and domain, not per domain | Nit | **accept**: sending domains belong to one organisation (ADR 0036); platform mail has its own set |
| 7 | `email-limits.ts` | A limit could be saved for an id that is not an organisation | Nit | **fix**: 404 when the organisation does not exist; test |
| 8 | `email-limit.ts` | Fallback numbers repeated from the migration; restating comments | Nit | **accept** the fallbacks (the migration seeds the same numbers and the page edits them); the restating comments are removed |

## PR #777: monitoring, alerts, pause and docs

`/code-review high 777`, fixed in the commit after a2f91fcf.

| # | File | Finding | Severity | Disposition |
|---|---|---|---|---|
| 1 | `admin/email-deliverability.ts` | A manual resume was undone by the next hourly run while the rate was still high | Important | **fix**: resume leaves the pause alert open, so the job does not pause again; the alert clears when the rate recovers; test |
| 2 | `processors/email-deliverability.ts` | Alerts of an organisation that stopped sending stayed open forever | Important | **fix**: organisations with an open alert are judged too (zero sends clears it); test |
| 3 | `processors/email-deliverability.ts` | The alert was stored before the pause in separate statements, so a failed pause was never retried | Important | **fix**: the alert and the pause are one transaction |
| 4 | `processors/email-deliverability.ts` | A warning that grew into a pause left two open alerts | Nit | **fix**: opening an alert resolves the open alerts of the other level; test |
| 5 | job and `email-deliverability.ts` | Sends counted whole UTC days, bounces an exact 7 x 24 hours | Nit | **fix**: both start at the beginning of the same UTC day |
| 6 | `services/email-deliverability.ts` | The overview is not paged and the banner reads all of it | Nit | **accept**: staff-only, one row per organisation that sent this week; a paged list and a count endpoint are worth doing when the number of organisations makes it slow |
| 7 | `processors/email-deliverability.ts` | A failed staff email is not retried | Nit | **accept**: the banner and the page show every open alert; the failure is logged |
