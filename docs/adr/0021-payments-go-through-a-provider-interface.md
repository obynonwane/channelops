# 0021. Payments go through a provider interface, and ChannelOps owns the subscription logic

- Status: Proposed
- Date: 2026-12-10
- Issue: #257

## Context
`CLAUDE.md` locks Stripe as the payment choice and the code names it (`STRIPE_*` variables, a webhook at `/webhooks/stripe`, a Stripe
customer balance call). Billing is only simulated today, so no real payment depends on Stripe yet. The owner wants to be able to change
payment company, for example to Flutterwave, without being locked in and without downtime. Public documentation shows that providers
differ in how they handle subscriptions: Stripe Billing has subscriptions with a seat quantity and proration, while Flutterwave has
fixed-amount payment plans and, for charging a saved card, leaves the subscription to the merchant. A design that leans on one
provider's subscription objects would have to be rewritten to change.

## Decision
- ChannelOps owns the customer, subscription, seat quantity, proration, renewal schedule, retries, grace period and read-only state.
  They live in our database and are computed by our `billing` service.
- A provider is used only to take payments, through one `PaymentProvider` interface: start a checkout that can save the payment method,
  charge a saved payment method, start a payment-method update, refund, verify a webhook and turn it into our own events, and look a
  payment up by our reference. Each provider is an adapter. Nothing outside the adapters imports a provider SDK or names a provider.
- The active provider is an admin setting. Every customer and subscription records its provider, and several providers can be live at
  once. Switching affects new checkouts at once, and existing subscribers move at their next renewal.
- Stripe is no longer the locked payment choice. It is one adapter. `CLAUDE.md` is updated in the same unit.

## Consequences
- Changing provider is a new adapter and a setting, not a rewrite of billing. New customers can use a new provider immediately.
- We write and test the logic Stripe Billing would otherwise provide: proration, renewal, retries and failure handling. That is more
  code and more to get right, and it must be covered by tests.
- Saved cards do not move between providers, so existing subscribers must add a payment method with the new provider. A switch is
  therefore not invisible to existing customers, even though nothing goes down.
- Provider features that have no equivalent in the interface (a hosted customer portal at one provider and not another) are not
  used, and ChannelOps builds its own pages for them.
- Every adapter must pass one contract test suite against a fake provider.

## Alternatives considered
- **Use Stripe Billing and its subscriptions:** least code today. Rejected: it makes the logic Stripe-shaped and is the lock-in the owner
  wants to avoid.
- **Wrap each provider's subscription features behind an interface:** looks neutral, but providers differ so much that the interface
  would either shrink to the common part, which is what this decision does, or leak each provider's differences.
- **Pick Flutterwave only:** swaps one lock-in for another.
