---
stage: plan
status: approved
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-22
branch: feat/dev-154-continue-a-draft
---

# Plan: Continue a draft announcement to send

One pull request. The api accepts two more fields when a draft is updated (the email sender and the attachments). The web gets a
"Continue" button on a draft's page, and the compose page learns to open a draft, fill everything in, and update that same draft
when the person clicks "Format for all channels", so no second copy is made. The last step is checked for a Space Drafter, who must
end at "Submit for approval". Api and web ship together in one tag; no migration.

## Execution detail

### Files that change
- `api/src/routes/announcements.ts` (modified): the update schema gains `emailDomainId` and `attachmentUrls`.
- `api/src/repositories/announcements.ts` (modified): `updateAnnouncement` accepts the two fields.
- `api/src/__tests__/announcement-draft-update.test.ts` (new): updating a draft's email sender and attachments, a non-draft refused, another organisation answers "not found", a viewer refused.
- `web/src/lib/api.ts` (modified): the `Announcement` type reads email and attachment fields; `announcements.update` accepts them.
- `web/src/components/DraftControls.tsx` (modified): a "Continue" link.
- `web/src/app/(app)/announcements/new/page.tsx` (modified): read `draftId`, load and fill the draft, keep the id so Format updates instead of creating, lock the Space, show "That draft is no longer available." when it cannot be opened, and the Drafter's last step.
- `web/src/components/send-to/` (modified only if needed): none expected; the picker already takes picks it has not listed.
- `web/src/__tests__/draft-continue.test.tsx` (new): Continue link, loading a draft into compose, Format updating not creating, unavailable message, Drafter's last step.
- `web/src/__tests__/draft-controls.test.tsx` (modified only if the link changes an existing assertion, in its own commit).
- `SAAS_PRD.md` and `SAAS_PRD.html` (modified): a short note in the announcements section.
- `docs/work/DEV-154-continue-a-draft/plan.md` (modified): status and deviations.

### Order of work
1. Write the failing api test: updating a draft with `emailDomainId` and `attachmentUrls` saves them; a sent announcement answers 400; another organisation's draft answers "not found"; a Space Viewer is refused. Commit alone. Verify: it fails on `main`.
2. Add the two fields to the route schema and the repository. Verify: the new test passes, also with `TENANT_RLS=on`; api typecheck, lint (ceiling 97), format, `npm run duplicates`.
3. Write the failing web tests: "Continue" on a draft links to `/announcements/new?draftId=<id>` and is absent on a sent announcement; compose with `draftId` fills title, message, Space (locked), email details, attachments and recipients; Format on it calls update and format and never create; Format twice in one visit never creates twice; a missing or non-draft draft shows "That draft is no longer available."; a Space Drafter sees "Submit for approval" and no "Send now". Commit alone. Verify: they fail on `main`.
4. Add `api.ts` changes and the Continue link. Verify: draft-controls and the link test pass.
5. Compose: load the draft, fill the fields, keep the id, update instead of create, lock the Space, unavailable message. Verify: draft-continue tests pass; web typecheck.
6. Check the Drafter's last step in `announcements/new`: if "Send now" shows for a Drafter, show only "Submit for approval" (a deviation entry records what was found). Verify: the Drafter test passes.
7. PRD note and `python3 build_prd_html.py`. Verify: `git diff --stat` shows both files.
8. Browser check on a local stack: from a draft click Continue and see the fields filled; Format; Review; Send now; confirm one announcement and no second draft; go Back from Preview and format again and confirm no second draft; open the draft link of a sent announcement and see the unavailable message; sign in as a Drafter and check the last step. Light mode.
9. Plan status `done` in the last commit. Run web lint (ceiling 211, not raised), api lint (97), format, tests; open the PR, run `/code-review high`, handle findings.

### Pull requests
One PR carries all steps. Gate: api and web tests, lint ceilings, duplicates, browser check, `/code-review`. It asks the owner to read the new wording ("Continue", "That draft is no longer available.", "Back to announcements"), so the owner says when to merge. Release: one tag, api and web together.

### Risks and mitigations
- The compose page is one very large component, and a draft-loading effect could fight the existing effects that reset the recipients when the Space changes -> load the draft first, set the Space once, and guard the reset effect so it does not clear a loaded draft's recipients; a test covers it.
- Updating instead of creating could leave stale formatting variants -> the existing format step replaces the variants; a test checks the preview shows the new text.
- A Drafter may be offered "Send now" today -> step 6 checks it and fixes it in this PR.
- A non-draft id in the link -> the unavailable message, not a crash; tested.
- The picker shows picked channel names -> the draft's recipients come with names from the recipients read, so chips show names, not "Channel".
- Lint ceiling on the compose page -> new logic goes in small helpers and a hook outside the large component; the ceiling is not raised.

### Proof
- Tests: requirements 1 and 9 by the draft-controls and draft-continue tests; 2, 3 and 4 by the compose-loading tests; 5 and 8 by the "update, never create" tests and the browser check; 6 by the api test; 7 by the Drafter test and the existing send tests; 10 by the existing suites staying green.
- Manual: step 8, with what was seen recorded in the PR body.

## Deviations log
- Compose page logic sits in small modules (`web/src/lib/use-draft-to-continue.ts`, `save-draft.ts`, `sendStepFor` in `submit-options.ts`) and is tested there; the 2,900-line page itself is not rendered in a unit test, its wiring is checked in the browser (step 8). This keeps the web lint ceiling at 211.
- The api checks that a draft's email sender domain belongs to the organisation (answers 400 otherwise); a test covers it. Not in the spec; found while writing the test, and needed so a draft cannot point at another organisation's sender.
- Requirement 7 is made concrete: a Space Drafter in a Space that requires approval sees "Submit for approval" as the main button; in a Space that does not, they see "This draft is saved. Someone who can send in this Space needs to send it." and no send button (the api refuses their send there). A Space Viewer sees the same message.
- The Space selector is locked once the announcement has a draft (also on the first Format), not only for a continued draft, because the update cannot move a draft to another Space.
- `SendToPicker` gains an optional `knownChannels` so a loaded draft's picked channels show their names.
