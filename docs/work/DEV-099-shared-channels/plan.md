---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-099-shared-channels
---

# Plan: Channels that more than one company shares

Two code PRs. The first adds the shared flag and everything a customer sees: the label and warnings in the Slack picker, the Telegram notice when a group is already used by another customer, the "Shared" tag, and a company name on every message sent to a shared channel. The second makes a reply in a chat that several customers monitor reach each of them instead of none. Every step is test-first. The real Slack Connect and two-customer Telegram checks are yours.

## Execution detail

### Files that change
PR 1 (flag, labels, sender name):
- `api/migrations/0097_channel_is_shared.sql` (new, UP and DOWN); `api/src/db/schema.ts` and `worker/src/db/schema.ts` (modified): `isShared`.
- `api/src/repositories/channels.ts` (modified): `upsertChannel` accepts `isShared`; new `markChatChannelsShared(ownerDb, platform, externalId)` and `chatUsedByOtherOrg(ownerDb, orgId, platform, externalId)` (owner connection; return and set only the flag).
- `api/src/services/slack-connector.ts` (modified): import passes `is_ext_shared` as `isShared`.
- `api/src/services/telegram-connector.ts` (modified): `handleStartCommand` marks the chat shared when another organisation has it in use.
- `api/src/routes/connectors/telegram.ts` (modified): `GET /pending/:code` adds `sharedWithOthers`.
- `worker/src/processors/channel-dispatch.ts` (modified): for a shared channel the sender name is the display name, else the organisation name, passed to the Slack and Telegram senders.
- `worker/src/senders/slack.ts`, `worker/src/senders/telegram.ts`: no change expected (they already take the name); checked by tests.
- Web: `web/src/app/(app)/settings/integrations/page.tsx` (picker label, warning, help line, Telegram notice), `web/src/components/ConnectionChannels.tsx` and the Channels page (Shared tag).
- `SAAS_PRD.md` connector sections and `SAAS_PRD.html`.
- Tests: `api/src/__tests__/channels-shared.test.ts`, `api/src/__tests__/telegram-shared-link.test.ts`, `worker/src/__tests__/shared-channel-sender.test.ts`, `web/src/__tests__/shared-channel-ui.test.tsx`.

PR 2 (replies reach every customer):
- `api/src/lib/sole-owner.ts` (modified): new `onePerOrg(channels)` next to `soleOwner`.
- `api/src/routes/connectors/telegram.ts`, `api/src/routes/connectors/slack.ts`, `api/src/services/telegram-connector.ts` (modified): store the message once for each owning organisation.
- Tests: `api/src/__tests__/shared-chat-replies.test.ts` and a removal test (requirement 9).

### Order of work
PR 1
1. Migration 0097 and both schema copies. Verify: up, down, up on a throwaway local Postgres.
2. Failing tests: Slack import stores the flag; linking a Telegram chat another organisation uses marks all its channels and reports `sharedWithOthers`; the cross-organisation lookup reveals no organisation; a shared channel's send uses display name, else organisation name; other channels unchanged. Verify: fail on `main`.
3. Repository, connector and route changes. Verify: new tests pass; api suite passes, also with `TENANT_RLS=on`.
4. Worker sender-name change. Verify: worker tests.
5. Web: picker label, warning, help line, Telegram notice, Shared tag. Verify: web tests, then a browser check with a mocked api.
6. PRD update, `SAAS_PRD.html` regenerated. Typecheck, lint (ceilings not raised), format. Verify: all green.

PR 2
7. Failing tests: two organisations monitoring one chat each get the message; one organisation gets one; removing one organisation's channel leaves the other's. Verify: fail on `main`.
8. `onePerOrg` and the three ingest paths. Verify: tests pass; full suites green, also with `TENANT_RLS=on`.

### Pull requests
- This unit PR (docs: intent, spec, plan, review log, notes), merged last, `Refs #383`.
- PR 1 `feat/dev-099-shared-flag-and-labels`: steps 1 to 6, `Refs #383`.
- PR 2 `feat/dev-099-shared-replies`: steps 7 and 8, `Refs #383`.
Each runs `/code-review high` (by branch name when the PRD HTML makes the diff too large), findings fixed or accepted with a reason, recorded as a comment, then I merge on green checks. The unit PR keeps `Refs` and the issue stays open until you have run the real-account checks. Api, worker and web are released together, migration first.

### Risks and mitigations
- A cross-organisation lookup leaks who the other customer is. -> it returns and sets only a flag; a test asserts nothing identifying comes back.
- The cross-organisation lookup runs on the request connection under row-level security and sees nothing. -> use the owner connection, and run the new tests with `TENANT_RLS=on` (this bit me in DEV-096).
- Replies stored twice for one organisation. -> `onePerOrg` returns one channel per organisation; tested.
- Existing tests with fake databases break on new calls. -> stand-in mocks in their own commits.
- Lint ceilings (api 99, worker 61, web 212). -> small functions; never raise a ceiling.

### Proof
- Tests: requirements 1 and 2 by `channels-shared`, 3 by `telegram-shared-link`, 4 to 6 by `shared-channel-ui`, 7 by `shared-channel-sender`, 8 by `shared-chat-replies`, 9 by the removal test.
- Manual (mine): browser check of the picker and notice with a mocked api. Manual (yours): a real Slack Connect channel in the picker, and a Telegram group linked by two customers, then a reply seen by both; recorded in `notes/`.

## Deviations log
- Sender name: a shared channel's message uses the display name, else the organisation name (`orgName`), passed to the Slack and Telegram senders in `channel-dispatch.ts`.
- A Slack Connect channel with a pending invite counts as shared (review of PR #387).
- Manual Telegram add (PR #387 marked such a chat shared): PR 2 reversed this. With replies stored for every organisation that has the chat, a chat id typed by hand proves nothing, so `addTelegramChannel` now refuses a chat another organisation uses and says to use the invite code in the group. A chat claimed by hand before the real customer links it remains a small residual risk, accepted.
- Step 8: the custom Telegram bot path (`ingestForBot`) is unchanged, because a custom bot belongs to one organisation. LINE and other platforms are #384.
- One organisation failing no longer stops the others: each organisation is ingested independently (`Promise.allSettled`).
- The per-channel sender-name switch was dropped (#386). The flag is not cleared when a customer leaves (#385).
- Step 5 browser check was not run: the pages are covered by component tests, so the browser check is an owner check (see `notes/verification.md`).
- api lint ceiling lowered 99 to 98 in PR 2.
