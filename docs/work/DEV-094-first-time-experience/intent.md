---
stage: intent
status: draft
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-094-first-time-experience
adr: none
implements: []
external_refs: ["#370", "#368", "SAAS_PRD.md section 7 (Progressive Onboarding)", "SAAS_PRD.md section 0 (first value in under three minutes)"]
---

# Intent: First-time experience, from sign-up to a sent message

## Problem
The owner signed up as a new customer, connected a Telegram group and tried to send. The message failed with "No channels connected to this space". Nothing had said what a Space is, and the same went for Partners and Segments, which sit in the sidebar with no explanation of whether they are needed. Several pages put their content at the left and leave the right of a wide screen empty. A step that has to happen before sending was not enforced before the person got that far. A new customer feels all of this on day one.

`SAAS_PRD.md` section 7 already describes the intended experience: the word "Space" never appears in onboarding, every channel added in onboarding joins the first context automatically, and nothing else is required before the first send (connect a channel, write a message, send a test). The app does not follow it.

## Proposed outcome
A new person goes from sign-up to a sent test message without meeting a term nobody has explained and without a dead end. Where something must happen first, the app asks for it at that point, in plain words, with the next step in reach. Terms that are optional are marked as optional, or are not shown until they matter. Pages use the width of the screen consistently.

## Affected users and systems
- Users: a new customer (the person who signs up and connects the first channel); later, any operator who writes a first announcement.
- Systems: web (sidebar, setup checklist, org setup, channels, compose, partners, segments, spaces pages, layout of the app screens); api (error messages from announcements; where the first space comes from); `SAAS_PRD.md` sections 7, 7.0.2 and the first-value rule.
- Governing ADRs: 0017 (layering), 0020 (seats and credits, for what a trial shows). The "plain language" and "Space hidden during onboarding" rules in `CLAUDE.md`.
- Already done separately: #368, a channel connected with no space joins the organisation's first space (PR #369).

## Constraints
- Plain language in every word a customer sees ("Space" hidden until a second team joins; "Variant", "Ack" and similar words stay out).
- First value in under three minutes, measured from account creation to the first successful test send (the PRD test).
- Existing customers with several spaces must not lose access to them.
- App screens are light-only; check in a browser (light mode) for every page changed.
- Web and api changes that touch the same error or flow are released together.

## Open questions
- [ ] Spaces: hide them until a second team exists, as the PRD says, or keep them visible with a one-line explanation? Owner: Obinna Johnson
- [ ] The PRD's step 0.5 asks "What will you be sending announcements about?" and uses the answer as the first Space's name. Today sign-up asks for an organisation name and a sender display name. Should the PRD step be built, or replaced by what exists? Owner: Obinna Johnson
- [ ] Partners and Segments: shown from day one, shown after the first channel is connected, or only when asked for? What is the one-line explanation each needs? Owner: Obinna Johnson
- [ ] What must be true before the first send (a channel is connected and usable; an email address is verified; something else), and where does the app ask for each? Owner: Obinna Johnson
- [ ] The setup checklist ticks "Connect a channel" when the organisation has one. Should it tick only when the channel can be used in the space the person is working in? Owner: Obinna Johnson
- [ ] Layout: centre the content, fill the width, or cap it at a width, and on which pages? Owner: Obinna Johnson
- [ ] When an organisation has several spaces and connects a channel, which space gets it? Today it is the first (#368). Should the app use the space the person is working in? Owner: Obinna Johnson

## Acceptance
- A fresh account goes from sign-up to a sent test message in under three minutes with no unexplained term and no dead end, checked in a browser and recorded in this unit's notes.
- Every page an operator meets before the first send uses the screen width consistently, in light mode.
