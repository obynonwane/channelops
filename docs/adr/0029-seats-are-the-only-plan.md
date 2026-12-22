# 0029. Seats are the only plan, there is no Enterprise tier

- Status: Accepted
- Date: 2026-12-21
- Issue: #467

## Context
ADR 0020 made ChannelOps one seat-based plan where every customer has every feature. The Enterprise plan value was never removed:
staff can still assign it, a custom domain is refused unless an organisation is on it, billing and the billing page treat it as
a special case, and the PRD, `CLAUDE.md` and several customer-facing pages still describe Enterprise features, an SLA and the
older tiers. The code and the words disagree. The owner confirmed on 2026-12-21 that ChannelOps does not run Enterprise as a tier.

## Decision
- An organisation's plan is `trial` or `seat`. There is no `enterprise` value and no feature that depends on the plan.
- A custom domain is open to every organisation, like every other feature.
- The price depends only on seats (and credits, ADR 0020). There is no per-organisation price.
- Pages, the PRD and `CLAUDE.md` do not name tiers. A future gate on a feature, or a new plan, needs a new ADR.
- Any organisation still on a removed plan value is moved to `seat` by a data step the owner approves; the api treats any
  value other than `trial` as `seat` until then.

## Consequences
- One message for sales and for the product, and less code: no plan check, no special billing case.
- Every customer can use a custom domain, so the cost of supporting domains is carried by the seat price.
- A very large customer who wants a different price or a written SLA has no place in the product; that is handled outside it,
  and a later ADR decides if it comes back.

## Alternatives considered
- **Keep Enterprise for custom pricing and the SLA:** rejected by the owner: ChannelOps talks about seats.
- **Keep the plan value but hide it:** rejected: it keeps a code path nobody can explain.
