---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-105-welcome-tour
adr: none
implements: []
external_refs: ["#393", "docs/work/DEV-094-first-time-experience"]
---

# Intent: A welcome tour that shows a new user around the app

## Problem
A new person lands in the app with a sidebar full of items and a small checklist. DEV-094 made the path to a first sent message short, but nothing walks the person through what the app is, where things live, or why each part matters. People who do not know where to start leave, or never find Confirmations and partner replies.

## Proposed outcome
- The first time a person signs in, a welcome modal opens: a short greeting, what ChannelOps does in one line ("Write once. Deliver everywhere. Track every response."), and two choices: "Show me around" and "Skip for now".
- "Show me around" starts a guided tour of five to six steps. Each step dims the page, highlights one real part of the screen (the Compose button, the channels list, Confirmations, partner replies, the checklist, the Help menu) and explains it in a sentence or two, with Back, Next, a progress indicator and a Skip control. The last step points at the first thing to do (connect a channel or send a first message).
- It looks polished: smooth movement between steps, a clear highlight, readable on a phone, keyboard friendly (Esc closes, arrows move, focus stays inside), and no motion when the person prefers reduced motion.
- It shows once per person, not per browser: finishing or skipping is remembered. A "Take the tour" link in the Help area plays it again whenever wanted.
- Plain language, no jargon, as everywhere in the app.

## Affected users and systems
- Users: every new person, org owner or invited teammate. Operators, drafters and viewers see only the steps they can use.
- Systems: web (a tour component, the app shell, sidebar and Help menu), api and database only if the "seen" mark is stored on the user (a column and a route) rather than in the browser; `SAAS_PRD.md` first-time experience section.
- Governing ADRs: 0017 (layering) if an api route is added; 0016 (lint ceilings never raised).

## Constraints
- Plain-language UI; app screens are light-only and use the CSS variables from `globals.css`.
- No new heavy dependency without a reason: a small hand-built component is preferred over a tour library, unless a library is clearly better.
- Migrations need UP and DOWN. Lint and copy-paste ceilings are not raised.
- Must not block the first-value path from DEV-094 or cover important prompts; always skippable.

## Open questions
- [ ] Where is "seen" remembered? Recommendation: on the user's account (shows once across devices, and a teammate who is invited gets their own tour), with the browser as a fallback if the call fails. Owner: Obinna Johnson
- [ ] Who gets it? Recommendation: every new person, with steps trimmed to their role; people who already have an account do not see it unless they choose "Take the tour". Owner: Obinna Johnson
- [ ] Build it by hand or use a library? Recommendation: by hand, so it matches the brand (burnt orange accent, Fraunces headings) and adds no dependency. Owner: Obinna Johnson

## Acceptance
- A brand-new account sees the welcome modal on first sign-in, can take the tour or skip it, and does not see it again after either.
- The tour highlights real parts of the screen on desktop and phone, and works with the keyboard.
- "Take the tour" in Help replays it. The owner judges the look and wording on the running app.
