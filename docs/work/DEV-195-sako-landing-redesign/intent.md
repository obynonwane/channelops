---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2027-01-02
branch: feat/dev-195-sako-landing-redesign
adr: none
implements: [0046]
external_refs: ["#941", "DEV-195", "DEV-194", "SAAS_PRD.md section 46.5"]
---

# Intent: Redesign the Sako landing page

## Problem
DEV-194 changed the landing page's logo, colours and headline font but kept its old structure: a long page of animated
demo scenes, cards and a platform strip. It does not look like the direction the owner accepted (Linear for restraint,
Mercury for paper and navy, Stripe docs for hierarchy, Resend and Loops for type-led marketing). The owner said so.
Visitors get a busy product tour where the direction promised a calm, confident page.

## Proposed outcome
- A restrained, type-led landing page built from the hero mock on the approved direction board: a clear Sora headline,
  one short line, one call to action, generous whitespace.
- Far fewer sections, each with one job. One quiet signal animation (a dot out and back) instead of several timed demo scenes.
- The status language (ring, dot, square) shown as a real element, so the page explains itself: a message goes out, responses come back.
- The same copy truths (platforms, 14-day trial, 3 minutes to first send), in plain language.
- Light Paper page, Ink used for the few dark moments, Signal only for the call to action and the signal dot.

## Affected users and systems
- Users: prospective customers and the owner.
- Systems: web only (`web/src/app/page.tsx`, `MegaNav.tsx`, shared public pieces); `CLAUDE.md` landing section and PRD 46.5 follow.
- Governing ADRs: 0046 (Sako brand), 0009 (self-hosted fonts).

## Constraints
- Palette, type and status language are fixed by ADR 0046. No gradients, glossy icons or rainbow platform logos.
- Animation stops under reduced motion. Plain language, no jargon. Light mode.
- No new dependency. Lint ceilings never rise; this should lower the web ceiling since the old page carries many warnings.

## Open questions
- [x] Which sections survive? Answer (recommended, accepted): hero, how it works (three steps), one product view with the status language, platforms, pricing pointer, FAQ, closing call to action. Owner: owner.
- [x] Keep the interactive "Try the demo" box? Answer: dropped from the landing; the sign-up path stays short. Owner: owner.
- [x] Other public pages (features, solutions) stay as they are for now? Answer: yes, a later unit. Owner: owner.

## Acceptance
- The owner looks at the page next to the direction board and says it is the same family.
- Browser walk at desktop and phone width; animation still under reduced motion; web checks pass.
