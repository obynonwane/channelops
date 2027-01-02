---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2027-01-02
---

# Spec: Redesign the Sako landing page

The landing page becomes a short, type-led page in the accepted Sako direction: one headline, one call to action, a
quiet signal animation, and six small sections. The old long page of timed demo scenes is removed. Only the landing page
and its navigation change; features, solutions and pricing pages stay.

## Requirements
1. `/` shows, in order: navigation, hero, how it works, one product view, platforms, pricing pointer, FAQ, closing call to action, footer. No other sections.
2. The hero has the headline "One message out. Every response back." in Sora Bold, one line of plain support text, one Signal call to action with ink text ("Get started free"), one quiet text link ("See pricing"), and the out-and-back Signal dot.
3. How it works is three steps with one sentence each: write once, Sako sends it to every channel, see who confirmed.
4. The product view is a static, real-looking delivery list that uses `StatusDot` for all five statuses (waiting, sent, delivered, read, failed), each with its word. It does not auto-advance.
5. Platforms is one row of names (text and monochrome marks), not brand-colour logos.
6. The pricing pointer states "one price per seat, every feature" and links to `/pricing`; it shows no prices, so nothing can go out of date.
7. The FAQ keeps the existing questions that are still true, as plain expandable rows.
8. The closing call to action is an Ink band with the same Signal button.
9. The animation (the hero demo loop: typing editor, send, orbit; replacing the hero dot at the owner's request) stops under `prefers-reduced-motion`; no other animation or timer runs on the page.
10. The page works at 375 px width and at 1440 px; there is no horizontal scroll.
11. No gradients, glossy icons, emoji icons or coloured platform logos; only Paper, Ink, Signal, Coral deep and the status colours.
12. Removed: the dark network scene, partner-replies scene, confirmation scene, API health scene, the demo box, the ticker. Their unused code is deleted, and the web lint ceiling is lowered to the new measured count.
13. `MegaNav` keeps its menus (they link to pages that still exist) and gets the calmer look: Paper background, hairline bottom border, ink text, Ink "Get started" button.
14. `CLAUDE.md` (landing section: sections in order) and `SAAS_PRD.md` 46.5 describe the new page in the same PR.
15. A test renders the page and asserts requirement 1 (section order), 2 (one call to action), 4 (five status markers), 6 (no currency figure) and 9 (the dot's CSS is switched off under reduced motion).

## Design
`web/src/app/page.tsx` is rewritten as small components in `web/src/components/landing/` (Hero, HowItWorks,
ProductView, Platforms, PricingPointer, Faq, ClosingBand), each under 100 lines. Styling uses the CSS variables in
`globals.css`, not inline literal colours. The page stays a server component except the FAQ rows, which use the native
`details` element, so the page needs no client JavaScript.

### Data
None. No migration.

### Interfaces
Web only. No route, env var or API change.

## Policy check
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| Policy                                                                                 | Result            | Note                                     |
+========================================================================================+===================+==========================================+
| Consistent with SAAS_PRD.md (or the departure is stated)                               | pass              | 46.5 is rewritten in this unit           |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR                          | pass              | ADR 0046 and 0009 followed               |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per platform) | pass              | plain language                           |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| Layering: routes HTTP only, services logic, repositories queries                       | n/a               | web only                                 |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| Migrations have a working DOWN and replay on an empty database                         | n/a               |                                          |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| Tenant isolation: no query can return another org's rows                               | n/a               |                                          |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| Access: a role-by-route table names the role every changing route needs                | n/a               | no route                                 |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example        | pass              | none added                               |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| API contract change: api and web released together                                     | n/a               |                                          |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                                | pass              | requirement 14                           |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+
| Decision made or changed (write the ADR now)                                           | no                | implements 0046; the CLAUDE.md locked    |
|                                                                                        |                   | section order is edited, not a new ADR   |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------+

## Flagged concerns
- `CLAUDE.md` calls the landing section order "locked". This unit changes it on the owner's instruction (the intent's accepted answer on sections); the edit is made in the same PR.

## Open questions resolved
- Which sections survive -> the list in requirement 1.
- Keep the demo box -> no.
- Features and solutions pages -> unchanged, later unit.

## Out of scope
- Features, solutions, pricing, blog, docs and status pages. Copy rewrites beyond what the sections need.
- Screenshots or video of the real product.
