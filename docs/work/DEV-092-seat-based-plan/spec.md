---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for Obinna Johnson)
created: 2026-12-10
---

# Spec: Seat-based plan with per-seat credit wallets

Every customer gets every feature and pays for seats (people with a login). What costs money per use (email, SMS, WhatsApp, Line, Viber, AI) is paid with credits held in a wallet for each seat. Staff set every price, allowance, credit cost and pack in the admin app. Billing is only simulated today, so this unit builds real billing that does not depend on one payment company: ChannelOps owns the seat and renewal logic, and a payment provider (Stripe, Flutterwave or another) only takes payments through a small interface. The active provider is an admin setting. The unit ships as several PRs, ledger first.

## What the code does today (checked on `main`)
- Billing is simulated (`api/src/routes/billing.ts`). No Stripe call is made, the webhook does nothing, and "buy credits" adds credits with no payment.
- Plan gates are inconsistent. Caps and feature lists are hardcoded in `api/src/middleware/plan-limits.ts`, and a bug there (`f in ({} as Record…)`) makes the database `features` always ignored. A second `getOrgPlan` in `repositories/plan-limits.ts` ignores org overrides. Only three features are ever checked.
- Credits are one balance per org for SMS, WhatsApp, Line and Viber. Email and AI have no wallet and AI has no metering. WhatsApp, Viber and Line credits are checked at send time but never debited (`deductWaCredits` and `deductLineCredits` have no callers). The worker's SMS charge happens after the send, with a compare-and-swap that can still write the ledger row when it loses, so a balance can go negative.
- `orgs.paymentFailedAt`, `paymentFailureCount` and `readOnlyAt` exist and are never read or written. The only send block is for an expired trial in `services/announcement.ts`, not in the worker, scheduled sends, reminders or retries.
- A seat is a row in `users` for the org. The count includes deactivated users and is checked only when inviting, not when an invite is accepted.
- The admin app already edits `plan_configs` and `system_settings`. The plan-config audit records no actor, and the credit allowances and reservation costs can be changed only by a migration.
- Migrations are at 0076. Numbers 0026, 0042, 0043, 0054 and 0055 are already used twice, so new files start at 0077.

## Requirements

**Plan and limits**
1. The only limits are seats and credits. Channel, Space and seat-cap checks (`checkChannelLimit`, `checkSpaceLimit`, `checkSeatLimit`, `assertChannelLimit`) are removed. Adding a member creates or changes a billed seat and never refuses it for a cap.
2. Every feature gated by plan today is open to every customer: own Telegram bot, bot branding, display name and logo, message archive, agent triggers, approval workflow, Spaces, subdomain URL. Their upgrade messages and the web pages' tier text are removed.
3. SSO, SCIM, custom domain and the SLA stay Enterprise only. An org's plan is one of `trial`, `seat` or `enterprise`. `starter`, `pro`, `growth` and `scale` are no longer assigned.
4. A seat is a `users` row for the org with no `deactivatedAt`. A pending invite is not a seat until accepted. The count is checked in one place (a service), used by billing and by the team page.

