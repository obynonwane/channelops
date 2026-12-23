---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-159-reminders-rebuild
---

# Plan: Reminders you can understand, edit and write properly

First, the data and the API: reminders get a time zone and attachments, and an edit route that changes a reminder safely (replacing the repeating job when the interval changes). Second, the worker sends the message formatted for each platform with its attachments. Third, the web: the announcement editor and preview are pulled out into shared parts, and the reminder form is rebuilt on them with plain wording, a time zone and an Edit screen. Each part is its own pull request and is checked in the browser before it merges.

## Execution detail

### Files that change
- `api/migrations/0113_reminder_time_zone_attachments.sql` (new): two columns with defaults, UP and DOWN.
- `api/src/db/schema.ts`, `worker/src/db/schema.ts` (modified): new columns.
- `api/src/repositories/reminders.ts` (modified): `updateReminderConfig`, `replaceReminderTargets`, new fields on create.
- `api/src/services/reminder-update.ts` (new): edit rules (status, role, recipients, queue replacement).
- `api/src/routes/reminders.ts` (modified): `PATCH /:id`, new create fields.
- `api/src/__tests__/reminder-update.test.ts` (new), existing reminder tests (modified only where fields are added).
- `worker/src/lib/reminder-format.ts` (new): Markdown to Slack, Telegram and Discord text.
- `worker/src/processors/reminder.ts` (modified): format, attachments, read fresh row.
- `worker/src/__tests__/reminder-format.test.ts`, `reminder-processor` tests (new/modified).
- `web/src/components/MessageEditor.tsx`, `MessagePreview.tsx` (new): extracted from the composer.
- `web/src/app/(app)/announcements/new/page.tsx` (modified): uses the shared parts.
- `web/src/components/ReminderForm.tsx` (new), `reminders/new/page.tsx`, `reminders/[id]/edit/page.tsx` (new), `reminders/[id]/page.tsx` (modified): form, Edit button, zone display.
- `SAAS_PRD.md` and `SAAS_PRD.html` (modified): §21.9.
- Lint ceilings in `api/web/worker` package.json only lowered, never raised.

### Order of work
1. Migration 0113 plus schema in api and worker. Verify: apply up, down, up on a fresh database in `work-pg`.
2. Failing-first style tests for the edit service, then repository functions and the service. Verify: `cd api && npm test -- reminder`.
3. `PATCH /api/reminders/:id` route and new create fields. Verify: api tests, typecheck, lint, format.
4. Worker formatter and processor changes. Verify: `cd worker && npm test`, typecheck, lint.
5. Extract `MessageEditor` and `MessagePreview` from the composer with no behaviour change. Verify: web typecheck, lint, tests, and the announcement composer walked through in the browser.
6. Build `ReminderForm`, new and edit pages, reminder page changes, plain wording and zone display. Verify: web checks and a browser walk-through: create, edit, change interval, add and remove a recipient, deadline zone.
7. PRD §21.9 and HTML; plan status `done` in the last PR. Verify: `python3 build_prd_html.py` leaves no diff.

### Pull requests
1. PR 1 (steps 1 to 4): data, API and worker. Gates: api and worker tests, migration round trip, CI. Does not change any screen, so it is safe to merge first.
2. PR 2 (step 5): shared editor and preview extraction. Gates: no change to the announcement screen in the browser, lint warnings not up.
3. PR 3 (steps 6 and 7): reminder form, edit screen, PRD. Gates: browser walk-through, CI.

### Risks and mitigations
- Extraction breaks the composer -> separate PR, existing tests, browser check of write, preview and send-to steps.
- Two schedules for one reminder after an interval change -> remove the old repeatable by its old interval before adding the new one; test with a mocked queue and check a real queue in Redis in the browser step.
- Worker deployed before the migration -> migration runs first, noted in the PR; columns have defaults.
- Web lint ceiling or duplicate threshold rises -> extraction should lower them; check before each push.

### Proof
- Tests: requirements 1, 4 to 9 and 15 by `reminder-update.test.ts` and a migration round trip; 13 and 14 by `reminder-format.test.ts` and the processor tests; 11 and 16 by lint and the unchanged composer tests.
- Manual: in the browser create a reminder in a chosen zone, edit its message and interval, add and remove a recipient, confirm nothing was sent on save and one repeating job exists in Redis; open the announcement composer and confirm it looks and works as before.

## Deviations log
- 2026-12-23: Removing a recipient on edit deletes only pending targets; confirmed or opted-out ones stay as history, so a person's confirmation is never lost. Spec requirement 6 says "removed", this is the safer reading.
- 2026-12-23: Checked against a real Redis that BullMQ removes a repeating job added with a job id only when the id is passed again. Ending a reminder and removing its owner did not pass it, so the job stayed. PR 1 fixes both through one helper (`reminder-schedule.ts`), with the failing test first, and resume now adds the job again (a no-op when it exists) so an interval edited while paused takes effect.
- 2026-12-23: Two existing worker tests (`reminder-branding`, `telegram-revoked-bot`) and one api test (`seat-removal`) were changed in their own commits: fake reminder rows gained `attachmentUrls`, and the seat-removal assertion expects the job id.
- 2026-12-23: Review of PR 1: recipients stopped by the limit or deadline are restarted when an edit allows another reminder; edit runs in one transaction and always re-adds the job for an active reminder; a PATCH must send channels and audiences together; ended reminders cannot be paused or resumed; a past deadline is refused; attachment addresses must pass `assertAllowedUrl`.
- 2026-12-23: PR 2 also pulls the attachments block out of the composer (`AttachmentsField`) and splits the editor and preview panel into smaller parts, because the web lint ceiling could not rise; the ceiling goes from 209 to 207.
- 2026-12-23: PR 3 splits the reminder form and the reminder page's buttons into small components so no new complexity warning appears; the web lint ceiling goes from 207 to 206. The live preview panel gained a `top` prop because the reminder form has no top bar of its own.
