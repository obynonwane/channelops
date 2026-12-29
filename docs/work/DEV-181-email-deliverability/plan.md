---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-29
branch: feat/dev-181-email-deliverability
---

# Plan: Protect email deliverability

Six pull requests, in the order that removes the most risk first. First, announcement email stops going to addresses that bounced,
complained or unsubscribed. Then unsubscribing really works, repeated failures suppress an address and repeats count once. Then replies
and platform mail are tracked and a reply is no longer dropped wrongly. Then customers see whether their domain is trustworthy and confirm
consent. Then a new domain ramps up its daily volume, with every limit editable by staff. Last, staff see rates, get alerts, and can pause
an organisation. Proposed numbers start as seeded settings. ADR 0041 flips to Accepted when you approve this plan.

## Execution detail

### Files that change
PR 1, block list on the email path (a fix; its failing test is committed first and alone):
- `worker/src/processors/channel-dispatch.ts` (modified): skip a blocked address on the email path, as the SMS path does. A shared helper in `worker/src/lib/` (new) holds the check for both.
- `api/src/repositories/block-list.ts` (modified): store addresses lower-case.
- `worker/src/__tests__/channel-dispatch-email-suppression.test.ts` (new), `api/src/__tests__/block-list-case.test.ts` (new).

PR 2, unsubscribe, event dedupe, soft bounces:
- `api/migrations/0136_email_events_dedupe.sql` (new): `email_bounces.event_id`, `from_domain`, `complaint` type, unique index.
- `api/src/services/email-events.ts`, `repositories/email-bounces.ts`, `services/email-providers/{provider,ses-events,resend}.ts` (modified): event id kept, domain kept, complaint recorded, soft-bounce rule.
- `api/src/services/unsubscribe-token.ts` (new), `routes/unsubscribe.ts` (modified), `worker/src/senders/email.ts` and the worker token copy (modified), `web/src/app/unsubscribe/[token]/page.tsx` (modified).
- Tests: `email-events-once.test.ts`, `soft-bounce-suppression.test.ts`, `unsubscribe-one-click.test.ts`, worker sender test.

PR 3, replies and platform mail, DMARC policy:
- `api/src/services/reply-dispatcher.ts`, `services/email-domains.ts`, `services/email-providers/{ses,ses-inbound,provider}.ts` (modified): provider and tenant by the sending domain; platform configuration set; policy-aware rejection.
- `api/migrations/0137_inbound_sender_unverified.sql` (new); `web` conversation note; `api/.env.example`, `worker/.env.example`, deploy env lists: `SES_PLATFORM_CONFIGURATION_SET`.
- Tests: `reply-dispatcher-provider.test.ts`, `ses-inbound.test.ts` additions, web test for the note.

PR 4, domain readiness and consent:
- `api/src/services/email-domain-checks.ts` (new), `routes/email-domains.ts` (modified): `checks` on the dns answer; `web/src/app/(app)/settings/email-domains/page.tsx` (modified).
- `api/migrations/0138_channel_consent.sql` (new); channel create and import routes and services (modified); web add and import screens (modified).
- Tests: `email-domain-checks.test.ts`, `email-contact-consent.test.ts`, role-matrix additions, web tests.

PR 5, daily limits and the settings page:
- `api/migrations/0139_email_daily_sends_and_limits.sql` (new): `email_daily_sends`, seeded `system_settings` keys.
- `api/src/services/email-limits.ts`, `repositories/email-daily-sends.ts`, `routes/admin-deliverability-settings.ts`, `services/staff-settings.ts` use (new or modified); worker `lib/email-limit.ts` and `channel-dispatch.ts` (modified): atomic claim, hold, delayed retry.
- `admin/src/app/deliverability-settings/` (new).
- Tests: `email-limits.test.ts` (ramp, atomic claim, override, held and sent next day), admin route role tests, worker test.

PR 6, monitoring, alerts and pause (closes the unit):
- `api/migrations/0140_email_alerts_and_pause.sql` (new): `email_deliverability_alerts`, `orgs.email_paused_at`, `email_paused_reason`.
- `api/src/services/email-deliverability.ts`, `routes/admin-deliverability.ts` (new); `worker/src/processors/email-deliverability.ts` and its repeatable registration (new); staff email through the existing platform mail.
- `admin/src/app/deliverability/` (new), `admin/src/app/layout.tsx` (modified): banner; the organisation page shows the pause state and buttons.
- `deploy/ses/README.md` (modified): the owner's steps (DNS, DMARC, Postmaster Tools, warm-up); `SAAS_PRD.md` and its HTML, `CLAUDE.md` data model (modified); `docs/adr/README.md` ADR 0041 Accepted; plan `done`.
- Tests: `email-deliverability.test.ts` (rates, minimum sends, warn, auto-pause, switch off, resume, isolation), admin route role tests, worker job test.

