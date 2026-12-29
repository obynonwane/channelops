---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-21
---

# Spec: Remove the Enterprise tier, seats are the only plan

An organisation is on `trial` or `seat`, and nothing else. A custom domain, the only feature the code still holds back by plan, works for every organisation. Staff can no longer pick Enterprise, billing no longer treats Enterprise as special, and the pages, the PRD and `CLAUDE.md` say one thing: you pay per seat and every feature is included. A new ADR records it. Any organisation still on `enterprise` is moved to `seat` by a step the owner runs and approves.

## Requirements
1. `OrgPlan` is `'trial' | 'seat'` in `api/src/types/index.ts` and `worker/src/types/index.ts` (the worker type also lists the old tiers `starter`, `pro`, `growth` and `scale`; they go too).
2. `PATCH /api/admin/orgs/:id` accepts `plan` of `trial` or `seat` only. The admin app's plan control (`ASSIGNABLE_PLANS`) offers those two, and the plan lists on its dashboard and analytics pages show those two.
3. `PUT /api/branding` accepts `customDomain` for an organisation on any plan. `requireEnterprise`, `EnterpriseFeature` and `services/plan-access.ts` are deleted; nothing else called them.
4. `markOrgPaid` sets the plan to `seat` without exception.
5. The billing page has no Enterprise case: `canStartSubscription` depends on the billing state only, and the "managed by ChannelOps" card is removed.
6. The customer-facing pages and menus carry no tier words. `/features/enterprise` is removed and its address redirects to `/pricing`; the menu entry goes. The other pages (`solutions/fintech`, `solutions/open-source`, `features/segments`, `features/branded-reach`, `docs`, and the BYOK, archive and branding settings pages) say that every feature is included and the price is per seat. The branding settings page no longer labels the custom domain "Enterprise".
7. `SAAS_PRD.md` and `CLAUDE.md` describe one seat-based plan with no Enterprise tier and no old tier names; the SLA, per-customer bots, own WhatsApp number, BYOK, IP allowlisting and EU data residency are written as the owner decides below; `SAAS_PRD.html` is regenerated.
8. The api reads any plan value other than `trial` as `seat` for behaviour, so an organisation left on `enterprise` before the data step runs is never treated as a trial or as unpaid. The owner's data step (below) is still run so the data is clean.
9. A new ADR (0029) records that seats are the only plan.
10. Tests: existing tests that assert Enterprise behaviour change in their own commit with the reason in the PR; new tests show a seat-plan organisation can set a custom domain, staff cannot send `enterprise`, and `markOrgPaid` leaves `seat`. Lint ceilings and the copy-paste threshold do not rise; code that goes away lowers them in the same pull request.

## Design
Mostly deletion. The one behaviour change is the custom domain: `routes/branding.ts` stops calling `requireEnterprise` and goes straight to the existing domain-claim check (`domainClaimedByAnother`). The Enterprise cases in `billing-records.ts` and the billing page collapse to the seat path. The api reads a plan only through `getOrgPlan`'s string and `plan === 'trial'` checks, so requirement 8 is one place: wherever the api compares to `'seat'`, it compares to `!== 'trial'` instead (the exact places are listed in the plan).

### Data
No migration. `orgs.plan` is `text NOT NULL DEFAULT 'trial'`. The owner runs this once, after the api release is deployed, on the live database. First the check:

```sql
SELECT id, name, plan FROM orgs WHERE plan NOT IN ('trial', 'seat');
```

and, if the owner approves the rows it returns:

```sql
UPDATE orgs SET plan = 'seat' WHERE plan NOT IN ('trial', 'seat');
```

I never run either against the live database. The throwaway test database has no such rows after the code change.

### Interfaces
- `PATCH /api/admin/orgs/:id`: `plan` is `z.enum(['trial', 'seat'])`. A request with `enterprise` is a 400 (plain message from the existing validator hook).
- `PUT /api/branding`: no 402 for a custom domain any more. The 409 "That domain is already used by another organisation" stays.
- Web routes: `/features/enterprise` redirects to `/pricing`. No new routes, no env vars, no queue jobs.
- API contract: the admin plan list changes. The admin app and the api release together (same tag).

## Policy check
+--------------------------------------------------------------+--------+----------------------------------------------+
| Policy                                                       | Result | Note                                         |
+==============================================================+========+==============================================+
| Consistent with SAAS_PRD.md (or the departure is stated)     | pass   | The PRD is updated in this unit to say the   |
|                                                              |        | same.                                        |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new    | pass   | Carries out ADR 0020; ADR 0029 records the   |
| ADR                                                          |        | removal.                                     |
+--------------------------------------------------------------+--------+----------------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, | pass   | Copy says "every feature is included", no    |
| one variant per platform)                                    |        | tier words.                                  |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Layering: routes HTTP only, services logic, repositories     | pass   | Deletions only.                              |
| queries                                                      |        |                                              |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Migrations have a working DOWN and replay on an empty        | n/a    | No migration; the data step is run by the    |
| database                                                     |        | owner.                                       |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Tenant isolation: no query can return another org's rows     | n/a    | No query added.                              |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env   | pass   | No env vars.                                 |
| vars in .env.example                                         |        |                                              |
+--------------------------------------------------------------+--------+----------------------------------------------+
| API contract change: api and web released together           | pass   | The admin plan list narrows; the api, web    |
|                                                              |        | and admin release in one tag.                |
+--------------------------------------------------------------+--------+----------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit      | pass   | Requirement 7.                               |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Decision made or changed (write the ADR now)                 | yes    | ADR 0029, Proposed.                          |
+--------------------------------------------------------------+--------+----------------------------------------------+

## Flagged concerns
- The owner must answer the four open questions from the intent before the plan is approved. The spec carries a recommendation for each (below); none is built on an unconfirmed answer.
- Removing the custom domain gate lets every seat customer point a domain at us. The domain-claim check and the DNS proof stay, and no other cost is attached to it in the code. The owner confirms that is acceptable.

## Open questions resolved
Recommendations, waiting for the owner:
- **Live organisations on `enterprise`:** unknown to me. The owner runs the check query above. Recommendation: move them to `seat`.
- **The SLA:** recommendation: drop it from the product and the pages. If the owner wants one, it is a promise written once outside the plan, not a tier.
- **Per-customer bots, own WhatsApp number, BYOK, IP allowlisting, EU data residency:** the code does not gate them (the only plan check in the api is the custom domain). Recommendation: the PRD and pages say they are open to every customer where they exist, and the ones not built stay marked "not built", not "Enterprise".
- **Custom pricing for one large customer:** recommendation: none. One seat price, set in the admin app (ADR 0020). A per-organisation price is a later decision if a customer needs it.

## Out of scope
- A per-organisation price or discount.
- Building any of the features the PRD lists but the product does not have yet (per-customer bots, own WhatsApp number, IP allowlisting, EU data residency).
- Changing seat prices, credits or the payment provider.
- Removing the `planOverride*` limit overrides in the admin app.