**Credits and wallets**
5. There are six credit types: `email`, `sms`, `whatsapp`, `line`, `viber`, `ai`. Sends on Slack, Teams, Telegram and Discord use no credits.
6. Every seat has one wallet per credit type. Each wallet has two buckets: `allowance` (resets monthly, expires) and `topup` (never expires). Each org has one reserve wallet per credit type, with only a `topup` bucket.
7. A bucket never goes below zero. This is enforced by a database check constraint and by taking the wallet row lock before every change.
8. Every change to a balance is an append-only ledger row with: org, wallet, credit type, bucket, signed amount, balance after, reason, a reference (announcement, reminder, order, request or person), who did it, and when. Reasons: `allowance_reset`, `allowance_expiry`, `purchase`, `spend`, `refund`, `transfer_in`, `transfer_out`, `gift`, `seat_removed`, `hold`, `hold_release`.
9. A spend takes from `allowance` first, then `topup`.
10. The allowance period is anchored to the org's subscription start date (the same day each month, in UTC). A daily worker job expires every wallet whose period has ended and sets its `allowance` bucket to the current allowance, once per period (idempotent by period key). The reset is monthly on annual plans too.
11. A seat added or invited-and-accepted mid-period gets a wallet with the full allowance for the current period, ending on the next anchor date.
12. The amount of credits one send costs comes from a rates setting (requirement 29), never from code. The default is 1 credit per email, 1 per SMS segment (by country), and the existing WhatsApp and Viber country and category rates. AI is charged per call by model tier.
13. A send checks and spends credits in one database transaction that locks the payer's wallet, writes the ledger row, and only then calls the provider. If the provider definitively fails to accept the message, a `refund` ledger row returns the credits. This replaces the SMS compare-and-swap in `channel-dispatch.ts` and adds the missing debits for WhatsApp, Line, Viber, email and AI.
14. If a wallet cannot cover a send, nothing is spent and nothing is sent. The error says how many credits are short, for which type, and names the payer. For a send already scheduled, the send is held, not failed, and the payer and every Org Admin are told.
15. Test sends (`env = test`) spend credits the same way, because they cost the same. (Flagged below.)

**Who pays**
16. Each announcement and reminder has a payer: the person who scheduled it. A retry is paid by the payer of the original send, and the ack-reminder job by the payer of the announcement. The payer is stored on the row and can be changed.
17. When an admin removes a seat, the removal screen lists that person's scheduled sends and active reminders and the admin must give each one to a named person (default: the admin) or cancel it. Nothing is removed until every item has an answer. Drafts keep their author's name.
18. A removal takes effect at the end of the paid period. On that day the person's wallets are closed: `topup` credits move to the org reserve (`seat_removed`) and the `allowance` bucket ends. Credits set aside for a cancelled send return to the payer's `topup` or the reserve; a reassigned send's set-aside moves with it.

**Adding credits**
19. Only an Org Owner or Org Admin can buy credits, move credits or take credits back. Nobody spends from the reserve directly.
20. An admin buys a pack (set in the admin app) with a card into the reserve or into one person's wallet. Credits are added only after the payment provider confirms the payment (a verified webhook, checked again with the provider), and the ledger row names the provider and its payment id.
21. An admin can move credits from the reserve to a person (`transfer_out` and `transfer_in`), and move a person's unspent `allowance` credits to another person. Moved allowance credits keep the current period's expiry. Purchased `topup` credits cannot be taken back from a person in this unit.
22. A person whose wallet is empty can ask for credits: type, amount and a note. The request appears as a count on the team usage screen, as an email to Org Owners and Org Admins (event `credit_request` on the notification preferences page), and the admin can approve, decline or approve with a different amount. Approving moves credits from the reserve, or sends the admin to buy a pack.
23. SMS and WhatsApp credits are set aside when a send is scheduled (`hold` row, a `credit_holds` record per announcement and wallet). The hold is released when the send runs, is cancelled, or is reassigned. This ships in a later PR than the ledger (flagged).

**Billing**
24. **ChannelOps owns the billing logic.** Our database holds the customer, the subscription (provider, seats, price in cents, interval, period start and end, status, next charge date) and each invoice. A `billing` service works out the seat quantity, the charge for a seat added mid-period (the remaining share of the period), no charge change for a removal until the period ends, the renewal charge, and the annual price (the monthly price times 12 minus `annualDiscountMonths`). The provider is asked only to take a payment. No provider subscription, plan or price object is used.
25. **Every provider call goes through one `PaymentProvider` interface:** start a checkout for an amount that can save the payment method, charge a saved payment method, start a payment-method update, refund, check a webhook (signature on the raw body) and turn it into our own events (`payment_succeeded`, `payment_failed`, `refund_completed`, `method_saved`), and look a payment up by our reference. Nothing outside the adapters imports a provider SDK or names a provider (a lint rule enforces it). Webhooks arrive at `POST /webhooks/billing/:provider`, are verified, confirmed with the provider before credits or access are given, and handled once (stored by provider and event id).
26. A failed renewal charge does not stop the org. We set `paymentFailedAt`, count the failure, and retry on the days in the setting `payment_retry_days` (default 1, 3, 7 and 14 after the first failure), inside the grace period `payment_grace_days` (default 14, monthly and annual). Each failure emails the Org Owner and every Org Admin one email with a link to update the payment method. These emails are mandatory: they ignore the notification preferences.
27. When the grace period ends unpaid, `readOnlyAt` is set. In read-only, sending is stopped on every channel (including free ones) and members can still sign in, browse, export and view logs. Scheduled sends that come due are held and run when payment clears, within one hour. Balances are kept and spendable again after payment. One function, `assertCanSend(orgId)`, is called by the api send path, the worker dispatch and reminder processors, retries and the ack-reminder job, so there is a single check in every path.
28. Trial: a trial org keeps the existing trial rules (`trial_duration_days`) with every feature on and no card. What a trial org's wallets hold is flagged below.