### Order of work
1. Plan approved; ADR 0041 flips to Accepted in the same commit. Verify: `git log`; the index lists 0041 as Accepted.
2. PR 1. Commit the failing tests alone, then the fix. Verify: the new worker and api tests; the failing commit fails on `main`.
3. PR 2. Migration, then events (once, soft-bounce rule), then the signed one-click unsubscribe. Verify: `cd api && npm test -- email-events soft-bounce unsubscribe`; migration up, down, up on a throwaway Postgres.
4. PR 3. Reply and platform mail routing, then the DMARC policy rule. Verify: the reply-dispatcher and inbound tests.
5. PR 4. The checks, then consent in api and web. Verify: tests, and open Email domains and the contact screens in the browser (light mode).
6. PR 5. Limits service and migration, the worker hold and retry, then the settings page. Verify: tests; set a low limit on a test organisation and watch a send held and then sent the next day (clock moved in the test).
7. PR 6. Monitoring job, alerts, pause, the pages and docs. Verify: tests; in the browser, raise a test organisation's bounces over the threshold and see the banner, the alert and the pause.
8. Each PR closes with the lint ceilings (api 92, worker 60, admin 28, web 204), duplicates, `env-example`, `/code-review`, merge on green. Plan `done` in PR 6.

### Pull requests
- PR 1: block list on the email path (steps 2). Gated by its failing-test-first commit.
- PR 2: unsubscribe, event dedupe, soft bounces (step 3). Needs PR 1 merged.
- PR 3: replies, platform mail, DMARC policy (step 4).
- PR 4: domain checks and consent (step 5). Changes the api contract (web released with it).
- PR 5: limits and settings (step 6).
- PR 6: monitoring, alerts, pause, docs (step 7). Closes the unit.

### Risks and mitigations
- A limit held too tightly delays real announcements -> seeded start values are the accepted ones, staff can raise them, the held note says why, and per-organisation overrides exist.
- A false alarm auto-pauses a customer -> minimum sends, two-level thresholds, a switch, and a one-click resume.
- Signed unsubscribe tokens break links already sent -> old tokens keep working for 90 days.
- Atomic claim under many workers -> one conditional update; a test with parallel claims.
- Several migrations in one unit -> each additive with a DOWN; NOT NULL columns have defaults.
- The consent field breaks API clients -> stated in the spec and the PR; released together.
- Reading the code mis-states something -> each PR checks the code it changes before it relies on this plan; differences go in the Deviations log.

### Proof
- Tests: requirements 1 by PR 1's tests; 2 to 6 by PR 2 and 3; 7 and 8 by PR 4; 9 and 10 by PR 5; 11 to 13 by PR 6 and 5; 14 by review of `deploy/ses/`; 15 by the layering lint, the provider-names test, the `env-example` job and two-organisation tests.
- Manual: browser checks in PRs 4 to 6 as above. Not verified: real mailbox-provider behaviour, real SES rates, and the owner's AWS and DNS steps.

## Deviations log

