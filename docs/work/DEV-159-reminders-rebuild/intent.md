---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-159-reminders-rebuild
adr: none
implements: []
external_refs: ["#533", "DEV-159", "SAAS_PRD.md reminders"]
---

# Intent: Reminders you can understand, edit and write properly

## Problem
The owner's feedback on reminders (observations 7 to 10):
- "What is max send in Reminders": the field is unexplained. In the code it is the most times one recipient is reminded before ChannelOps stops (default 10, up to 100), so "Max sends" means nothing to a person.
- "I should be able to determine the timezone": a reminder repeats every N hours from the moment it is created and has an optional deadline, but nothing says which time zone anything is in.
- "I should be able to edit reminder": once created, a reminder cannot be changed. The page only offers pause, resume and end, so a typo in the message or a wrong interval means ending it and starting again.
- "Reminders should be a full editable section just like the announcement section": the reminder form is a title and a plain box for the message. It has none of the writing tools of an announcement (formatting toolbar, live preview per platform, attachments, recipient choice), so it does not look like the same product.

## Proposed outcome
- The form says in plain words what each setting does. "Max sends" becomes a plain sentence (for example "Stop reminding a person after __ reminders") with the default and its limit explained.
- A reminder has a time zone, chosen with the date and time picker added in DEV-158 (default the browser's zone), shown wherever the deadline is shown, and used to read the deadline.
- An active or paused reminder can be edited: title, message, how often, the deadline, the limit, and who it goes to. A change takes effect from the next round and does not resend anything. An ended reminder stays read-only.
- Writing a reminder looks and works like writing an announcement: the same message editor and toolbar, a live preview per platform, the recipient picker, and the same steps, with wording that says it is a reminder.

## Affected users and systems
- Users: operators and Space admins who send reminders; recipients see the reminder message and are unaffected otherwise.
- Systems: web (reminders pages, the message editor and live preview shared with the announcement composer), api (`/api/reminders`: a change route, a time zone on a reminder), worker (the reminder processor reads the message and the interval), db (a time zone column on `reminder_configs` if the zone is stored), `SAAS_PRD.md` reminders section.
- Governing ADRs: 0017 (layering, tenant scope), 0028 (Space roles for who may change a reminder), 0030 (paging).

## Constraints
- Plain language: no "ack", "interval", "max sends" in the UI; words a partner manager would use.
- `deadline_at` stays UTC; the zone is how it is entered and shown.
- A migration needs UP and DOWN and replays on an empty database; a new column has a default.
- Reuse the announcement composer's editor and preview rather than copying it, and keep the web lint ceilings and duplicate-code threshold where they are.
- Release api, web and worker together if the worker reads anything new.

## Open questions
- [ ] Time zone: store one per reminder (a new column, so the deadline and the "every N hours" rounds are described in that zone), or only convert the deadline to UTC as DEV-158 does and show the zone? Recommendation: store it, because a reminder lives for days and its owner expects to see the same zone later. Owner: owner.
- [ ] Should "every N hours" become a daily time of day in the chosen zone ("every day at 09:00") instead of a plain interval? Recommendation: no, keep hours for now and say so; a time-of-day schedule is a larger change. Owner: owner.
- [ ] What may be edited on a reminder that has already been sent at least once? Recommendation: title, message, interval, deadline, limit and recipients (adding recipients starts them from zero; removing stops them). The announcement it came from is not changeable. Owner: owner.
- [ ] How far should "full editable section like announcements" go? Recommendation: the same editor, toolbar and live preview per platform plus attachments, and the same recipient picker; not the announcement-only extras (campaigns, approval flow, link tracking, requesting confirmation, scheduling for later). Owner: owner.
- [ ] Is the limit ("stop after N reminders") worth keeping as a number the person sets, or should it be hidden behind a sensible default shown only under "More options"? Recommendation: keep it, explained in one sentence, under the cadence settings. Owner: owner.

## Acceptance
- A person who has never seen the screen can say what every setting does without asking.
- A reminder can be created in a chosen time zone and its deadline reads the same on every page, with the zone.
- An active reminder can be edited, the next round uses the change, and nothing is resent on save.
- The reminder form and the announcement form use the same message editor and preview and look like the same product.

## Owner decisions
Accepted on 2026-12-23 with the recommendation on each of the five open questions: store a time zone on each reminder; keep "every N hours"; edit title, message, interval, deadline, limit and recipients after a first send; reuse the announcement editor, toolbar, preview, attachments and recipient picker but not the announcement-only extras; keep the limit as a number, explained in one sentence.
