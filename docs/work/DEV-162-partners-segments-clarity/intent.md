---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-162-partners-segments-clarity
adr: none
implements: [0027]
external_refs: ["#544", "DEV-162", "SAAS_PRD.md 29 Dynamic Partner Segments", "SAAS_PRD.md 47.15 Audiences"]
---

# Intent: Partners and Segments say what they are for, and test channels are clear

## Problem
From the owner's review (items 6, 18, 19, 20):
- The CSV import for partners has a `tags` column, but the "Add partner" form has no tags field, so a partner added by hand cannot be tagged.
- After adding partners it is not clear what a partner is for or when it is used.
- Segments show rules on a card, but it is not clear what a segment is for, when it is used, or whether it works.
- It is not clear how a test channel is connected and what it does.

What the code does today, so the questions are asked against facts:
- **Partners** are records (name, email, phone, tags). A channel can be linked to a partner. They feed the partner portal link, how often a partner has been messaged, and segments. A message is **not** sent to a partner: a send goes to channels, chosen as Everyone, Audiences, or Specific channels (ADR 0027, PRD §47.15).
- **Segments** are saved rules over partners (partner name, tags). Today the only thing a segment does is notify someone when a new partner joins it (worker sweep every 15 minutes). A segment cannot be picked as a place to send, although PRD §29.3 says it can and the empty Partners page says "then target them in a single announcement". That sentence is not true today.
- **Test channels:** a channel is Live or Test (a badge on the Channels page). A test channel only receives test sends, and Test and Live never cross. The page does not say this, and the setup checklist item "Add a test channel" does not say how.

## Proposed outcome
- The Add partner form has a tags field, the same way import does, and a tag already used is easy to reuse.
- The Partners page and the Segments page each say in plain words what they are for, when they are used and what they are not (a send goes to channels, not partners), with no sentence that promises something that does not exist.
- Segments either say honestly what they do today (a saved group of partners; notify me when someone joins) or become something a send can use. The owner chooses (open question 2).
- A customer can tell how to make a channel a test channel, what a test channel receives, and why Live channels never receive a test.

## Affected users and systems
- Users: operators and Space admins who add partners and set up channels; the owner as reviewer.
- Systems: web (`partners/page.tsx`, `segments/page.tsx`, `channels/page.tsx`, add-channel flows, `SidebarNav` setup checklist); api only if a tag list read or segment targeting is needed (`routes/partners.ts`, `routes/personalization.ts`, `repositories/segment-match.ts`); worker `segment-alert`; `SAAS_PRD.md` §29, §7.0, §47.15 and the test/live text.
- Governing ADRs: 0027 (audiences are what a send targets), 0028 (Space roles), 0029 (no feature held back by plan).

## Constraints
- Plain language in the UI: no "env", "ack", "variant". "Space" keeps its one-line meaning.
- A send goes to channels (ADR 0027). Making segments a send target would be a new decision and needs an ADR and a larger unit.
- No new dependency; light theme only; use CSS variables.
- Web changes need a browser walk-through before the PR is done.

## Open questions
- [ ] 1. Test channels (item 6): what exactly was unclear? (a) how to make a channel a test channel while connecting it, (b) what a test channel does, or (c) how to tell test from live on the Channels page. My recommendation: explain all three in place, with no new setting. Owner: owner.
- [ ] 2. Segments: (a) say honestly what they do today and fix the wrong sentence (recommended for this unit), or (b) also let a send pick a segment. (b) is a new decision (ADR) and its own unit; I recommend filing it as a backlog issue, not doing it here. Owner: owner.
- [ ] 3. Partners: is the purpose "records you can link channels to, share a portal link with, and group into segments" the right one to state, or do you intend partners to receive messages directly? Owner: owner.
- [ ] 4. Tags on the form: free text separated by commas like the import (recommended), with the tags already in use offered as suggestions. Owner: owner.
- [ ] 5. Where the explanation goes: one short line under each page title plus a longer "What is this for?" that opens in place (recommended), or the empty state only. Owner: owner.

## Acceptance
- Add partner has tags, and a partner added by hand can be found by that tag in a segment.
- The owner can read the Partners, Segments and Channels pages and say what each is for and when it is used, with nothing promised that does not exist.
- A new customer can create a test channel and knows what it will and will not receive.

## Owner decisions

Accepted on 2026-12-23 with my recommendation on every open question:

1. Test channels: explain how to make one, what it receives and how to tell test from live, in place, with no new setting.
2. Segments: say honestly what they do today and fix the wrong sentence; letting a send pick a segment becomes a backlog issue.
3. Partners: stated as records you link channels to, share a portal link with, and group into segments; they do not receive messages directly.
4. Tags on the form: free text separated by commas, with tags already in use offered as suggestions.
5. Explanation: a short line under each page title plus a "What is this for?" that opens in place.
