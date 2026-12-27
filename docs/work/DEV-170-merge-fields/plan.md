---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
branch: feat/dev-170-merge-fields
---

# Plan: Fill in each receiver's name and fields in every message

Build it in two pull requests. The first changes the api and worker only: the saved sources, the shared fill rule, filling in on
both send paths, the new read route, the CSV import and the PRD. It does nothing visible until the second pull request adds the
composer card, the "Insert a field" menu, and the Preview and Confirm steps. The first is safe to merge alone. Each is reviewed
and recorded before merging. Before any screen is changed I open the signed-in compose page and Settings, Custom fields.

## Execution detail

### Files that change
PR 1 (api, worker, shared cases, PRD)
- `api/migrations/0124_announcement_merge_fields.sql` (new): column with UP and DOWN.
- `api/src/db/schema.ts`, `worker/src/db/schema.ts` (modified): `mergeFields` on `announcements`.
- `tools/fixtures/merge-field-cases.json` (new): the shared cases for the rule.
- `worker/src/lib/merge-fields.ts` (new): `findFields`, `fillFields`, per-platform clean-up.
- `worker/src/processors/announcement.ts`, `worker/src/processors/channel-dispatch.ts` (modified): load receiver values once, fill title, body, subject; `resolveVariables` replaced.
- `worker/src/__tests__/merge-fields.test.ts`, `...announcement-fields.test.ts`, `...channel-dispatch-fields.test.ts` (new).
- `api/src/lib/merge-fields.ts` (new): the same rule copy for the read route, runs the shared cases.
- `api/src/repositories/merge-fields.ts` (new): receiver values for a set of partners, in a Space, with `orgId`.
- `api/src/services/announcement-fields.ts` (new) and `api/src/routes/announcements.ts` (modified): `mergeFields` accepted on create and PATCH; `GET /:id/fields`.
- `api/src/routes/import.ts` (modified): saved-field columns, `unusedColumns`.
- `api/src/__tests__/announcement-fields.test.ts`, `...announcement-routes-unseen-space.test.ts`, `...role-route-matrix-import.test.ts`, `...announcement-patch-unseen-space.test.ts`, `...import-fields.test.ts` (new or modified).
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified): §28 rewritten.
- `docs/work/DEV-170-merge-fields/review.md` (new, per PR).

PR 2 (web)
- `web/src/lib/merge-fields.ts` (new): rule copy, runs the shared cases.
- `web/src/components/FieldsCard.tsx`, `InsertFieldMenu.tsx` (new); `web/src/lib/api.ts` (modified): the new call and types.
- `web/src/app/(app)/announcements/new/page.tsx` (modified): wiring only; Preview and Confirm steps show the filled text and the warning.
- `web/src/app/(app)/channels/page.tsx` (modified): import hint and "not used" columns.
- `web/src/__tests__/merge-fields.test.ts`, `fields-card.test.tsx` (new).

### Order of work
PR 1
1. Write the shared cases and the worker rule test first; run it and see it fail. Verify: `cd worker && npx vitest run src/__tests__/merge-fields.test.ts` fails.
2. Add the migration and the schema columns. Verify: apply up, down, up on an empty local Postgres with `migrate.ts`.
3. Write `merge-fields.ts` in the worker. Verify: step 1 test passes, including never-raw, fallback, case, escaping per platform.
4. Fill on both send paths and load values once. Verify: the two processor tests pass, one query for values for a send of many receivers, a Space never reads another Space's field, two receivers get their own values, a message with no field is byte for byte the same.
5. Check the AI formatter path keeps names. Verify: a test with the AI formatter stubbed, or protect the names around it.
6. Api: accept `mergeFields`, the read route, the repository, and the rule copy with the shared cases. Verify: tests for both orgs and both Spaces, roles table proved both ways, the unseen-Space completeness test lists the new route.
7. CSV import columns. Verify: a CSV with `renewal_date` fills the saved value; an unknown column is returned as unused; another Space's field is ignored.
8. Rewrite PRD §28 and rebuild the HTML. Verify: `python3 build_prd_html.py`.
9. Typecheck, lint (ceilings 94 api, 61 worker), format, duplicates, env-example, gitleaks. Verify: each exits 0.
10. Open the PR, `/code-review`, record, merge when green.

