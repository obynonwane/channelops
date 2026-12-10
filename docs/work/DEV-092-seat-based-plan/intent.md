---
stage: intent
status: accepted
author: Claude (for Obinna Johnson)
created: 2026-12-09
branch: feat/dev-092-seat-based-plan
adr: none
implements: []
external_refs: ['#257', 'DEV-092', 'SAAS_PRD.md section 14 (billing), 16.4 (seats), 43.7 (AI pricing), 47.7 (platform credit systems)']
---

# Intent: Seat-based plan with per-seat credit wallets

## Problem
Access today depends on the plan. Starter, Pro, Growth and Scale unlock different features (own Telegram bot, approval workflow, Spaces, white-label, SSO) and different channel counts, and `SAAS_PRD.md` section 14 prices them as org-level tiers with a seat cap. The owner wants customers to get every feature and pay for the number of people using the product. The costs that grow with use (SMS, WhatsApp, AI) do not follow seat count, so they need their own limit.

## Proposed outcome
These are the owner's current thoughts, not decisions. Each one is checked against the open questions below.

- Every member with a login counts as a seat and is billed, whatever their role.
- Seats and credits are the only limits. Channels, Spaces and partners are unlimited, and so are sends on the channels that cost nothing per message.
- One plan. Every feature is on for every customer. The price is a number of seats multiplied by a price per seat.
- Features that are gated by plan today (own Telegram bot, approval workflow, multiple Spaces, branding, agent triggers) are open to every customer. Enterprise items with a real cost or support commitment (SLA, dedicated infrastructure, custom domain) stay a sales conversation.
- Credits cover what costs money per use: email, SMS, WhatsApp and AI. Email works the same way as SMS and AI: each seat has its own email wallet with a monthly allowance. Slack, Teams, Telegram and Discord sends cost nothing and have no credits.
- Each seat has its own wallet for each credit type and gets a monthly allowance. A person spends only from their own wallet.
- An org can add credits three ways, and all three are available:
  1. An admin tops up a named person's wallet with a card payment.
  2. An admin buys a pack into an org reserve and moves credits from it to a person (and takes unused credits back).
  3. A person who has run out asks their admin, who approves from a notification.
- Only Org Owners and Org Admins can buy credits or move them. Nobody spends straight from the reserve.
- When the org's payment fails, everything keeps working for an extended grace period (for example 14 days in all, with retries and warning emails to the Owner and Org Admins). After that the account is read-only and sending is stopped on every channel, including the ones that cost nothing per message. Scheduled sends are held and go out when payment clears. Wallet balances are kept and work again when payment is restored.
- When a seat is removed, its purchased top-up credits return to the org reserve and its monthly allowance ends with the seat. The removal screen shows how many credits will return.
- Removing a seat shows the person's scheduled sends and active reminders. The admin gives each one to a named person (default: the admin removing the seat) or cancels it. The new owner's wallet pays for it. If that wallet cannot cover a send when it runs, the send is held and the owner and the Org Admins are told. Drafts stay with their author's name.
- Payment-failure emails go to the Owner and every Org Admin, one email each with the same link to update the payment method. They cannot be switched off on the notification preferences page.
- The price per seat is one flat global price in USD, the same in every region. It is stored as a setting that could take a per-region or per-currency override later, but none is built now.
- Staff set the commercial numbers in the admin app, with no code change or deploy: the price per seat (monthly and annual), the monthly allowance per seat for each credit type, the price of each credit pack, and the payment grace period. Changing a price creates a new Stripe price for new subscriptions. Current customers keep the price they signed up at unless staff move them on purpose. Every change records who made it, the old and new value, and when. The pricing page shows the same numbers.
- A seat's monthly allowance expires at month end and the wallet resets to the allowance. Purchased top-up credits never expire. A send spends the allowance first, then top-ups.
- Seats are paid monthly or annually. Annual takes two months off and covers seats only. On an annual plan the allowance still renews each month. A seat added mid-month gets the full allowance.
- Credits cover Line and Viber as well as email, SMS, WhatsApp and AI. Retries and ack-reminders are paid by the owner of the original send or announcement. SMS and WhatsApp credits are set aside when a send is scheduled, if the spec finds the cost small.
- An admin can move a person's unspent allowance credits to someone who has run out. They keep their month-end expiry. Purchased top-ups are protected. There is no per-person limit and no auto top-up at launch.
- Payment grace is 14 days for monthly and annual plans. Enterprise stays a separate sales plan. Staff can give one org a different allowance or a recorded gift of credits.
- When a wallet cannot cover a send, the send stops with a plain message that says how many credits are short, the way the SMS check does today.

