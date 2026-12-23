---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-158-schedule-and-time-zones
---

# Plan: Stop or change a scheduled message, and choose a time zone with a modern date and time picker

Two pull requests. The first makes a scheduled message stoppable and editable, and fixes the worker so a stopped or edited message
cannot still send at its old time. The second adds one modern date, time and time zone picker and uses it in every place a time is
set, and shows schedule and deadline times with their zone.

## Execution detail

### Files that change
- `worker/src/processors/announcement.ts`, `worker/src/processors/channel-dispatch.ts` (modified): skip a live send whose announcement is draft, pending approval or cancelled, or scheduled for more than a minute later.
- `api/src/services/dispatcher.ts` (modified): job id `send:live:<id>:<sendAtMs>` for a delayed live send; `removeScheduledJob`.
- `api/src/services/announcement.ts` (modified): `cancelAnnouncement` removes the job; new `unscheduleAnnouncement`.
- `api/src/repositories/delivery.ts`, `api/src/repositories/announcements.ts` or the acks repository (modified): delete the prepared delivery and confirmation rows of one announcement, scoped by `orgId`.
- `api/src/routes/announcements.ts` (modified): `POST /:id/unschedule`.
- `web/src/app/(app)/announcements/[id]/page.tsx` (modified): Stop sending and Edit on `scheduled`, not `approved`; zone name on the scheduled time (PR 2).
- `web/src/lib/api.ts` (modified): `announcements.unschedule`.
- `web/package.json`, `web/package-lock.json` (modified, PR 2): `react-day-picker`.
- `web/src/lib/zoned-time.ts` (new, PR 2): `zonedToUtc`, `utcToZoned`, zone list, remembered zone.
- `web/src/components/DateTimePicker.tsx` (new, PR 2): calendar, time field, zone choice, UTC line.
- `web/src/lib/fmt.ts` (modified, PR 2): `fmtDatetimeZone`; `toLocalInputValue` is removed when nothing uses it.
- `web/src/app/(app)/announcements/new/page.tsx`, `reminders/new/page.tsx`, `reminders/[id]/page.tsx`, `settings/approval-availability/page.tsx`, `settings/legal-hold/page.tsx`, the announcements list and `web/src/lib/submit-options.ts` (modified, PR 2): the picker and the zone display.
- Tests (new): `worker/src/__tests__/announcement-status-guard.test.ts`, `api/src/__tests__/announcement-unschedule.test.ts`, `web/src/__tests__/zoned-time.test.ts`, `web/src/__tests__/date-time-picker.test.tsx`, `web/src/__tests__/scheduled-announcement-actions.test.tsx`. Modified: `web/src/__tests__/local-input-value.test.ts` and any page test that types into a `datetime-local` input.
- `SAAS_PRD.md` (+ `python3 build_prd_html.py`): scheduling, the picker, time zones, stopping and editing.

### Order of work
PR 1: stop and edit
1. Failing worker test first, as its own commit: a cancelled scheduled announcement must not send; a draft must not send; a scheduled one for the future must not send early. Verify: the test fails on today's code (`cd worker && npx vitest run src/__tests__/announcement-status-guard.test.ts`).
2. Worker guard in `processAnnouncement` and `processChannelDispatch`. Verify: the new test and the worker suite pass.
3. Dispatcher job id and `removeScheduledJob`; `cancelAnnouncement` removes the job. Verify: api cancel test.
4. Repository deletes, `unscheduleAnnouncement`, the route, the activity log entry. Verify: `announcement-unschedule.test.ts` (status, holds, rows, job removed, 403 for a Viewer, 400 for a non-scheduled status, 404 for another organisation).
5. Announcement page: Stop sending (with its one-line confirmation) and Edit on `scheduled`; Edit goes to `/announcements/new?draftId=<id>`. Verify: web page test; browser: schedule a draft, stop it, schedule another, edit it, reschedule it.
6. PRD. Verify: `python3 build_prd_html.py`.

PR 2: picker and zones
7. `zoned-time.ts` with its tests, including daylight saving (skipped hour, repeated hour) and a zone different from the machine's. Verify: `zoned-time.test.ts`.
8. Add `react-day-picker`; build `DateTimePicker`. Verify: component test (day, time, zone change, UTC line, remembered zone); browser look in the composer.
9. Use the picker in the composer (send time and confirmation deadline), the reminder form, and the two settings pages; keep ISO UTC in state; remove the `datetime-local` inputs and `toLocalInputValue` if unused. Changed tests are their own commit with the reason. Verify: no `datetime-local` left (`grep`), web tests, browser walk of each page.
10. `fmtDatetimeZone` where a schedule or a deadline is shown. Verify: tests and the browser.
11. PRD. Verify: `build_prd_html.py`.

### Pull requests
1. Stop and edit a scheduled message (steps 1 to 6; api, worker, web; no migration). Carries this unit's intent, spec and plan.
2. The picker and time zones (steps 7 to 11; web only; plan status `done` in its last commit).
Each: lint, format, typecheck, duplicates, tests, a browser walk-through, `/code-review high`, recorded in `review.md`.

### Risks and mitigations
- A scheduled job already in the queue has no new job id -> the worker guard is the backstop and covers every job; removal by id applies from this release on.
- Deleting delivery or confirmation rows on Edit removes data -> only rows of a `scheduled` message, which has not started; the test asserts that nothing is deleted for another status or another organisation.
- A time zone conversion error saves a wrong UTC moment -> the conversion is tested against fixed known instants for several zones and across both daylight saving changes, and the browser check picks a zone other than the machine's.
- Replacing the inputs breaks existing page tests that type a `datetime-local` value -> those tests change in their own commit with the reason; the assertions about the saved UTC value stay.
- The new library bundle size -> the calendar is loaded where the picker is used, and `next build` is checked.

### Proof
- Tests: requirement 5 by the worker guard test (fails on today's code); 1 to 4 and 6 by the unschedule, cancel and page tests; 7 to 12 by the conversion, picker and page tests; 13 by the PRD diff.
- Manual: schedule a draft for a few minutes ahead, stop it, and confirm nothing is sent when the time passes; schedule another, Edit it, change the time and text, send again; pick a time in another zone in the composer, a reminder and a settings page and check the saved UTC value.

## Deviations log

- PR 1: the queued job id is `send-live-<id>-<sendAtMs>`, not `send:live:<id>:<sendAtMs>`, because BullMQ rejects `:` in a custom job id.
- PR 2: changing the zone of a time that is already set only changes how it is shown (the spec left this open; the review showed that moving the moment would silently change a saved schedule). With nothing set yet, the chosen zone is how the day and time are read.
- PR 2: a time that has passed is refused by the picker with a plain message and is not handed to the form (spec 11); the field keeps its earlier value.
- PR 2: an edited draft's saved schedule is loaded back into the composer (so Edit keeps the send time visibly); `LoadedDraft` gained `sendAt`.
- PR 2: legal hold sent the raw `datetime-local` text, which the API's `datetime()` check rejects; it now sends a UTC time.
