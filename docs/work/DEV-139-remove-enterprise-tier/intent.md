---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-21
branch: feat/dev-139-remove-enterprise-tier
adr: none
implements: ["0020"]
external_refs: ["#467", "SAAS_PRD.md sections 10.3, 14.1, 16.6"]
---

# Intent: Remove the Enterprise tier, seats are the only plan

## Problem
ADR 0020 made ChannelOps one seat-based plan where every customer has every feature. Enterprise was never removed. It is still a plan value (`trial`, `seat` or `enterprise`), staff can assign it in the admin app, a custom domain is refused unless the organisation is on it, and billing and the billing page treat an Enterprise organisation as a special case. The PRD, `CLAUDE.md` and about eight customer-facing pages still describe Enterprise features, the SLA and old tier names. The code and the words disagree, and the owner and any new reader cannot tell which is true. The owner has confirmed that we do not run Enterprise as a tier: we talk of seats.

## Proposed outcome
- The only plans are `trial` and `seat`. No code path, admin control, billing screen or page of copy refers to an Enterprise plan or a feature that needs one.
- A custom domain works for every organisation, like every other feature.
- No organisation is left on the removed plan: any that was on it is on `seat`, by a step the owner approves.
- The PRD, `CLAUDE.md` and the customer-facing pages say one thing: you pay per seat and every feature is included. Old tier names (Starter, Pro, Growth, Scale) are gone from them too.
- A short ADR records that seats are the only plan, so the next reader finds the decision.

## Affected users and systems
- Users: every customer (a custom domain is now open to all); staff who assign plans in the admin app; the owner, who answers sales questions with one message.
- Systems:
  - api: `OrgPlan` in `types/index.ts`; `routes/branding.ts` and `services/plan-access.ts` (the custom domain gate); `routes/admin.ts` (the plan choice); `repositories/billing-records.ts` (keeps an Enterprise organisation on its plan when it pays).
  - admin: `orgs/page.tsx` (assignable plans), `page.tsx` and `analytics/page.tsx` (plan lists, which still name the old tiers).
  - web: the billing settings page (two Enterprise cases), the BYOK and archive settings pages, and about eight marketing pages (`features/enterprise`, `solutions/fintech`, `solutions/open-source`, `features/segments`, `features/branded-reach`, `docs`, and others).
  - worker: types and db files that carry the plan value.
  - database: `orgs.plan` is plain text, so no column change; at most a data step that moves any `enterprise` organisation to `seat`.
  - docs: `SAAS_PRD.md` (the SLA, per-customer bots, own WhatsApp number, BYOK, IP allowlisting, EU data residency, sections 10.3, 14.1, 16.6), `SAAS_PRD.html`, `CLAUDE.md` pricing summary.
- Governing ADRs: 0020 (one seat-based plan, every customer has every feature) and 0021 (payment provider). A new ADR records the removal.

## Constraints
- Plain language: the pages say "every feature is included" and the seat price, with no tier words.
- Nothing is removed from the database that an organisation could lose: a plan change is a data step the owner approves, never an automatic rewrite of live rows.
- The api and web release together; a plan value the api no longer accepts must not still be sent by the admin app.
- Lint warning ceilings and the copy-paste threshold are not raised; code that goes away lowers them in the same pull request.
- Marketing copy is customer-facing: the owner reads the new wording before it ships.

## Open questions
- [ ] Is any live organisation on `enterprise` today, and may it move to `seat`? Owner: the owner (only they can see the live data).
- [ ] The SLA: is it dropped, or kept as a separate promise outside the plan, written up once? Owner: the owner.
- [ ] Per-customer bots, an own WhatsApp number, bring-your-own keys, IP allowlisting and EU data residency are written as Enterprise in the PRD but the code does not gate them. Are they open to every customer, or work we do for a customer on request, outside the product? Owner: the owner.
- [ ] Custom pricing for a very large customer: is there any need for a different seat price for one organisation, or is the one seat price enough? Owner: the owner.

## Acceptance
- Search the code, the admin app, the web app, `SAAS_PRD.md` and `CLAUDE.md` for "enterprise" and for the old tier names: nothing is left that describes a tier or a feature that needs one.
- A seat-plan organisation can set a custom domain.
- Staff can only choose `trial` or `seat` for an organisation, and no organisation is on any other plan.
- The owner reads the changed pages and the PRD wording and accepts them.