## Affected users and systems
- Users: org owners and admins (buy, move and approve credits), operators (spend credits, request more), partners (not affected).
- Systems:
  - admin: price, allowance and pack settings, with an audit record of each change.
  - api: plan checks such as `getOrgPlan` in the connector routes, billing, Stripe checkout and webhooks, the SMS credit balance, a new wallet ledger.
  - worker: sends that spend credits, including scheduled sends, reminders and retries.
  - web: pricing page, billing settings, a team usage screen, the "request credits" prompt, the notification preferences page.
  - admin: plan and credit tools for staff.
  - Database: new tables for wallets and the credit ledger, and a change to how plan and seat limits are stored.
  - `SAAS_PRD.md` sections 14.1 (tiers), 16.4 (seats and Space limits), 43.7 (AI pricing) and 47.7 (platform credit systems, now one account per org).
  - `CLAUDE.md` pricing table.
- Governing ADRs: 0017 (repositories own queries and tenant scope). The locked stack names Stripe for billing tiers, seat metering and usage overages.

## Constraints
- This reverses the pricing tiers recorded in `CLAUDE.md` and `SAAS_PRD.md`, so the spec needs an ADR and updates to both documents in the same unit.
- Every schema change is a migration with a working DOWN that replays on an empty database. Never edit an applied migration.
- A balance cannot go negative, and two sends at the same moment cannot spend the same credits. The ledger records who, which credit type, how many, and why.
- Removing the channel, Space and partner limits touches the plan-limit checks (SAAS_PRD.md section 10.3). The spec checks whether unlimited channels loads the health checks and queues, and says so if anything needs a ceiling. It does not add one on its own.
- Nothing a staff member can sensibly decide is hardcoded. SAAS_PRD.md section 10.3 already says plan limits live in `plan_configs` with per-org `org_plan_overrides`, and the admin app already has `plan-configs` and `system-settings` pages. The spec extends those and does not add a second mechanism.
  - Set by staff in the admin app (a setting, never a constant): price per seat; annual discount; allowance per seat for each credit type; how many credits each send costs (for example per SMS by country, per email, per AI use); credit pack sizes and prices; payment grace days and retry count; the alert levels for a low balance (for example 80% and 100%); per-org overrides and gifts. Every change is recorded.
  - Fixed in code because it is a safety or correctness rule: a balance never goes below zero and two sends cannot spend the same credits; the `env` gate; which roles may buy, move or take back credits; the order a send spends credits (allowance first, then top-ups); that an allowance expires at month end and top-ups never do; that a removed seat's top-ups return to the reserve; the rule that read-only stops sending on every channel.
  - Environment variables and secrets, never admin settings: Stripe keys and webhook secrets, Resend and provider keys.
  - The spec lists every number and rule it introduces under one of these three headings, and the review checks the list against the code.
- Plain language in the UI. "Credits" is fine, "ledger" and "wallet" are not for customers.
- There are no customers yet, so there is no migration of paying orgs, SMS balances or plans. Development and test orgs may be moved to the new plan or reset. After launch, a billing change must not stop a send that worked the day before.
- Test and production sends follow the `env` gate. Test sends should not spend production credits (to confirm in the spec).
- Stripe and the credit tables change together. The api and web releases go together.

