---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-158-schedule-and-time-zones
adr: none
implements: []
external_refs: ["#530", "DEV-158", "owner observations 13 and 17 after DEV-157"]
---

# Intent: Stop or change a scheduled message, and choose a time zone with a modern date and time picker

## Problem
Two things the owner hit while using the product:

1. **A scheduled message cannot be stopped or changed.** The announcement page shows its Stop button only when the status is
   `approved`, and no announcement ever has that status (a scheduled one is `scheduled`), so the button never appears although the
   API can cancel it. A scheduled announcement also cannot be edited: the update route accepts drafts only. Someone who changes
   their mind about the time, the content or the email subject has no way to act.
2. **Setting a date and time is dated and has no time zone.** Every place that sets one (the send time in the composer, the
   request-confirmation deadline, the reminder deadline, approval availability, legal hold) uses the browser's plain
   `datetime-local` input, which looks old and reads and writes in the browser's own zone. There is no way to say "9am in
   Lagos" from a laptop set to London, and the zone is not shown anywhere.

## Proposed outcome
- A scheduled announcement can be stopped from its page, and can be changed: time, content and subject. A change to the content
  of a message that needed approval is approved again, not slipped through.
- One date-and-time picker used wherever a time is set: a calendar and a time field that look current, with a time zone choice
  that starts on the person's own zone. What is stored is still UTC; the picker says which zone it means and shows the same
  moment in UTC.
- Times shown for a schedule or a deadline name their zone.

## Affected users and systems
- Users: operators and drafters who schedule messages and set deadlines; approvers when a changed scheduled message goes back for approval.
- Systems: web (announcement page, composer, reminders new, settings approval availability and legal hold, a new picker component,
  its time zone list), api (announcement routes and service for stopping and changing a scheduled message), worker (a message
  that was scheduled must not send after it is stopped or changed; to be confirmed in the spec), `SAAS_PRD.md` (scheduling and
  time zone sections).
- Governing ADRs: 0017 (layering), 0028 (Space rule: who may stop or change), the product rule "`send_at` is stored in UTC always".

## Constraints
- Plain language in the UI ("Stop sending", not "cancel job"). App screens stay light-only with the CSS variables from `globals.css`.
- UTC stays the stored form; the browser converts before the request, as the product rule says.
- A new web dependency (for the calendar) needs the owner's yes before it is added.
- No change to the reminders feature set here: reminders get the picker for their deadline; the larger reminders rebuild (max sends,
  edit, full editor, time zone per reminder) is its own unit that follows this one and reuses the picker.
- Migrations, if any, have UP and DOWN and replay on an empty database.

## Open questions
- [x] How does a person change a scheduled message? Recommendation: "Edit" takes it back to a draft (the schedule time is kept, any
  credit hold is released, the BullMQ job is dropped) and opens the composer; sending it again goes through the same approval and
  checks as a new message. In-place editing would let changed content skip approval. Owner: decided, accepted with the recommendation (2026-12-23).
- [x] Where does the person's default time zone come from? Recommendation: the browser's zone, a choice per picker, and the last
  choice remembered in the browser, with no saved profile setting and no migration in this unit. A saved per-person or
  per-organisation zone can come later. Owner: decided, accepted with the recommendation (2026-12-23).
- [x] The calendar: build it ourselves or add a small library (react-day-picker, the one the shadcn calendar uses)? Recommendation:
  react-day-picker for the calendar, our own time field and time zone list. Owner: decided, accepted with the recommendation (2026-12-23); the dependency is approved.
- [x] Which places count as "anything that sets a date and time"? Recommendation: every current `datetime-local` and date input
  (composer send time, request-confirmation deadline, reminder deadline, approval availability, legal hold) and nothing else.
  Owner: confirmed, accepted with the recommendation (2026-12-23).
- [x] How does the time zone choice relate to "send at each partner's local time" (`localTimeSend`)? Recommendation: unchanged; the
  picker sets the base moment, local-time send still shifts it per partner. Owner: confirmed, accepted with the recommendation (2026-12-23).

## Acceptance
- On a scheduled announcement the owner sees a Stop button that works, and an Edit that returns it to a draft they can change and
  schedule again; a stopped message does not send.
- Every place that sets a date and time uses the same picker, with a time zone choice that starts on their own zone, and the
  saved moment is the right UTC time (checked by picking a zone other than the browser's).
- Lists and pages that show a scheduled time or a deadline name the zone.
