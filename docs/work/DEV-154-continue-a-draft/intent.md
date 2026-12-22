---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-22
branch: feat/dev-154-continue-a-draft
adr: none
implements: []
external_refs: ["#500", "DEV-154"]
---

# Intent: Continue a draft announcement to send

## Problem
A draft announcement can be opened, but the page offers only "Edit draft" (title and message text) and "Delete draft". There is no way to
format it, review it and send it. The compose page cannot open an existing draft, so the only route is to copy the text into a new
announcement and delete the draft. The page even says "Submit this announcement to see delivery status", with nothing to submit it with.
A draft is created when someone clicks "Format for all channels", so every person who leaves part-way, or comes back later, ends up here.

## Proposed outcome
- A draft has a clear "Continue" action that reopens it in the same compose and send steps, with its title, message and recipients
  already filled in, so the person can format, review and send (or submit for approval) without retyping.
- Sending from a continued draft uses the same checks as a new one (duplicate and volume warnings, approvals, who may send).
- A person who may only draft (Space Drafter) can continue it up to the point they may take it, and nobody sees a button that then
  refuses them.
- A continued draft does not leave a second copy behind.

## Affected users and systems
- Users: operators and org admins who start a message and finish it later; drafters; approvers who receive a submitted draft.
- Systems: web (the draft page `announcements/[id]`, `DraftControls`, the compose page `announcements/new`); api (announcements
  routes already allow updating a draft, including recipients; a way to read a draft back for the compose page may be needed);
  SAAS_PRD.md announcements and roles sections. No table is expected to change.
- Governing ADRs: 0027 (recipients fixed at approval), 0028 (Space scoping, "not found" never "forbidden"), 0017 (layering).

## Constraints
- Plain language in the UI ("Continue", not "resume session" or similar).
- Roles hold: Drafters create and edit drafts but cannot send; sending and approvals keep their present rules.
- Api and web released together if the api contract changes.
- Must not weaken the send checks: a continued draft goes through the same validation as a new one.

## Open questions
Answered by the owner on 2026-12-22 ("accepted with your recommendations"):
- [x] Continue reopens the compose page, so there is one way to send. The draft page does not gain its own Format, Review and Send.
- [x] "Continue" is on the draft page. A "Continue" action on the announcements list is not part of this unit (no recommendation was
  made for it, so the smaller scope stands; it can follow as its own unit).
- [x] A Drafter's "Continue" ends at "Submit for approval", never at a send they may not do.
- [x] Old untouched drafts are not cleaned up or flagged. Out of scope.

## Acceptance
- From the draft in the screenshot, one click on "Continue" reaches the format and review steps with the text and recipients kept, and
  "Send now" sends it once, leaving no second draft.
- A Drafter is never offered a step they cannot finish.