- PR 1: the plan named the dispatcher's email path. The main send in `worker/src/processors/announcement.ts` also sends email and SMS directly, so the block-list check sits there too, and a suppressed delivery in the dispatcher now completes the announcement when it was the last one waiting. Four existing announcement tests got a `blockList` read in their fake database (own commit).
- PR 2: the migration is two files, `0136_email_events_columns.sql` (columns and the two soft-bounce settings) and `0137_email_events_indexes.sql` (`-- NO TRANSACTION`, the unique index and the address index built concurrently, ADR 0035). Every later migration in this plan moves up by one (PR 3 is 0138, PR 4 0139, PR 5 0140, PR 6 0141).
- PR 2: Resend's event id is now `<svix id>:<address>`, as SES's already was, because one Resend event can name several recipients and a shared id would drop all but the first. The claim of an event id and the block it causes run in one transaction, so a failure after the claim does not lose the block. Unsigned unsubscribe links are read until 2027-03-31 (a fixed day, about 90 days after this work), not 90 days from release.
- PR 2: existing tests changed, each justified in the PR: the three webhook tests' fake database gained a `transaction` and a row-returning insert; two complaint assertions now expect the complaint to be recorded (spec 2); `unsubscribe.test.ts` is rewritten for the token route (the old body route with address and organisation id is removed because anyone could forge it); the worker sender tests stub `BETTER_AUTH_SECRET` and one pattern allows the dot in a signed token.
- PR 2: the two soft-bounce settings are named `email_soft_bounce_count` and `email_soft_bounce_days`, not the dotted names in the spec, to match the existing flat setting names. They are edited on the deliverability page added in PR 5.
- PR 3: the DMARC rule reads SES's `dmarcPolicy` on the receipt. A failed check with policy `none` is kept and flagged; with `quarantine`, `reject` or no policy given it is rejected as before. A virus is always rejected. Resend gives no policy, so its rule is unchanged. The invite path still uses the organisation's older single sending domain (always Resend) and is not changed.
- PR 3: the reply now picks the provider and tenant from the verified sending domain of the connection's from address (`api/src/services/sending-identity.ts`); a reply from an address on none of the organisation's verified domains is platform mail.
- PR 3: not checked in a browser: the new note on a reply ("We could not confirm who sent this") is one more tag in an existing row and is covered by a component test.
- PR 2 (recorded late): the one-click unsubscribe route is `POST /api/unsubscribe/:token`, not `/api/unsubscribe/one-click/:token` as the spec wrote it.
- PR 4: who confirmed consent and when sit on the channel (`channels.consent_confirmed_by`, `consent_confirmed_at`, migration 0139), because a contact is a channel row. Both email-contact routes (JSON and CSV) now refuse a request without `consentConfirmed`, so the api and web are released together. Contact lists that came in before this have no consent record and are not changed.
- PR 4: the domain checks read the provider's own records for signing and return address and look up SPF and DMARC over DNS (`dns-lookup.ts`). The api test setup replaces the DNS lookup so no test reaches the network. A lookup that fails reports "could not check", not a fault.
- PR 4: existing tests changed to send `consentConfirmed` (`email-contacts`, `import-route`, `audience-add-routes`, `role-route-matrix`), each only for the new contract.
- PR 4: not checked in a browser: the consent tick box and the checks list need a signed-in session and a provider-backed domain, which the local database lacks; both are covered by component tests (`domain-checks-and-consent.test.tsx`) and the api route tests.
- PR 5: the settings are flat keys like the soft-bounce ones: `email_limit_start_per_day`, `email_limit_growth_factor`, `email_limit_max_per_day`, and `email_limit_org_<org id>` for one organisation (not the dotted names in the spec). The soft-bounce settings are edited on the same page, so the page is "Email sending limits" at `/deliverability-settings`; the pause and alert thresholds join it in PR 6.
- PR 5: a held delivery is not retried by a new delayed job at 00:05 UTC. The existing held-sends sweep (every 15 minutes) tries it again and it goes out within 15 minutes of the day turning over. The sweep now also retries a delivery held by the limit when the announcement has no send time, and never gives one up after 7 days (the limit grows each day it sends).
- PR 5: the limit is claimed in `worker/src/lib/email-limit.ts` around the provider call in both send paths (`channel-dispatch.ts` and `announcement.ts`); over the limit the send throws `EmailLimitReached`, `settleFailedSend` refunds any credit charge and holds the delivery, and a send that fails after the claim gives its place back. A test send is never limited. The worker tests get a shared setup (`src/__tests__/setup.ts`) that lets every send through, so existing tests did not change; `email-limit.test.ts` and `email-limit-db.test.ts` use the real code (the database test runs only against a local database).
- PR 5: not checked in a browser: the admin page needs a staff sign-in that the local setup lacks; the route is covered by `admin-deliverability-settings.test.ts` (roles, validation, audit) and the page follows the existing credit-settings sections.
- PR 5 (after review): email pays after its place under the daily limit is taken, so a held delivery charges nothing; a delivery held for the limit now gives up after 7 days like the others (the notice names the limit); the limit settings are read strictly so a failed read retries the send.
- PR 6: the alert thresholds, the automatic-pause switch and the alert recipients sit with the limits on the Email sending limits page (flat keys `email_alert_warn_bounce_rate`, `email_alert_warn_complaint_rate`, `email_alert_pause_bounce_rate`, `email_alert_pause_complaint_rate`, `email_alert_min_sends`, `email_alert_auto_pause`, `email_alert_recipients`). A bounce rate counts hard bounces; soft bounces already block an address after three in the window.
- PR 6: a paused organisation's email goes through the same hold as the daily limit (`EmailHeld`); the held-sends sweep sends it within 15 minutes of a resume, and gives up after 7 days with a notice that names the pause. The organisation's page in the admin app is not changed (it is 1,500 lines and at its lint ceiling); the pause state and the buttons are on the Email deliverability page instead, and any staff login may pause or resume (settings stay super admin).
- PR 6: the alert email to staff is one message per hourly run, sent through the platform mail path; the admin banner and the page read the open alerts. No Slack, as the spec says.
- PR 6: not checked in a browser: the Email deliverability page, the banner and the new settings section need a staff sign-in the local setup lacks. The routes are covered by `admin-deliverability.test.ts`, the job by `email-deliverability-db.test.ts` against a local database (it skips when the database is not local), the rules by `email-deliverability-rules.test.ts`.
- PR 6 (after review): a manual resume leaves the pause alert open (it clears when the rate recovers), so the next hourly run does not undo it; the alert and the pause are stored in one transaction.