PR 2
11. Open the signed-in compose page and Settings, Custom fields in the browser (before any change); note spacing, controls and wording to match.
12. Write the web rule copy and its test against the shared cases first. Verify: fails, then passes.
13. Build `FieldsCard`, `InsertFieldMenu` and the wiring, then the Preview and Confirm parts. Verify: component tests; typecheck; lint (ceiling 204).
14. Walk it in the browser, light mode: type a field, pick each source, create a field, insert from the menu, see a typo suggestion, preview a receiver, see the Confirm warning, import a CSV with an extra column, send a test to Mailpit. Check how each looks and state what was not checked.
15. Open the PR, `/code-review`, record, merge when green; set plan `status: done` in the last commit.

### Pull requests
- PR 1 (steps 1 to 10): api and worker, deploys together with PR 2 but changes nothing visible alone. Migration 0124 runs first.
- PR 2 (steps 11 to 15): web. Starts only after PR 1 is merged.

### Risks and mitigations
- Worker reads a column the migration adds -> the deploy runs migrations before services; the PR says so.
- A message with legitimate `{{ }}` text -> "send as written" choice; the api default keeps today's behaviour for unknown names.
- A value breaking Slack or Telegram formatting -> per-platform clean-up tested; Markdown platforms accepted and noted.
- The three copies of the rule drift -> the shared cases file is run by each app's test.
- The compose page is already over the file-size warning -> all new logic in components and lib; the lint ceiling does not rise.
- One query for values becomes slow for a very large send -> read in one batch; the test counts queries.

### Proof
- Tests: spec 1 to 12 by the shared cases and the worker processor tests; 3 to 6 by the api tests; 13 to 19 by the web tests and the browser walk; 20 by the import tests; the role and Space-scoping tables as in the spec.
- Manual: the browser walk (step 14), with a real send to Mailpit.
- Not verified: delivery through Resend or any real inbox; Discord, Teams and other Markdown platforms with special characters in a value.

## Deviations log

- The worker's copy of the `partners` table gained a nullable `spaceId` so the filler can restrict reads to the Space. `crm-sync.ts` inserts partners without it (the database column is NOT NULL); not changed here, tracked in a follow-up issue.
- The worker's `channel-dispatch` path now uses the operator's email subject, which it ignored before; without that the subject could not be filled.
- Ten existing worker processor tests stub the new filler (`fill-context`) because their database mocks lack its tables.
- Only the email and phone number channel imports fill saved fields (the plan's wording "imports" meant these two, spec 20). A partner that already exists is left alone: its values are not overwritten.
- `LEGACY_NAMES` is exported from both copies of the rule so the check can say "built in".
- The AI formatter's instructions gained one line to keep `{{fields}}` as written (plan step 5), with a test that captures the prompt.
- Part 2: no separate `InsertFieldMenu`; the saved fields are chips inside `FieldsCard` that add `{{name}}` to the end of the message (no cursor handling).
- Part 2: the content moderation prompt (`api/src/lib/moderation-prompt.ts`) now says merge fields are normal. Found in the browser walk: without it the moderation refused a message with `{{fields}}` as a broken template or phishing. Same PR, with a test.
- Part 2: the fields report loads from the api each time Preview or Confirm opens, so it shows after the call returns (about 5 seconds against the hosted development database).
- Found, not fixed here: a real email connection has no token, so the announcement processor never sends email (#727). The browser walk used a connection with a placeholder token to see the fill working.
- Not browser-checked: the channels page "Not used" note, the Slack and Telegram previews, and Settings, Custom fields.
- Part 2: web keeps only `findFields` and the built-in names, not the whole fill rule (the web never fills), so the shared cases run in the api and worker only.