**Staff settings (admin app)**
29. Staff set, with no deploy: price per seat (USD, one global price), annual discount months, `payment_grace_days`, the allowance per seat per credit type, the credits per send for each credit type (country and category where they apply, plus AI model tier), credit packs (credit type, credits, price, active), low-balance alert levels (default 80% and 100% of the allowance), per-org allowance overrides (with a reason and an end date), and gifts of credits. Values are validated (non-negative whole numbers, price greater than zero) and read at the time they are used.
30. Only `super_admin` staff can change these settings. Every change writes an audit entry with the staff member, the old value, the new value and the reason. This also fixes the existing `plan_config.update` entry, which records no actor, and the system-setting entry, which records no old value.
31. A changed price applies to new subscriptions. An existing subscription keeps the price it was created with. A lowered allowance applies from the next reset, and so does a raised one. Staff can use a gift for an immediate top-up.
32. The public pricing page and the web billing page read the price, annual discount and allowances from the api (a public pricing route and the billing route). The hardcoded plan tables, `PLAN_LIMITS` copies in web and admin, and the pack lists in the credit pages are removed.

**Web**
33. Billing page: number of seats, price and renewal date, monthly or annual, a card-update button, invoices, cancel. Team usage page (Org Owner and Org Admin): each person's wallets and last-month spend, the reserve, buy credits, move credits, pending requests. Any seat sees their own wallets and a "Request credits" button when a send is refused. The "needs the X plan" messages and upgrade banners go.
34. Plain language: "credits", "emails", "texts" and "your team's reserve" in the UI. The words "ledger", "wallet", "bucket" and "hold" are not shown to customers.

**Cleanup**
35. The org override columns on `orgs` are replaced by the per-org credit override table; `org_override_history` stays as the history. The unused `feature_flags` plan gating stays untouched (it is not read by the product).
36. `emailMsgsThisMonth` and the other monthly usage counters on `orgs` are no longer the source of truth; usage comes from the ledger. They are removed in a later migration after the code stops reading them.

**Payment provider**
37. The active provider is an admin setting (`active_payment_provider`, super admin only, audited). New checkouts use it. Each customer and subscription records its provider, and renewals use the subscription's own provider, so two providers can be live at the same time.
38. Switching provider costs no downtime for new customers: change the setting and the next checkout uses the new provider. Existing subscribers move at their next renewal. Before it, we email them to add a payment method with the new provider. If they do, the subscription's provider changes. If they do not, the renewal uses the old provider while it is enabled, and if it is disabled the normal failure and grace path applies. Saved cards are not assumed to move between providers. If an adapter supports reusing a stored card reference from another platform, it may use it, but nothing depends on it.
39. Staff can see, per provider, how many subscriptions use it. A provider can be disabled only when it has none, or after a confirmation that names the number affected.
40. Every adapter must pass the same contract test suite against a fake provider. Tests never call a live provider.
41. All prices are in USD. If a provider cannot take a USD payment from a customer's card, the checkout fails with a plain message and nothing is charged. Payment methods that cannot be charged again automatically (for example mobile money and bank transfer) are not supported for subscription renewal in this unit.

