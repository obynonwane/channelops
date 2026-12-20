---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-096-slack-workspaces
---

# Plan: One Slack workspace, one connection, and only the channels you pick

Two code PRs. The first stops duplicate connections and turns "Sync channels" into a picker, so the bot joins only channels you choose. The second adds "Remove" on a channel: it hides the channel everywhere, stops sends, keeps delivery history, and has the bot leave Slack when allowed. Every step is test-first, and the real Slack check is yours.

## Execution detail

### Files that change
PR 1:
- `api/src/repositories/platform-connections.ts` (modified): `findSlackConnectionByTeam(db, orgId, teamId)`, `updatePlatformConnectionAccess`.
- `api/src/services/slack-connector.ts` (modified): `exchangeSlackCode` reuses the connection and returns `already`; picker list marks `added`; `syncSlackChannels` without `channelIds` imports known channels only and joins none.
- `api/src/routes/connectors/slack.ts` (modified): callback adds `&already=1`; `GET /connections/:id/channels` returns `added`.
- `web/src/app/(app)/settings/integrations/page.tsx` (modified): "Choose channels" opens the picker with added channels ticked; "already connected" message.
- Tests: `api/src/__tests__/slack-workspace-reuse.test.ts` (new), plus a separate commit for any existing `slack-connector` tests that break; `web/src/__tests__/slack-picker.test.tsx` (new, if the page is testable as a unit, else the logic goes in a small component).

PR 2:
- `api/migrations/0096_channel_removed_at.sql` (new, UP and DOWN); `api/src/db/schema.ts` and `worker/src/db/schema.ts` (modified): `removedAt`.
- Repositories and services that list, count or find channels skip removed rows: `api/src/repositories/{channels,conversations,search,analytics,stats,partners,workspace-summaries,workspace-snapshot,platform-connections}.ts`, `api/src/services/{reply-dispatcher,telegram-connector,monitoring}.ts`. `data-export.ts` keeps removed channels (history).
- Worker: `worker/src/processors/{announcement,channel-dispatch,retry,correction,held-sends,ack-poll,channel-health,discord-monitor,first-month-digest,sandbox-setup}.ts` and `worker/src/lib/channel-disconnect.ts` skip removed channels; a removed channel is `skipped`, not `failed`.
- `api/src/repositories/channels.ts`: `markChannelRemoved`, `upsertChannel` clears `removedAt`.
- `api/src/services/slack-connector.ts` and `api/src/routes/connectors/slack.ts`: `removeSlackChannel`, `POST /connections/:id/channels/:channelId/remove`.
- Web: Remove button and confirmation in the Slack card; the "tell the person to remove the app in Slack" notice when `botLeft` is false.
- Tests: `api/src/__tests__/slack-channel-remove.test.ts`, `api/src/__tests__/channels-removed-hidden.test.ts`, `worker/src/__tests__/removed-channel-dispatch.test.ts`, web remove-button test.
- `SAAS_PRD.md` Slack section line if it describes sync as importing all (and `SAAS_PRD.html`).

### Order of work
PR 1
1. Failing tests: same workspace twice gives one connection with `already`; different workspace gives two; another organisation's connection is not reused. Verify: tests fail on `main`.
2. Repository functions and `exchangeSlackCode` reuse; callback `already=1`. Verify: new tests pass.
3. Picker `added` flag; `sync` route joins nothing. Verify: tests that no `conversations.join` is called from sync.
4. Web: Choose channels, ticked added channels, already-connected message. Verify: web tests, then the page in a browser (light mode) with a mocked api.
5. Typecheck, lint (ceilings not raised), format, api and web tests against the local Postgres container. Verify: all green.

PR 2
6. Migration 0096 up, down, up on an empty local database. Verify: round trip passes.
7. Failing tests: removed channel is not listed, counted or composed; dispatcher skips it; history still lists it. Verify: fail on main.
8. Add `removedAt` to both schemas; filter every reader in the list above; `upsertChannel` clears it. Verify: new tests pass, existing api and worker suites green.
9. `removeSlackChannel` and the remove route (admin only, leave is best-effort, `botLeft`). Verify: tests for success, Slack refuses, other org's channel 404, non-admin 403.
10. Web Remove, confirmation, notice. Verify: web tests and a browser check.
11. PRD line, `SAAS_PRD.html` regenerated, plan set to `done` with the Deviations log. Verify: `python3 build_prd_html.py`; CI green.

### Pull requests
- This unit PR (docs: intent, spec, plan, review log, notes), merged last, `Closes #376`.
- PR 1 `feat/dev-096-one-connection-picker`: steps 1 to 5, `Refs #376`.
- PR 2 `feat/dev-096-remove-channel`: steps 6 to 11, `Refs #376`.
Each runs `/code-review high`, with findings fixed or accepted with a reason, then I merge on green checks. Api and web release together.

### Risks and mitigations
- A reader of `channels` misses the filter and a removed channel still gets a message. -> the dispatcher check is in the worker itself, tested on its own, and the readers are listed above file by file; a repository-level grep is recorded in the notes.
- Worker schema copy drifts from the api's. -> both changed in the same PR and checked by the worker typecheck.
- Slack changes how `conversations.leave` answers. -> removal never depends on it; the result only sets `botLeft`.
- Existing `slack-connector` tests use fake DBs and break on new calls. -> stand-in mocks in their own commit, as before.
- Lint ceilings (api 99, web 212): new code adds warnings. -> small functions; never raise a ceiling.

### Proof
- Tests: requirements 1 to 3 by `slack-workspace-reuse`, 4 to 6 by the picker and sync tests, 7 and 9 by `slack-channel-remove`, 8 by `channels-removed-hidden` and `removed-channel-dispatch`, 10 by the removal test with a Slack permission error, 11 by a test that two existing connections are untouched.
- Manual (mine): browser check with a mocked api. Manual (yours): connect a real workspace twice, pick channels, remove one, and confirm the bot left or the notice shows; recorded in `notes/`.

## Deviations log
- 2026-12-20: History readers (analytics, data export, conversations list, reply dispatch, corrections, ack polling) keep removed channels, so past numbers and exports stay complete. Dashboard counts, snapshot, summaries, partner pages, search, picker, lists and every send path skip them.
- 2026-12-20: Added a reminder opt-out for removed channels, a shared-bot check (the bot stays in a channel another organisation uses) and a Slack-only guard on the remove service, from the review of PR #380.
- 2026-12-20: Only the picker brings a removed channel back; background upserts leave it removed (review of PR #380).
- 2026-12-20: The intent's "the bot leaves the Slack channel" holds only when Slack allows it (no new permissions requested) and no other organisation uses the channel; see the spec's As built section.
- 2026-12-20: PR 1 added a `join` option to `syncSlackChannels`; the old sync route passes known channel ids and `join: false`.
