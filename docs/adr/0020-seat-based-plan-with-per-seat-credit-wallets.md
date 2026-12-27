# 0020. One seat-based plan, with credits held in a wallet for each seat

- Status: Accepted
- Date: 2026-12-10
- Issue: #257

## Context
`SAAS_PRD.md` section 14 and `CLAUDE.md` price ChannelOps as four tiers (Starter, Pro, Growth, Scale) that differ in channels, Spaces,
seats and features. In the code, those gates are hardcoded in several places that disagree, only three are enforced, and billing is
simulated with no Stripe call. Credits are one balance per org for SMS, WhatsApp, Line and Viber, none for email or AI, and most are
never debited. The owner wants every customer to have every feature and to pay for the number of people using the product, while the
costs that grow with use (email, SMS, WhatsApp, Line, Viber, AI) stay covered. There are no customers yet, so nothing has to be migrated.

## Decision
- One plan. The price is a price per seat in USD, the same everywhere, monthly or annual. Every member with a login is a seat.
- Seats and credits are the only limits. Channels, Spaces, partners and sends on channels that cost nothing per message are unlimited.
- Credits cover email, SMS, WhatsApp, Line, Viber and AI. Each seat has a wallet per credit type with a monthly allowance that expires and
  top-ups that do not. Each org has a reserve that admins fill and hand out. Every balance change is an append-only ledger row, written
  under a row lock, and a balance cannot go below zero.
- Staff set prices, allowances, credits per send, packs, grace days and alert levels in the admin app, with an audit entry for each
  change. Rules that protect correctness stay in code. Secrets stay in the environment.
- Unpaid accounts get a grace period, then become read-only on every channel, checked in one function used by every send path.
- Billing is real and provider-neutral: ChannelOps owns the seat quantity and renewal logic, and a payment provider only takes payments (ADR 0021).

This supersedes the tier pricing in `SAAS_PRD.md` sections 14.1 and 16.4 and the per-tier volumes in 43.7 and 47.7, which are updated in
the same unit.

## Consequences
- Simpler to explain and to build: no feature gates and one place that says whether a send may happen.
- Cost control depends on credits and on the allowance values staff choose. A mistake in a rate or an allowance changes margin without a
  deploy, so changes are audited and limited to super admins.
- A ledger and per-seat wallets are more tables and more code than one balance per org, and every send path must go through the credit
  service. The existing SMS, WhatsApp, Line and Viber account tables are kept until a later migration removes them.
- Seats that never send (Viewers) still cost a seat and hold unused allowance, so admins need a way to move credits between people.
- Real billing needs a payment-provider account, keys and webhooks before launch (see ADR 0021).

## Alternatives considered
- **Keep tiers, add seats:** the current model, with price tied to features. Rejected: it keeps the gates the owner wants to remove.
- **One pool of credits for the whole org:** simpler, and no waste from quiet seats. Rejected by the owner: per-seat wallets give
  accountability, so the reserve and transfers are added to cover the waste.
- **No credits, fair-use caps:** simplest. Rejected: SMS, WhatsApp and AI have a real cost per use that seats do not cover.
- **Regional pricing:** rejected for launch as extra work and easy to abuse; the price is stored so a regional override can be added.

## Later changes
- 2026-12-27 (ADR 0037, issue #740): a person's top-up balance may go below zero, but only for a received email reply, which is stored whether or not credits are left. The next purchase or gift settles it. Spends, holds and transfers still refuse a wallet that cannot cover them, and the allowance balance still cannot go below zero.