## Design

### Data
Migrations start at 0077. Each has a working DOWN and replays on an empty database. No column is dropped in the same migration as the code change that stops using it.

- `0077_credit_wallets_and_ledger`: `credit_wallets` (id, org_id, user_id NULL for the reserve, credit_type, allowance_balance int ≥ 0, topup_balance int ≥ 0, allowance_period_start, allowance_period_end; unique on org, user, type with the reserve covered by a partial unique index) and `credit_ledger` (append-only, columns in requirement 8, index on org, wallet and created_at). Both carry `org_id` and every repository query takes it (ADR 0017).
- `0078_credit_settings`: `credit_types` (type, allowance_per_seat_monthly), `credit_rates` (credit_type, country, category, credits_per_send; replaces the SMS literal and absorbs `wa_country_rates` and `viber_country_rates`), `credit_packs`, `org_credit_overrides` (org_id, credit_type, allowance_per_seat, reason, expires_at, set_by). New settings keys in `system_settings`: `payment_grace_days`, `credit_alert_levels`.
- `0079_credit_requests_and_holds`: `credit_requests` (org_id, requester, credit_type, amount, note, status, decided_by, decided_at), `credit_holds` (wallet, announcement, credit_type, amount, status).
- `0080_payer_and_seat_removal`: `announcements.payer_user_id`, `reminder_configs.payer_user_id`, `users.removal_scheduled_at`, and `orgs.plan` value `seat`.
- `0081_billing_provider_neutral`: `billing_customers` (org, provider, provider customer id, saved payment method reference), `billing_subscriptions` (org, provider, seats, price_cents, interval, period start and end, status, next_charge_at), `billing_invoices` (org, subscription, amount, status, provider payment id) and `billing_events` (provider, event id, processed_at; unique on provider and event id). System settings: `active_payment_provider`, `payment_retry_days`. Backfill: payer = the creator; existing orgs are development and test data only.
- Existing tables kept until a later migration: the four `*_credit_accounts` and `*_credit_transactions` tables, the tier rows in `plan_configs`, and the override columns on `orgs`. Their data is copied into the new tables by the 0077 backfill so test orgs keep their balances (as `topup`).
- Everything uses UTC. `env` is stored on the send, and test sends follow requirement 15.

