---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for Obinna Johnson)
created: 2026-12-09
branch: feat/dev-091-delivery-retry-and-visibility
---

# Plan: Retry failed deliveries, Slack channel health, readable announcement text

The api ships first: a route that retries one failed delivery, a check that the caller is at least a Space Operator, and Slack connections that list their channels with health. The web ships second: a Retry button on failed rows, Slack channel health on the integrations card, and formatted message text on the announcement page. Each piece starts with a test that fails, and the worker does not change.

## Execution detail

### Files that change
- `api/src/lib/space-access.ts` (modified): `canOperateSpace` next to `canManageSpace`.
- `api/src/repositories/delivery.ts` (modified): read one delivery row; reset it for retry (status pending, error cleared, attempt count 0) only if it is still `failed`.
- `api/src/services/delivery-retry.ts` (new): `retryDelivery` checks the role, resets, queues one `channel-dispatch` job.
- `api/src/routes/announcements.ts` (modified): the retry route; `canRetry` on each row of `GET /:id/delivery`.
- `api/src/routes/connectors/slack.ts` (modified): `GET /connections` attaches `channels` with health, as Telegram does.
- `api/src/__tests__/delivery-retry.test.ts`, `slack-connections-channels.test.ts` (new): see Proof.
- `web/src/lib/api.ts` (modified): `retryDelivery`, `canRetry` on the delivery type, `channels` on the Slack connection type.
- `web/src/components/Markdown.tsx` (new): safe markdown renderer.
- `web/src/components/DeliveryRetryButton.tsx` (new): Retry button with its states.
- `web/src/app/(app)/announcements/[id]/page.tsx` (modified): button on failed rows; message shown with `Markdown`.
- `web/src/app/(app)/settings/integrations/page.tsx` (modified): Slack channel rows with `ChannelStatus`.
- `web/src/__tests__/markdown.test.tsx`, `delivery-retry-button.test.tsx`, `slack-channel-health.test.tsx` (new).
- `docs/RUNBOOK.md` (modified): one line on retrying a failed send.

### Order of work
PR 1 (api)
1. Branch `feat/dev-091-api-retry` from `main`. Commit failing tests alone: route (202; 404 other org; 404 unknown delivery; 409 not failed; 409 SMS; 403 for drafter and viewer; 202 for operator, space admin, org admin; double call gives 202 then 409; queue called once with the channel's env), `canRetry` on the delivery list, and Slack connections with `channels`. Verify: `cd api && ALLOW_REMOTE_TEST_DB=1 npx vitest run src/__tests__/delivery-retry.test.ts` fails for the right reason.
2. Add `canOperateSpace` and the repository functions. Verify: unit tests for the role matrix pass.
3. Add `retryDelivery` and the route; add `canRetry` to the list. Verify: the route tests pass.
4. Attach channels to Slack connections. Verify: its test passes.
5. Typecheck, lint (ceiling 108 not raised), format, full api tests, duplicates. Push, open PR (`Refs #234`), `/code-review high`, record, owner merges.

PR 2 (web), after PR 1 merges
6. Branch `feat/dev-091-web-retry` from `main`. Commit failing tests alone: markdown (bold, italic, list, link with `rel`, line break, HTML shown as text, `javascript:` link not linked), retry button (shows for `canRetry`, hidden otherwise, "Retrying…" and disabled while running, error shown), Slack channel rows with health. Verify: the three files fail.
7. Markdown: try a renderer under about 80 lines with no dependency. If it cannot meet the tests, use `react-markdown` with raw HTML off and record it in the Deviations log. Verify: markdown tests pass.
8. Retry button and the page wiring; refresh the delivery list after a retry. Verify: component tests pass.
9. Slack card channel rows. Verify: its test passes.
10. Browser check in light mode against a local database: a failed delivery shows Retry, a click moves it to pending, a viewer sees no button, the Slack card shows channel health, a bold and list message renders. Screenshots in `notes/`.
11. Typecheck, lint (ceiling 231 not raised), format, tests, duplicates. Update the RUNBOOK line. Set this plan to `done` in the last commit. Push, open PR (`Closes #234`), `/code-review high`, record, owner merges.

### Pull requests
Two. PR 1 is the api and has no visible change by itself (a new route and two response fields). PR 2 is the web and needs PR 1 merged. Each is gated by CI, `/code-review` and the owner.

### Risks and mitigations
- A retry could send to a channel twice if the job and the reset race -> the reset only succeeds while the row is `failed`, and the route queues only when the reset changed a row.
- The role lookup adds a query per delivery list -> one space member lookup per request, not per row.
- A markdown renderer could run HTML or a bad link -> raw HTML never becomes elements; only `http`, `https` and `mailto` links are linked; tested.
- Plain wording of 409 and 403 messages -> written in the spec; tests assert them.
- Adding channels to the Slack connections response slows a large workspace -> same shape as Telegram, one query per connection; a connection with thousands of channels is a follow-up if seen.

### Proof
- Requirements 1 to 5 and 8: `delivery-retry.test.ts`. Requirement 6: the SMS 409 case. Requirement 9: `slack-connections-channels.test.ts` and `slack-channel-health.test.tsx`. Requirement 10: `markdown.test.tsx`. Requirement 7: `delivery-retry-button.test.tsx` and the browser check.
- Manual: as above, with the local database and screenshots.

## Deviations log
- 2026-12-09 (PR 1): PR 1 is the unit branch itself, not a new `feat/dev-091-api-retry` branch, so the intent, spec and plan ship with it; PR 2 branches from `main` after it merges. The retry job carries the channel's own `env` (as the spec's requirement 5 says), not the announcement's. `connection-list-secrets.test.ts` gained a stub for the new channel lookup, in its own commit; its secret assertions are unchanged. A test helper `addTestMember` was added to `helpers/test-org.ts` to create operators, drafters and viewers.
- 2026-12-09 (PR 1, after review): the worker does change, against the spec's "unchanged". A retry now also accepts `permanently_failed`; an auto-retry queued earlier skips a delivery that is no longer `failed` (no double send); a manual retry sets `manual` on the job so the completion webhook and admin alert are not repeated; a delivery with no connection or credentials ends `failed` with a reason, not `pending`; a queue failure puts the delivery back to `failed`. `canRetry` excludes SMS. `listChannelSummariesByConnection` takes `orgId`. `processRetry` was split (`giveUp`) to stay under the lint ceiling.
- 2026-12-09 (PR 2): no RUNBOOK line. `deploy/RUNBOOK.md` is the infrastructure recording script, not an operations guide, so a retry note does not belong there. The markdown renderer needed no new dependency (about 90 lines). The delivery status shown on the page now reads in plain words (`permanently_failed` is shown as Failed). The browser check found the Slack card rows were first added to the wrong card component; fixed before commit. The viewer's missing button was checked by the api test (`canRetry` false), not in the browser.
- 2026-12-09 (PR 2, after review): the delivery list now refreshes every 4 seconds while any row is sending (`useRefreshWhile`), so a retried row shows its result without a reload (checked in the browser). Markdown emphasis applies only at word boundaries, with unique keys per line. The Slack card reloads after Sync channels, and its channel rows have no Reconnect link (it led back to the same page). The retry button waits for the page refresh.
