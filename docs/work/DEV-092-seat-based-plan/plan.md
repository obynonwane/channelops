---
stage: plan
status: approved
spec: ./spec.md
intent: ./intent.md
author: Claude (for Obinna Johnson)
created: 2026-12-10
branch: feat/dev-092-seat-based-plan
---

# Plan: Seat-based plan with per-seat credit wallets

This plan builds the new plan in small steps that each ship on their own. First the wallet ledger, so credits can be counted safely. Then the staff settings, then removing the old plan limits. Then every send spends credits from the right wallet. Then admins can hand credits out and people can ask for them. Then real billing through a payment interface, with Flutterwave as the first provider, and last the customer screens, the credit set-aside and AI credits. Nothing breaks along the way, because there are no customers yet and the old balances are copied into the new wallets.

## Execution detail

### Files that change
api (migrations in `api/migrations/`, schema in `api/src/db/schema.ts`)
- `api/migrations/0077_credit_wallets_and_ledger.sql` (new): wallets, ledger, backfill from the four old credit accounts.
- `api/migrations/0078_credit_settings.sql` (new): credit types, rates, packs, per-org overrides, settings keys.
- `api/migrations/0079_credit_requests_and_holds.sql` (new): requests and holds.
- `api/migrations/0080_payer_and_seat_removal.sql` (new): payer columns, removal date, plan value `seat`.
- `api/migrations/0081_billing_provider_neutral.sql` (new): customers, subscriptions, invoices, billing events, billing settings.
- `api/migrations/0082_drop_old_plan_and_credit_columns.sql` (new, last PR): remove the old tables and columns once nothing reads them.
- `api/src/repositories/credit-wallets.ts`, `credit-ledger.ts`, `credit-settings.ts`, `credit-requests.ts`, `credit-holds.ts`, `billing-records.ts` (new): queries, each requiring `orgId`.
- `api/src/services/credits.ts`, `credit-reset.ts`, `credit-requests.ts`, `seat-removal.ts`, `seats.ts`, `pricing.ts`, `billing.ts`, `can-send.ts` (new); `services/announcement.ts`, `ack-reminders.ts`, `sms-retry.ts`, `wa-credits.ts`, `line-credits.ts`, `viber-credits.ts`, `email-quota.ts` (modified): send paths use the credit service.
- `api/src/services/payments/provider.ts`, `fake.ts`, `flutterwave.ts` (new): the `PaymentProvider` interface, a fake for tests, and the Flutterwave adapter.
- `api/src/routes/credits.ts`, `credit-requests.ts`, `pricing.ts` (new); `routes/billing.ts` (rewritten), `team.ts`, `announcements.ts`, `sms-credits.ts`, `whatsapp-credits.ts`, `line-credits.ts`, `viber-credits.ts`, `channels.ts`, `spaces.ts`, `branding.ts`, `archive.ts`, `agent-triggers.ts`, `scim.ts`, `connectors/*` (modified); `routes/admin.ts` (modified): credit settings, rates, packs, overrides, gifts, provider setting, audited.
- `api/src/middleware/plan-limits.ts`, `repositories/plan-limits.ts` (removed or reduced to the Enterprise-only checks).
- `api/eslint.config.mjs` (modified): no import of a payment provider outside `services/payments/`.
- `api/.env.example`, `deploy/backend.env.example` (modified): provider variables.

worker
- `worker/src/lib/credits.ts` (new, a copy of the spend functions with its own `db`), `lib/notify-org.ts` (add a `mandatory` option), `lib/can-send.ts` (new).
- `worker/src/processors/channel-dispatch.ts`, `announcement.ts`, `reminder.ts`, `retry.ts`, `ack-poll.ts` (modified): spend credits, check `assertCanSend`, hold instead of fail.
- `worker/src/processors/credit-reset.ts`, `billing-renewals.ts`, `seat-removals.ts` (new) and `worker/src/index.ts` (schedules).
- `worker/src/db/schema.ts` (modified): copies of the new tables the worker reads.