### Interfaces
Routes are HTTP only, services hold the logic, repositories hold the queries.
- Services: `credits` (spend, refund, hold, release, transfer, reset), `credit-requests`, `seat-removal`, `billing` (our subscription logic), `payments/provider` (the `PaymentProvider` interface with one adapter per provider), `can-send` (`assertCanSend`), `pricing` (reads the settings).
- Api routes (Zod on every body): `GET /api/credits` (my wallets), `GET /api/credits/team` (admin), `POST /api/credits/purchase`, `POST /api/credits/transfer`, `POST /api/credits/requests`, `POST /api/credits/requests/:id/decide`, `GET /api/pricing` (public), `GET /api/billing`, `POST /api/billing/checkout`, `POST /api/billing/payment-method` (start a payment-method update), `POST /webhooks/billing/:provider`, `POST /api/team/members/:id/remove` (with the answers for each scheduled item). The old `/api/sms-credits`, `/api/whatsapp-credits`, `/api/line-credits` and `/api/viber-credits` routes stay as thin readers over the new wallets until web stops using them.
- Admin routes (super admin): credit settings, rates, packs, price, per-org overrides and gifts, all through one audited helper.
- Worker: spend through the `credits` service before each provider call; a daily `credit-reset` job; a held-send retry when read-only or short on credits; mandatory payment-failure emails through `notifyOrgAdmins` with a `mandatory` option.
- Env: each adapter reads its own keys, for example `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` for the Stripe adapter, and the secret key and webhook secret hash Flutterwave's documentation requires for its adapter. No price ids are needed because prices live in our database. All are documented in each app's `.env.example`.
- Release: the api contract changes, so api and web are released together.

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | flag   | Departs from §14.1 and §16.4 (tiers, caps, flat included seats), §43.7 (tier volumes) and  |
| with           |        | §47.7 (one credit account per org). The unit updates all four and `CLAUDE.md` in the PR    |
| SAAS_PRD.md    |        | that lands the change.                                                                     |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | flag   | `CLAUDE.md` names Stripe as the locked payment choice. New ADR 0021 changes it to a        |
| and accepted   |        | provider interface with Stripe as one adapter, and `CLAUDE.md` is updated in this unit.    |
| ADRs not       |        | Postgres, Drizzle and BullMQ are as locked. ADR 0020 records the pricing decision.         |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | Requirement 34 keeps the UI plain; `env` is kept on every send; all times are UTC.         |
| product rules  |        |                                                                                            |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | pass   | Requirement design above.                                                                  |
| routes HTTP    |        |                                                                                            |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | pass   | 0077 to 0081, each tested up, down and up on a throwaway Postgres, never on the shared     |
| have a working |        | test database.                                                                             |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | pass   | Every new table has `org_id` and every repository function requires it.                    |
| isolation: no  |        |                                                                                            |
| query can      |        |                                                                                            |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | Stripe secrets stay in the environment; no prices or card data are logged.                 |
| out of code,   |        |                                                                                            |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | pass   | Stated above.                                                                              |
| change: api    |        |                                                                                            |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | Listed in the plan.                                                                        |
| deploy docs    |        |                                                                                            |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | yes    | `docs/adr/0020-seat-based-plan-with-per-seat-credit-wallets.md` and                        |
| or changed     |        | `docs/adr/0021-payments-go-through-a-provider-interface.md`, both Proposed.                |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
Accepted by the owner on 2026-12-10. The owner answered concerns 1 and the currency question directly (the first adapter is Flutterwave, and prices are USD only). The owner accepted the spec without changing the proposed default for concerns 2 to 8, so those defaults stand: 2 trial orgs get a small trial allowance and cannot buy until a card is added; 3 test sends spend credits; 4 AI is charged per call by model tier, with the call-site list first and the AI wallet last if large; 5 set-aside credits are a later PR; 6 top-ups cannot be taken back; 7 removal takes effect on the last day of the paid period; 8 Enterprise billing is out of scope. Concerns 9 to 11 are checks to make before the Flutterwave adapter PR starts.
1. **Real payment integration is part of this unit.** Billing is simulated today, so seats, packs and payment failure cannot work without one. The interface, our billing logic and the webhook route come first. Then one adapter. **Which provider is the first adapter, Stripe or Flutterwave?** Either needs an account in test mode, its keys, and webhooks pointed at the api. A second adapter is a separate, later PR.
2. **Trial under the new plan.** The intent does not say. Proposed: a trial org has all features and each seat has a wallet with a small trial allowance (set in admin), and no purchases until a card is added. The trial length stays `trial_duration_days`.
3. **Test sends spend credits** (requirement 15). They cost the same real money for SMS and WhatsApp. Alternative: test sends are free up to a small number per day. Proposed default: they spend.
4. **AI credits.** There is no AI metering today. The unit must list every AI call site and charge per call by model tier. Proposed: one credit per call for the small model and a higher number for the large one, set in admin. The call-site list is the first step of that PR, and the AI wallet can ship after the others if it is large.
5. **Set-aside credits in the first version.** Requirement 23 is a separate, later PR. Without it a scheduled send can be held for lack of credits when it runs (requirement 14) but not refused when scheduled.
6. **Purchased top-ups cannot be taken back** (requirement 21). The intent says they are protected unless the person agrees. An agree flow is out of scope here.
7. **Removal on the last day of the period** (requirement 18) is more work than removing at once. Proposed: keep it, as agreed in the intent.
8. **Enterprise** stays a plan value with SSO, SCIM, custom domain and the SLA. How it is billed (invoice, no card) is not in this unit.

