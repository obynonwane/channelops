---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: claude
created: 2027-01-01
branch: feat/dev-188-correction-title
---

# Plan: Correct an announcement's title when sending a correction

First the back end: the correction record gets a place for the corrected title, the correction route accepts it, and the
worker puts the title back into every edited message (today it drops it on five platforms), using the corrected one when
there is one. The worker also sets the saved title after the correction goes out. Then the dialog gets its Title field and
the per-platform "title changed or kept" wording, and the documents are updated. It ships as two pull requests: back end
first (nothing visible changes except edits keeping their title), then the dialog and docs.

## Execution detail

### Files that change
- `api/migrations/0146_correction_title.sql` (new): nullable `corrected_title` on `correction_log`, with DOWN.
- `api/src/db/schema.ts`, `worker/src/db/schema.ts` (modified): the column.
- `api/src/repositories/corrections.ts`, `api/src/routes/announcements.ts` (modified): store and accept `correctedTitle`.
- `worker/src/lib/title-line.ts` (new): the title in the form each platform's sender uses (`titleLine(platform, title)`).
- `worker/src/senders/discord.ts` (modified): `editDiscordMessage` also sets the embed title.
- `worker/src/processors/correction.ts` (modified): edits carry the title; new messages use it; the saved titles are set
  after the dispatch.
- `web/src/components/CorrectionDialog.tsx`, `web/src/lib/correction-plan.ts`, `web/src/lib/api.ts` (modified): the field,
  the rules and the wording.
- `SAAS_PRD.md` and `SAAS_PRD.html` (8.9), `CLAUDE.md` (data model line for `correction_log`), plan status.
- Tests: `api/src/__tests__/correction-title.test.ts` (new), `worker/src/__tests__/title-line.test.ts` (new),
  `correction-processor.test.ts` and `discord-sender.test.ts` (extended), `web/src/__tests__/correction-dialog.test.tsx`
  and `correction-plan.test.ts` (extended).

### Order of work
1. Migration and schema. Verify: apply 0146 up, down and up again on an empty local Postgres (port 5544); `npm run typecheck` in api and worker.
2. Api: zod field (trimmed, 1 to 200, no `{{`), store it, role test for the unchanged access. Verify: `cd api && npx vitest run correction-title` (local Postgres, never the hosted one).
3. Worker tests first, for the bug: an edit on Slack, Mattermost, Teams, Google Chat and Rocket.Chat keeps the title. They fail on today's code. Verify: the new tests fail before step 4 and pass after.
4. Worker code: `titleLine`, Discord embed title, processor uses `correction.correctedTitle ?? announcement.title`, new messages use the title, saved titles set after the loop. Verify: `cd worker && npx vitest run correction`.
5. PR 1 gate: api and worker typecheck, lint (ceilings 92 and 57 held or lowered), format, duplicates, full api and worker tests, secret scan, `/code-review`.
6. Web: the Title field, hidden when the title has `{{`; send enabled when text or title changed; per-platform wording; api call. Verify: web tests; typecheck, lint (ceiling 204), format, duplicates.
7. Browser check on a sent announcement: field filled, change title only, wording per platform, light mode, laptop width.
8. End to end locally with the fake Discord: change title and text, the embed title and description change, Confirm stays, the page shows the new title.
9. Docs: PRD 8.9 and HTML regenerated, grid-table check, `CLAUDE.md` line, plan `done`.
10. PR 2 gate as in step 5 for web.

### Pull requests
- PR 1 (`feat/dev-188-correction-title`, steps 1 to 5): migration, api, worker. Gate: api and worker suites green, review recorded.
- PR 2 (second branch from main after PR 1 merges, steps 6 to 10): web, docs. Gate: web suite green, browser check, review recorded.

### Risks and mitigations
- Teams and Google Chat edits look different (bold line instead of a card) -> accepted in the spec; stated in the PR body.
- Changing the saved title before the dispatch would break Telegram's search for the old message -> it is set after the loop.
- The worker and api share a table but not code -> the column is added to both inlined schemas in PR 1, and a test reads it.
- A partial failure (some channels edited, then a crash) leaves the saved title unchanged -> acceptable and repeatable: running the correction again sets it; stated in the PR body.

### Proof
- Tests: requirements 2 and 3 by the api test; 5 by the api test; 6 by the failing-first worker tests; 7 and 8 by processor and Discord sender tests; 10 by a processor test that checks the order; 1, 11, 12 and 13 by the dialog and plan tests.
- Manual: the browser check (step 7) and the local end-to-end (step 8). Real Discord, Slack and Telegram are not exercised here; that is stated in the PR.

## Deviations log
- 2027-01-01 (PR 1, from the code review): a new message with a corrected title reads "Correction: <title>" instead of the
  bare title (spec requirement 8 said "in place of Correction"), so partners still see it is a correction.
- 2027-01-01: the saved titles are set inside one transaction, once at least one channel took the correction, so a later
  correction does not turn the channels that did take it back to the old title (the second review's finding). A failed channel
  keeps the old text on screen until the correction is sent again.
- 2027-01-01: a Discord message with no embed gets a bold title line above the text when the title changed.
- 2027-01-01: an edit leaves the title line out when the sent title has per-partner variables and no corrected title is given; the
  route refuses a corrected title when the announcement title has variables.
- 2027-01-01: Teams (Graph, plain text) gets the title as a plain first line, Google Chat a single-star bold line, and markdown
  characters are removed from titles on the bold platforms.
- 2027-01-01 (PR 2): the list shows "new title" wording only when the title changed; when it did not, the labels are as before
  (spec requirement 11 also named "title kept", which would be noise on every correction).
- 2027-01-01 (PR 2): `CLAUDE.md` has no `correction_log` line in its data model, so nothing there changes.
