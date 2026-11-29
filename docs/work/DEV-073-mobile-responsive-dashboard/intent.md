---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-11-29
branch: feat/dev-073-mobile-responsive-dashboard
adr: none
implements: []
external_refs: ["#117", "DEV-073", "SAAS_PRD.md section 37", "SAAS_PRD.md section 45.8", "SAAS_PRD.md Phase 2 build list"]
---

# Intent: Mobile-responsive dashboard

## Problem
Operators are often away from a desk when something needs a decision: an urgent announcement waits for approval, or a
partner asks a question in the middle of an incident. The PRD (section 37.1) names these two moments as the reason for
a mobile experience. The product is laid out for laptops and large monitors, and the PRD lists the mobile-responsive
dashboard as unbuilt Phase 2 work. It is not yet known how much of the existing app already works at phone width
(AppShell has an off-canvas sidebar, but no page has been checked at a phone width).

## Proposed outcome
An operator on a phone can, without a laptop:
- see what needs them now: approvals waiting, open partner questions, recent sends with delivery and confirmation counts;
- approve or reject an announcement after reading its preview;
- read a partner question and send a plain-text reply.

Drafting a long announcement stays desktop-first. Channel setup, Auto-pilot configuration, the Developer API and API health
pages may be degraded on a phone (PRD section 45.8).

## Affected users and systems
- Users: org owners, org admins and space operators who approve and reply (roles in CLAUDE.md); not partners.
- Systems: `web` only to start: `web/src/components/AppShell.tsx`, the dashboard, announcements (approval),
  conversations (partner questions) and reminders (confirmation progress) pages under `web/src/app/(app)/`. The
  `api` is touched only if an approval or reply route is missing or unusable from a phone.
- PRD sections: 37 (Mobile Operator Experience), 45.8 (Responsive Behaviour, breakpoints), Phase 2 build list.
- Governing ADRs: none apply directly. ADR 0014 and 0015 govern the process.

## Constraints
- Locked stack: Next.js 15 App Router, no new UI framework.
- Plain-language UI wording rule in CLAUDE.md.
- Light and dark mode both render correctly (CLAUDE.md rule 6): no hardcoded colours.
- Breakpoints as in PRD section 45.8; phone layout is below 768px.
- Any API contract change means api and web are released together.

## Open questions
Accepted by the owner on 2026-11-29 as written, without answers to these. They are carried forward to the spec, where the
recommended default stands unless the owner says otherwise.

- [ ] Are PWA install, browser push notifications (PRD 37.3) and biometric re-confirmation before approving (37.4) in this unit, or later ones? Owner: Obinna. My recommendation: later, as separate units. They add a service worker, a push provider and a device-auth flow, which is most of the risk, and approving on a phone does not depend on them.
- [ ] Is there an approval workflow in the product today, and on which plan? Starter has none (CLAUDE.md pricing table). The spec stage will read the code to answer this; if it is missing the unit grows. Owner: spec stage.
- [ ] What phone widths and browsers count as supported? Proposed: 375px and 390px wide, current Safari on iOS and Chrome on Android. Owner: Obinna.
- [ ] Is "ready" judged by a person using it on a real phone, by automated browser checks, or both? Owner: Obinna.

## Acceptance
- On a phone-width screen, an operator can approve and reject, view confirmation progress, and reply to a partner question.
- No horizontal scroll on the pages in scope at 375px; tap targets usable by thumb.
- Light and dark mode both checked on those pages.