web
- `web/src/app/(app)/settings/billing/page.tsx` (rewritten), `settings/team-usage/page.tsx`, `settings/team/` removal screen (new or modified), `components/RequestCredits.tsx` (new), `settings/usage`, `sms`, `whatsapp-credits`, `line-credits`, `viber-credits`, `branding`, `agent-triggers`, `archive` (modified: remove tier text and hardcoded packs), `components/TrialBanner.tsx`, `web/src/app/pricing/page.tsx` (reads `GET /api/pricing`), `web/src/lib/api.ts`.

admin
- `admin/src/app/plan-configs/page.tsx` (replaced by price and billing settings), `credit-settings/page.tsx`, `payment-providers/page.tsx` (new), `orgs/` (overrides and gifts).

docs
- `SAAS_PRD.md` sections 14.1, 14.4, 16.4, 43.7, 47.7, 10.3 and `SAAS_PRD.html` (regenerated); `CLAUDE.md` pricing table and the locked payment line; `docs/adr/0020` and `0021` (flip to Accepted); `deploy/RUNBOOK` section for the provider keys and webhook.

### Order of work
Each PR starts from an up-to-date `main`. Steps within a PR run in order. Every step ends with the checks for the apps it touches: `npm run typecheck`, `npm run lint` (never raising `--max-warnings`), `npm run format:check`, and `npm test` (api tests with `ALLOW_REMOTE_TEST_DB=1` against the shared test database; the migration round trip on a throwaway local Postgres from the root `docker-compose.yml`, never on the shared one).