9. **Flutterwave needs checking with Flutterwave before its adapter is built** (see the research below). The things to confirm: that your account can take international USD cards, that charging a saved card with no customer action is switched on for your account, which API version to build on (v3 and v4 differ), and the USD settlement terms.
10. **Customers cannot update a card through a hosted portal at Flutterwave** that I could find, unlike Stripe's customer portal. The `payment-method` route has to run our own page and ask the provider to save a new card (requirement 25).
11. **Payment methods that cannot be charged again** (mobile money, bank transfer) are not supported for renewals (requirement 41). Many Flutterwave customers pay that way. If your customers will, a "pay this invoice" step at renewal is a follow-up unit.

## Provider research (checked 2026-12-10)
These are the facts found in public documentation. They shaped requirements 24 to 26 and 37 to 41, and need confirming with each provider before its adapter is built.
- **Recurring charges at Flutterwave** work by tokenization (store a payment-method id, then charge it with a recurring flag, with no customer action) or credential-on-file (a stored reference that the docs say can be reused across platforms, even if the first payment was not made at Flutterwave). With tokenization the merchant runs the subscription: charging, cancelling and reactivating are ours. Flutterwave also has payment plans with a fixed amount per interval, which do not fit seats that change in number. This is why the billing logic is ours. Charging with no customer action may need to be enabled by Flutterwave support first (v3 docs). Sources: [Card tokenization](https://developer.flutterwave.com/docs/tokenization), [Card payments (v4)](https://developer.flutterwave.com/v4.0/docs/card).
- **Webhooks:** v4 sends an HMAC-SHA256 signature of the raw body, base64 encoded, in `flutterwave-signature`. v3 sends the secret in `verif-hash`. Flutterwave advises confirming a payment with its verify call before giving value, and handling repeated deliveries once. Source: [Webhooks](https://developer.flutterwave.com/v4/docs/webhooks).
- **USD:** cards in USD are listed as accepted, international cards need the account enabled for them, and USD settlement for a non-US merchant has a minimum threshold (listed as $1,000). The default card limit is $5,000 per transaction. Sources are dated and disagree on countries, so this needs confirming. Sources: [Currencies](https://flutterwave.com/mu/support/general/what-are-the-currencies-accepted-on-flutterwave), [Transaction limits](https://www.flutterwave.com/us/support/general/flutterwave-transaction-limits).
- **Refunds** have their own endpoints and a refund-completed webhook in v4, and take 3 to 15 working days. Source: [Refunding customers](https://flutterwave.com/us/support/my-account/refunding-customers).
- **Not found:** a hosted page for a customer to update a saved card, and the v4 payment plans reference. Both need a look at the live documentation.

## Open questions resolved
- Which limits remain besides seats -> none (requirement 1).
- Who counts as a seat -> every member with a login (requirement 4).
- Credit types -> email, SMS, WhatsApp, Line, Viber, AI, per-seat wallets (requirements 5 and 6).
- Expiry -> allowance expires monthly, top-ups never (requirement 10).
- Removed seat -> top-ups to the reserve, allowance ends (requirement 18).
- Who pays for sends nobody is making -> payer on the row (requirement 16).
- Taking credits back -> allowance only, top-ups protected (requirement 21).
- Request notification -> email on the preferences page plus a count in the app (requirement 22).
- Billing cycle, annual discount, grace -> requirements 24 to 27.
- First payment adapter -> Flutterwave. Currency -> USD only, one global price.
- Pluggable payment partner, no vendor lock-in, switch without downtime -> requirements 24, 25 and 37 to 41, and ADR 0021.
- Price, allowances, packs and rates -> set in admin by super admin (requirements 29 and 30).
- Existing customers keep their price -> requirement 31.
- Per-org allowance and gifts -> requirement 29.
- Mid-month seat gets the full allowance -> requirement 11.
- PR split -> see the plan, ledger first.
- The price per seat and the allowance sizes are not set in this unit. They are launch values staff enter in the admin app.

## Out of scope
- Regional or per-currency prices, volume bands, per-person spending limits, auto top-up.
- The agree flow for taking back top-ups, Enterprise invoicing, and a second payment-provider adapter (its own PR once the interface exists).
- Changing which channels cost money (Slack, Teams, Telegram and Discord stay free).
- Moving existing production customers (there are none).