## Open questions
- [x] Which limits remain besides seats: channels, Spaces, partners, send volume? Owner: Obinna. **Answer: no other limits. Seats and credits are the only limits. No caps on channels, Spaces, partners or messages sent on channels that cost nothing per message.**
- [x] What counts as a seat? Owner: Obinna. **Answer: every member with a login is a seat, whatever their role. Viewers, Drafters and designated approvers count and each has a wallet.**
- [ ] Is the price one flat price per seat, or cheaper per seat above a size? **Answered in part: one flat global price per seat, the same in every region, and customers pay in USD. A regional price can come later.** Still open: the price itself and what each seat's monthly allowance includes. Staff set both in the admin app, so they can wait until launch. Owner: Obinna.
- [x] Does email use credits, and are they per seat or pooled for the org? Owner: Obinna. **Answer: email uses credits held in a wallet for each seat, the same as SMS and AI. Not a shared pool.**
- [x] Do Line and Viber use credits (SAAS_PRD.md section 47.7 gives them credit accounts today)? How big is the monthly email allowance per seat? The spec should check the cost per email in Resend's current pricing (the published prices suggest about $0.40 to $0.90 per 1,000, not yet verified) and whether announcements to partner lists count as Resend's marketing product. Owner: Obinna. **Answer (suggestion accepted): Line and Viber use credits like SMS. The monthly email allowance per seat is sized in the spec from Resend's current prices, and the spec checks whether announcements to partner lists count as Resend's marketing product.**
- [x] Who pays for sends nobody is making at that moment (scheduled sends, reminders, retries, the ack-reminder job)? Suggested: the person who scheduled it. Needs a rule for when that person leaves or has no credits. Owner: Obinna. **Answer (suggestion accepted): A scheduled send and a reminder are paid by their owner (see above). A retry is paid by the owner of the original send. The ack-reminder job is paid by the owner of the announcement.**
- [x] Who inherits a removed seat's scheduled sends and reminders? Owner: Obinna. **Answer: the admin chooses per item, a named person (default: the admin removing the seat) or cancel. The new owner's wallet pays; a send that cannot be paid for is held, and the owner and Org Admins are told.**
- [x] Do Org Admins get payment-failure emails, or only the Owner? Owner: Obinna. **Answer: the Owner and every Org Admin, and they cannot be switched off.**
- [x] Should SMS and WhatsApp credits be set aside when a send is scheduled, so it cannot fail for lack of credits when it runs? On reassignment the set-aside moves with the send, on cancellation it goes back. Decide in the spec whether it is in the first version. Owner: Obinna. **Answer (suggestion accepted): Yes, set aside at scheduling for SMS and WhatsApp, in the first version if the spec finds the cost to build small. A reassigned send keeps its set-aside credits and a cancelled one returns them.**
- [x] Do monthly allowances expire at month end? Do purchased top-up credits expire? Owner: Obinna. **Answer: allowances expire at month end and the wallet resets to the seat's allowance. Purchased top-up credits never expire. A send spends the allowance first, then top-ups.**
- [x] What happens to a removed seat's balance? Owner: Obinna. **Answer: purchased top-up credits return to the org reserve. The monthly allowance ends with the seat and does not move to the reserve. Credits set aside for a cancelled scheduled send go back to the reserve; a reassigned send keeps its set-aside credits. A balance is never paid out as money.**
- [x] Can an admin set a spending limit for a person, and is there an optional auto top-up? Owner: Obinna. **Answer (suggestion accepted): No per-person limit and no auto top-up at launch.**
- [x] Request notification: email, in-app badge, or both? Does it use the preferences page from #235? Owner: Obinna. **Answer (suggestion accepted): Both an email and an in-app badge, and the email follows the notification preferences page.**
- [x] Is Enterprise still a separate plan? Owner: Obinna. **Answer (suggestion accepted): Yes. SLA, SSO, SCIM, custom domain and dedicated infrastructure stay a sales conversation.**
- [x] Are there paying customers to migrate, or is this before launch? Owner: Obinna. **Answer: before launch, no customers yet. Nothing to migrate; existing orgs are development and test data.**
- [x] Billing cycle: seats are paid monthly or annually (SAAS_PRD.md section 14.1 gives annual two months free). Does the annual discount cover seats only, or the credit allowance as well? Owner: Obinna. **Answer (suggestion accepted): Seats are paid monthly or annually. The annual discount (two months free) covers seats only, not credits.**
- [x] On an annual plan, does the monthly credit allowance still renew every month, rather than being given up front for the year? Suggested: yes. Owner: Obinna. **Answer (suggestion accepted): Yes, the monthly allowance still renews every month on an annual plan.**
- [x] When a person asks for credits and the reserve is empty, can an admin take unspent credits back from other seats and give them to the requester? Are credits a person paid for in a top-up protected from being taken back? Owner: Obinna. **Answer (suggestion accepted): Yes, an admin can move a person's unspent allowance credits to the requester. They keep their month-end expiry and do not enter the org reserve. Purchased top-ups are protected unless the person agrees.**
- [x] If the org's payment fails, do the channels that cost nothing per message keep sending? Owner: Obinna. **Answer: an extended grace period where everything works, then read-only for every channel (SAAS_PRD.md section 14.2 read-only rule kept).**
- [x] How long is the grace period, and does it apply to monthly plans as well as annual ones? The PRD describes annual failures only. Suggested: 14 days in all. Owner: Obinna. **Answer (suggestion accepted): 14 days in all, for monthly and annual plans.**
- [x] Who sets the price? Owner: Obinna. **Answer: staff set it in the system admin account, not in code.**
- [x] Do existing customers keep their signup price when staff change it (suggested), or move to the new one? Is a lower allowance applied from the next month only? Owner: Obinna. **Answer (suggestion accepted): Yes, from launch a customer keeps the price they signed up at unless staff move them on purpose. A lower allowance applies from the next month only.**
- [x] Which staff role may change prices and allowances, and does a change need a second person to approve it? Owner: Obinna. **Answer (suggestion accepted): One specific admin role may change prices and allowances. No second approval at launch. Every change is recorded.**
- [x] Can staff give one org a different allowance, or a one-off gift of credits to a wallet (for a trial, a large customer or an apology), without a code change? Suggested: yes, a per-org override and a recorded gift in the admin app. Owner: Obinna. **Answer (suggestion accepted): Yes, a per-org override and a recorded one-off gift of credits, set in the admin app.**
- [x] When an org adds a seat part-way through the month, does the new seat's wallet get the full monthly allowance or a share of it? Suggested: the full allowance, since the seat is billed in full for that period. Owner: Obinna. **Answer (suggestion accepted): The new seat gets the full monthly allowance, since the seat is billed in full for that period.**
- [x] Does the unit split into several PRs (wallet ledger first, then Stripe, then the web screens)? Owner: Obinna. **Answer (suggestion accepted): Left to the plan. It starts with the credit ledger, then Stripe, then the web screens.**

## Acceptance
- The owner can read this intent, answer the open questions, and accept it.
- After the spec and plan, a customer can buy seats, use every feature, and spend credits from their own wallet. An admin can add credits all three ways, and a person who runs out sees a clear message and can ask for more.