**PR 1: wallet ledger (requirements 5 to 9, 13 in part)**
1. Write failing tests for the credit service: a spend takes the allowance then the top-up, never goes below zero, two spends at once cannot spend the same credits, a refund restores them, every change writes one ledger row. Verify: the tests fail on `main` in the new test files.
2. Add migration 0077 (wallets, ledger, check constraints, backfill each org's old SMS, WhatsApp, Line and Viber balance into its reserve as top-up). Verify: up, down and up on a throwaway Postgres; `SELECT` shows balances equal the old accounts.
3. Add the repositories and the `credits` service (spend, refund, transfer, gift, reset period) using a row lock inside one transaction. Verify: step 1 tests pass.
4. Add the read-only `GET /api/credits` route and its Zod schema. Verify: route test for the org scope (another org's wallet is never returned).

**PR 2: staff settings (requirements 29 to 32 in part)**
5. Failing tests: only super admin can change a setting, a bad value is refused, each change writes an audit entry with the actor, old and new value. Verify: tests fail.
6. Migration 0078 with credit types, rates (absorbing the WhatsApp and Viber country rates), packs, per-org overrides and the settings keys. Verify: round trip.
7. Add the `pricing` service and the admin routes (price, annual discount, allowances, rates, packs, grace days, retry days, alert levels, overrides, gifts) through one audited helper; fix the missing actor in the existing plan-config entry. Verify: step 5 tests pass.
8. Admin app pages: price and billing, credit settings, org overrides and gifts. Verify: run the admin app and change a value; the audit page shows it.

**PR 3: remove the old limits (requirements 1 to 4, 35)**
9. Failing tests: connecting a 300th channel, a fourth seat and a second Space succeed; branding, own Telegram bot, archive and agent triggers work on any plan; SSO, SCIM and custom domain still need `enterprise`. Verify: fail on `main`.
10. Migration 0080 part one (`orgs.plan` value `seat`; no column dropped). Replace the caps and tier gates, add the `seats` service (active users, no deactivated, no pending invites), and remove the tier text from the api messages. Verify: step 9 tests pass.
11. Web: remove the upgrade banners, the tier text and the hardcoded plan tables from the web pages. Verify: run the web app and open settings, branding, agent triggers and usage in the browser (light mode).
12. Update `CLAUDE.md` (pricing table, locked payment line) and the PRD sections 14.1, 16.4, 10.3, then regenerate `SAAS_PRD.html`. Verify: `python3 build_prd_html.py` and the `prd-html` CI check.

**PR 4: spend in every send path (requirements 12 to 16)**
13. Failing tests: each of email, SMS, WhatsApp, Line, Viber debits the payer's wallet once per message at the rate in settings; a provider failure refunds; a short wallet sends nothing, names the credits short and the payer; a scheduled send that comes due while short is held, and the payer and Org Admins are told; a retry is paid by the original payer; an ack-reminder email is paid by the announcement's payer; a test send spends credits. Verify: fail on `main`.
14. Migration 0080 part two (payer columns, backfill with the creator). Move the credit checks in `announcement.ts` to the credit service and remove the duplicate checks in `wa-credits.ts`, `line-credits.ts`, `viber-credits.ts` and `email-quota.ts`. Verify: api tests for the send path pass.
15. Replace the worker's SMS charge with the credit service (debit before the provider call, refund on failure) and add debits for the other types and for ack-reminders and reminders. Verify: worker tests for the dispatch and retry paths pass, and the old negative-balance case no longer happens.
16. Remove the old per-type balance tables from reads (kept in place until PR 12). Verify: `grep` shows no code reads the old `*_credit_accounts` tables outside migrations.

**PR 5: reserve, transfers and requests (requirements 19 to 22)**
17. Failing tests: only an Org Owner or Org Admin can buy, move or take back; moving allowance keeps the period end; a top-up cannot be taken back; a request creates a count and an email, and approving moves credits from the reserve. Verify: fail.
18. Migration 0079 part one (requests). Add the request service, the transfer routes and the `credit_request` notification event (a new row on the preferences page and in `notify-org`). Verify: tests pass.
19. Add the `mandatory` option to `notifyOrgAdmins` (a test proves it ignores the preferences). Verify: worker test.

**PR 6: billing core and the provider interface (requirements 24 to 27, 37 to 40)**
20. Failing tests with the fake provider: seat added mid-period is charged the remaining share; a removal changes nothing until the period ends; renewal charges the right amount for monthly and annual; a failed charge retries on the configured days, emails the Owner and every Org Admin, and after the grace period sets read-only; payment clears and the held scheduled sends run within an hour; a repeated webhook is handled once; a webhook with a bad signature is refused. Verify: fail.
21. Migration 0081. Add the `PaymentProvider` interface, the fake, the `billing` service, the daily renewal and retry job, `assertCanSend`, the webhook route and the contract test suite. Add the lint rule that keeps provider names inside `services/payments/`. Verify: step 20 tests and the contract suite pass; lint passes.
22. Call `assertCanSend` from the api send path, the worker dispatch, reminders, retries and the ack-reminder job. Verify: a test per path shows a read-only org sends nothing on any channel, including Telegram.
23. Add the admin setting `active_payment_provider`, and a page that shows subscriptions per provider. Verify: a test shows a provider cannot be disabled while it has subscriptions.

**PR 7: Flutterwave adapter (requirements 20, 25, 38, 41)** (starts after the owner has confirmed concerns 9 to 11 with Flutterwave and supplied test keys)
24. Read the live Flutterwave documentation for the chosen API version and record the endpoints, signature check and test cards in `notes/flutterwave.md`. Verify: the note exists and names the version.
25. Failing tests that run the contract suite against the Flutterwave adapter with mocked HTTP: checkout that saves a method, a charge on a saved method, a payment-method update, a refund, a good and a bad webhook signature, and a payment confirmed by lookup. Verify: fail.
26. Implement the adapter and its env variables in each `.env.example`; document the webhook URL in the RUNBOOK. Verify: tests pass; then, with test keys, one real sandbox payment and one failed payment run end to end in a browser and the ledger and invoice rows match.

**PR 8: seats, allowance reset and removal (requirements 10, 11, 17, 18)**
27. Failing tests: the daily job expires the allowance and sets the new one once per period, even if it runs twice; a new seat gets the full allowance for the current period; a removal asks for an answer for each scheduled send and reminder; at the end of the period the top-ups move to the reserve and the allowance ends. Verify: fail.
28. Add the reset job, the wallet creation on invite accept, and the removal service, route and job. Verify: tests pass.

**PR 9: customer screens (requirements 32 to 34)**
29. Build the billing page, the team usage page (admin only), the "Request credits" button, the removal screen, and the pricing page reading `GET /api/pricing`; remove the hardcoded pack lists. Verify: run the web app and walk through buying a pack, requesting credits, approving, and removing a seat, in light mode; check adjacent pages for visual regressions.

**PR 10: set-aside credits (requirement 23)**
30. Failing tests: scheduling an SMS or WhatsApp send sets credits aside and a send that cannot be covered is refused at scheduling; running, cancelling and reassigning release or move the hold. Verify: fail.
31. Migration 0079 part two (holds) and the hold logic in the credit service. Verify: tests pass.

**PR 11: AI credits (requirement 5, 12 for AI)**
32. List every place that calls the AI SDK in api and worker and write it in `notes/ai-call-sites.md`. Verify: the note lists each call site with its model tier.
33. Failing tests, then charge each call by model tier from the rates setting, refusing it with a plain message when the wallet is short. Verify: tests pass.

**PR 12: cleanup (requirement 35, 36)**
34. Migration 0082 drops the four old credit tables, the tier rows and the override columns on `orgs`, and the monthly usage counters. Verify: `grep` shows nothing reads them; round trip on a throwaway Postgres.
35. Flip ADR 0020 and 0021 to Accepted if not done, finish the PRD and `CLAUDE.md` updates, and set this plan to `done`. Verify: the `process` workflow passes.

### Pull requests
1. Wallet ledger (carries these docs: intent, spec, plan, ADRs). Gate: the credit service tests and the migration round trip.
2. Staff settings. Gate: audit and role tests, admin run.
3. Remove old limits, update `CLAUDE.md` and the PRD. Gate: browser check and the `prd-html` check.
4. Spend in every send path. Gate: send-path tests in api and worker.
5. Reserve, transfers and requests.
6. Billing core, provider interface and read-only.
7. Flutterwave adapter. Gate: the owner's confirmation with Flutterwave and a sandbox payment.
8. Seats, allowance reset and removal.
9. Customer screens. Gate: browser walk-through.
10. Set-aside credits.
11. AI credits.
12. Cleanup and final docs.

The order can change if the owner prefers: 7 and 9 depend on 6, and 4 depends on 1 and 2. Every PR is opened, reviewed with `/code-review`, and merged by the owner, one at a time. Each PR is a `feat/` branch from the latest `main`, and PR 1 also carries this unit's branch and documents.

### Risks and mitigations
- Two sends spending the same credits -> the wallet row lock inside one transaction, the check constraints, and a concurrency test in step 1.
- A webhook delivered twice, or forged -> signature check on the raw body, a lookup with the provider before giving value, and `billing_events` unique on provider and event id.
- A send path forgets the credit or read-only check -> `assertCanSend` and the credit service are the only way to send, a test per path, and a grep check in step 16.
- Large surface and many lint ceilings -> small PRs; complexity and function-length warnings are never raised, new code stays under the limits, and a PR that removes warnings lowers the ceiling.
- Existing tests rely on plan gates or old balances -> each such test changes in its own commit with a justification in the PR, as the process requires.
- Flutterwave details unconfirmed -> PR 7 starts only after the checks in concerns 9 to 11 and a read of the live docs (step 24); the interface and the fake provider mean PRs 1 to 6 do not wait.
- Migration numbering: five numbers are already used twice -> new files start at 0077, and a CI check or the migration runner test proves they replay on an empty database.
- Allowance reset run twice or missed -> reset by period key, idempotent, with a test that runs it twice and a test that catches up after a missed day.
- Money in tests -> tests never call a live provider; the one sandbox run in step 26 uses test keys only, and is recorded in the PR.

### Proof
- Requirements 5 to 9 and 13: credit service tests (step 1) and the migration round trip.
- Requirements 1 to 4 and 35: step 9 tests and the browser check.
- Requirements 12 to 16: step 13 tests in api and worker.
- Requirements 19 to 22: step 17 tests.
- Requirements 24 to 27 and 37 to 40: step 20 tests and the contract suite.
- Requirements 25, 38 and 41: step 25 tests and the sandbox run.
- Requirements 10, 11, 17 and 18: step 27 tests.
- Requirements 29 to 32: steps 5 and 8, and the pricing page in step 29.
- Requirement 23 and AI: steps 30 and 33.
- Manual: run `web`, `api`, `worker` and `admin` locally, buy a pack with the fake provider, spend credits on an SMS send, let the grace period lapse with a test clock, and watch a Telegram send stop in read-only mode and resume on payment.

## Deviations log
- 2026-12-10 (PR 1): the copy of old SMS, WhatsApp, Line and Viber balances into each org's reserve moves from migration 0077 to the migration of PR 4, the PR that makes the send paths use the wallets. Until then the old routes still change the old tables, so a copy made now would be stale. This changes the spec's data note for 0077.
- 2026-12-10 (PR 1): `credit_ledger.actor_user_id` has no foreign key, because the append-only trigger would stop a user delete from nulling it. `credit_ledger.allowance_period_end` is added so a refund after the monthly reset does not bring expired allowance back. A spend whose reference already has unrefunded credits is treated as paid, so a retried send is not charged twice. All three come from the code review of PR 1.
- 2026-12-10 (PR 2): migration 0078 seeds the price at 0 (meaning not set), every allowance at 0, and default rates of 1 credit for email, SMS and Line (country XX, category default), so no price or allowance is chosen in code. The old SMS literal of 1 credit is kept as a rate row. WhatsApp and Viber rates are copied from the old country-rate tables, which stay until PR 12. Staff-setting writes and their audit entry share one transaction, so `appendAdminAudit` and `grantCredits` now accept a transaction. The admin routes sit in `routes/admin-credit-settings.ts` because `routes/admin.ts` is already over the file-size limit. The public `GET /api/pricing` route moves to PR 9 with the pages that read it.
- 2026-12-10 (PR 3): the seat-plan migration is `0079_seat_plan` (a new `plan_configs` row `seat`, copied from Growth, with no cap on channels, seats or Spaces), because 0079 was the next free number. The migrations planned as 0079 to 0081 move up by one. Existing orgs keep their stored plan value: the old gates are gone, so the value no longer changes behaviour, and the simulated checkout now assigns `seat`. The orgs-plan consolidation is left to PR 6 with real billing. Requirement 3 said SSO and SCIM stay Enterprise only, but nothing in the code gates them today, so this PR enforces Enterprise for a custom domain only (`requireEnterprise` is ready for the other two). The Billing and Pricing pages still show the old tier cards until PR 9 rebuilds them. The credit-block routes (`/api/sms-credits` and the others) and the email quota are unchanged until PR 4. Six existing tests changed: gate tests for the removed checks were deleted or rewritten, and the plan value `pro` became `seat` in two. The api lint ceiling goes from 107 to 105 and the web ceiling from 231 to 229, as the cleanup removed warnings.
- 2026-12-10 (PR 4, split in two): the owner chose that spending is off until staff switch it on, so there is a new staff setting `credits_enforced` (off by default, in the "Price and credits" page, audited) and a send checks and spends nothing while it is off. PR 4 is split: **4a (this PR)** is the api side (migration 0080 with the payer columns and the switch; the payer check before a live or test send when the switch is on; the old WhatsApp, Viber, Line, email and SMS pre-send checks stay and run only while the switch is off, in `legacy-send-checks.ts`). **4b** is the worker side, and it also copies the old balances into each org's reserve (that copy left 0080 after review, because the old tables and the worker still spend the old balances until 4b) and removes the legacy checks: spend before each provider call, refund on failure, replace the SMS compare-and-swap, charge a retry to the original payer. Held-and-notified scheduled sends move to PR 5, which adds the mandatory notification. Charging ack-reminder emails and reminders, and moving the old `/api/*-credits` routes off the old balance tables (step 16), move to 4b. Until 4b ships, switching credits on checks the payer before a send but the worker does not yet charge per message, so the switch must stay off outside tests. Also: the payer check runs before the status changes, so a refused send leaves the announcement as it was; the old SMS check changed the status first. The api lint ceiling stays at 105 (no warning count change).
- 2026-12-10 (PR 4b): the worker pays each message before the provider call and refunds a failed one for email, SMS on ChannelOps's own number, WhatsApp, Line and Viber, in the first send, in `channel-dispatch` (retries, local-time sends) and for the overdue-confirmation nudge emails; a test send pays too. A short wallet fails that channel's delivery row with the plain reason and is not retried. Reminders (Slack, Telegram, Discord) and escalation emails to the organisation's own contacts cost no credits, so they are not charged. The reference is `send:<announcement>:<channel>` (a test send adds a timestamp so a repeated test is charged each time), which is also what makes a retried job charge once; a retry reads the announcement's payer, so the original payer pays. The legacy checks and the old SMS balance debit stay while `credits_enforced` is off (sends work as today); they and the old tables go in PR 12, when the switch becomes permanent. Step 16 (move the old `/api/*-credits` routes and web pages off the old tables) moves to PR 9 with the customer credit screens, which replace them. Migration 0081 copies the old balances into each org's reserve (it left 0080 after review); balances spent from the old tables between 0081 and the switch being turned on are not taken off the reserve, which is harmless while there are no customers. The worker has no migrations, so its wallet test runs against a local Postgres only when `WORKER_TEST_DATABASE_URL` is set; CI runs the mocked tests. Two worker test files changed: `sms-channel-dispatch.test.ts` mocks the switch as off. The worker lint ceiling stays at 64. After review: the switch is read through the send's own database connection (not `getSystemSetting`, which opens a new connection each call) and a failed read throws; a message the provider accepted is not refunded if a later write fails. `sms-channel-dispatch.test.ts` and `ack-poll-email.test.ts` mock the charge module.
- 2026-12-11 (PR 5, split in two): **5a (this PR)** is the api and the notifications page; **5b** is the worker. 5a adds migration 0082 (`credit_requests`), `POST /api/credits/transfers` with two kinds (`reserve_to_person` and `allowance`, between two people), and the requests routes under `/api/credits/requests` (ask, list, approve with an optional different amount, decline). Moves and decisions are for Org Owners and Org Admins; anyone can ask, and a member sees only their own requests. The `credit_request` event is a new row on the notifications page (on by default). The email is sent from the api (`credit-request-email.ts`) because the request is made there, so the worker's `notifyOrgAdmins` is not used; an admin who saved preferences without the event is left out, as in the worker. There is no route that takes a top-up back from a person: only unspent allowance moves between people, and a move into a wallet whose allowance ends on a different day is refused (a wallet has one period end). Expired allowance is not moved. Buying a pack with a card stays in PR 7: when the reserve is short, approving answers 409 with how far it is short and the request stays pending. **5b** adds the `mandatory` option to the worker's `notifyOrgAdmins` (step 19), holds a scheduled send that cannot be paid (instead of failing the delivery) and notifies the payer and every Org Admin, and notifies about a nudge skipped for lack of credits. The request count is `pendingCount` in `GET /api/credits/requests`; the screens that show it are in PR 9. Lint ceilings are unchanged (api 105, web 229). After review: migration 0082 also adds `credit_request` to the saved email events of admins who already had preferences, and to the column default, so the event is on for everyone as the page says; one waiting request per person and credit type (a second answers 409); the shortage message no longer mentions buying a pack (not built until PR 7) and says "the team's shared credits"; a move of allowance is refused when the receiver's allowance period is still running and ends on a different day, even with an empty balance (the receiver keeps their own period); approving a request from someone who has left answers 409 "Decline the request".
- 2026-12-11 (PR 5b): `notifyOrgAdmins` takes a fifth argument `{ mandatory, alsoUserIds }`: `mandatory` ignores the saved preferences, and `alsoUserIds` adds people who are not admins (the payer) in the same query. A scheduled send (an announcement with `send_at`) whose payer is short is now **held** (`delivery_log.status = 'held'`, with the reason in `error`) instead of failed, in the first send and in `channel-dispatch`; the payer and every Org Owner and Org Admin get one mandatory email per announcement (not one per channel). A new repeatable job `held-sends` (every 15 minutes, `processors/held-sends.ts`) sends held messages again through `processChannelDispatch`; a send still short stays held without telling anyone again, and one held for more than 7 days (counted from `send_at`) is failed with a plain reason, so an old message does not go out weeks late. That 7-day limit is not in the spec; it is my conservative choice and is easy to change (`HELD_FOR_DAYS`). A send that was not scheduled (sent on approval) is still failed, because the api refuses it up front when the payer is short. The nudge skipped for lack of credits now tells the payer and every admin once: migration 0083 adds `announcement_acks.credit_short_notified_at`, set when the notice goes out and cleared when a nudge is sent. A held message shows the status `held` in the delivery list, which the screens do not name yet (PR 9). Worker lint stays at 64, api at 105. After review: a held message counts as unfinished when the announcement is checked for completion, so `announcement.sent` goes out once, when the last held message is settled; a test send is never held; the nudge notice is once per announcement (every overdue partner's row is marked when the notice goes out), not once per partner; the sweep reads the oldest held messages in batches of 200 until none are left, and gives up on those held over 7 days in a separate pass that tells the payer and admins; two channels that run at the same moment tell people once (a lock per announcement); the delivery status comment lists `held`. Not done: a message given up after 7 days does not fire the `announcement.sent` webhook or the failure summary if it was the last one to settle, and the stats screens count `held` nowhere (PR 9).
- 2026-12-11 (PR 6, split in two): **6a (this PR)** is the data and the logic that do not need a clock: migration 0084 (`billing_customers`, `subscriptions`, `invoices`, `billing_events`, and the setting `active_payment_provider`, empty until staff choose), the `PaymentProvider` interface and a registry (`services/payments/`), the `billing` service (prices, the share of a period for a seat added part-way, checkout, charge for added seats, renewal, and settling a paid invoice), the webhook route `POST /webhooks/billing/:provider` (signature on the raw body, each event handled once, a payment believed only after the provider confirms it by our reference and the amount matches), the fake provider and the contract suite (test helpers: a real adapter in PR 7 runs the same suite with its HTTP mocked), and the lint rule that keeps the names `stripe` and `flutterwave` inside `services/payments/`. **6b** is what needs a clock and touches every send path: the daily renewal and retry job (retry days, mandatory failure emails, grace period, `readOnlyAt`), `assertCanSend` and its calls, held sends released after payment, and the admin provider setting and page. Decisions in 6a: a year costs the seat price times (12 minus the discount months), and a subscription keeps the price per seat it was created with; a seat added part-way is charged for the rest of the period and counted straight away, a removal changes nothing until the renewal, which charges for the seats there are then; a seat added in the last moments of a period (a share that rounds to nothing) is counted with no invoice; a payment the provider reports as still pending leaves the invoice open for the webhook. The old `/webhooks/stripe` stub and the old simulated billing routes stay until the cleanup PR; one old Stripe call in the admin route carries a lint disable with its reason. Nothing calls `startSubscriptionCheckout`, `chargeForAddedSeats` or `renewSubscription` yet: the screens are PR 9, the invite-accept hook PR 8 and the job 6b, so no real payment can happen from this PR (no provider is registered outside tests). Lint ceilings are unchanged (api 105). After review (6a): a payment the provider does not confirm yet answers 503 and stores nothing, so the provider's next delivery is handled afresh (a confirmed payment of a different amount is logged and ignored); an invoice is settled once however the payment is reported (the charge call and the webhook can both arrive); a payment that succeeds after an earlier attempt failed is settled; a charge for added seats or a renewal is planned while holding the subscription row and is refused while one of that kind is waiting for its payment, and a renewal is refused before the period ends; a payment method update has its own reference table (`billing_method_updates`, in migration 0084) so the new method is saved; a full refund marks the invoice `refunded` (a partial refund is not recorded yet); an Enterprise organisation keeps its plan when it pays; the billing day is kept after a short month (`subscriptions.anchor_day`); a signup subscription starts when the payment is settled, not when checkout opened; checkout fails with a plain message when the discount leaves no price, and an invoice whose payment page could not be opened is marked failed.
