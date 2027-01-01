---
stage: intent
status: accepted
author: claude
created: 2027-01-01
branch: feat/dev-188-correction-title
adr: none
implements: []
external_refs: ["#896", "DEV-187"]
---

# Intent: Correct an announcement's title when sending a correction

## Problem
The "Send a correction" dialog changes only the message text. If the title was wrong, an operator cannot fix it. A message
that is edited in place keeps the title it went out with, a correction sent as a new message goes out under the heading
"Correction", and the saved title of the announcement does not change. The only way to fix a typo in a title is to send a
whole new announcement.

## Proposed outcome
- The dialog has an optional Title field above the message, filled with the current title. Changing it is optional.
- When the title is changed, each message that is edited in place shows the new title, on every platform where the title
  can be edited in place.
- A correction sent as a new message uses the corrected title instead of "Correction".
- The announcement's saved title is updated, so the announcement page, history and lists show the corrected one.
- Before sending, the "What will happen" list says for each platform whether the title will change, so nobody is surprised
  where a platform cannot show a new title on an edited message.
- Leaving the title alone behaves exactly as corrections do today.

## Affected users and systems
- Users: operators sending corrections; partners reading them.
- Systems: web (`CorrectionDialog`, its plan list), api (the correction route and its schema, the correction record),
  worker (the correction processor and the per-platform editors), possibly a migration if the correction record must keep
  the new title. `SAAS_PRD.md` section 8.9.
- Governing ADRs: none found that constrain this; the spec confirms.

## Constraints
- Plain language in the UI ("Title", not "subject" or "heading").
- Titles with per-partner variables cannot be rebuilt per recipient; the spec must say what happens to them.
- One variant per platform; a title change must not cause a separate render per channel.
- A migration, if any, has a working DOWN.
- The api and web are released together (the correction request changes).

## Open questions
- [ ] Which platforms can show a new title on an edited message, and which cannot? The spec answers this from the code.
- [ ] Should a changed title be recorded in the announcement's history? Owner: the owner.

## Acceptance
- An operator changes a typo in a title, sends the correction, and the Discord embed, Slack message and Telegram message
  that were edited show the new title, and the announcement page shows it too.
- The dialog tells the operator beforehand where the title cannot change.
- A correction with an unchanged title behaves as it does today.
