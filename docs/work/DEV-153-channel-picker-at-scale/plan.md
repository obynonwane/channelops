---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-22
branch: feat/dev-153-channel-picker-at-scale
---

# Plan: Picking specific channels at any size

Two pull requests. The first adds four small read endpoints to the api (search a page of channels, a count and platform
summary, recently used channels, and one channel per audience), tested with a second organisation and a second Space. The
second rebuilds the "Specific channels" part of the Send to picker on them: search, filters, "Show more", a picked row,
recently used, and a compose page that no longer loads every channel. The api and web ship together in one tag. Nothing
about who receives a send changes.

## Execution detail

### Files that change
- `api/src/routes/channel-picker.ts` (new): the four GET routes, Zod query schemas, Space check; mounted before the channels route.
- `api/src/services/channel-picker.ts` (new): cursor encode/decode, the one-per-audience rule moved from the web component.
- `api/src/repositories/channel-picker.ts` (new): the queries; every one takes `orgId` and the Space.
- `api/src/app.ts` (modified): mount the new route.
- `api/src/__tests__/channel-picker.test.ts`, `channel-picker-service.test.ts` (new): the tests.
- `web/src/lib/api.ts` (modified): client calls and types for the four endpoints.
- `web/src/components/SendToPicker.tsx` (modified): keeps the modes and the default export; "Specific channels" moves into the files below.
- `web/src/components/send-to/ChannelSearch.tsx`, `PickedRow.tsx`, `RecentRow.tsx`, `sources.ts` (new): the search and list, picked chips, recently used row, and the two page sources (server, and a list already in the browser).
- `web/src/app/(app)/announcements/new/page.tsx`, `web/src/app/(app)/reminders/new/page.tsx` (modified): use the new picker and the summary.
- `web/src/__tests__/send-to-picker.test.tsx` (modified, own commit), new `channel-search.test.tsx`, `picked-row.test.tsx` (new).
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified): §47.15.

### Order of work
PR 1 (api)
1. Write the failing api tests: page one and page two do not overlap and keep name order; `total` follows the search and
   filters; search finds by name, workspace and platform and treats `%` and `_` as plain characters; audience and platform
   filters; test and live channels stay apart; a second organisation and a Space the person cannot see answer "not found";
   summary counts and platforms; recently used (30 days, 8, per Space, skips removed and moved-out channels); one per
   audience prefers a channel that covers several. Commit alone. Verify: the new tests fail on `main`.
2. Add the repository queries and the service (cursor, rule). Verify: the service test passes.
3. Add the routes and mount them. Verify: `channel-picker.test.ts` passes, also with `TENANT_RLS=on`.
4. Run the gates. Verify: api typecheck, `npm run lint` (ceiling 97, not raised), `format:check`, `npm run duplicates`, the
   channels and announcement tests.
5. Plan status `in-progress`; the accepted work docs ride in this PR. Open the PR, run `/code-review high`, handle findings.

PR 2 (web and docs)
6. Change the existing picker tests that assume audience groups (own commit, with its reason). Verify: they pass before
   the new tests are added.
7. Write the failing web tests: search sends the query after 250 ms; "Show more" adds the next page; the picked row keeps a
   channel that is off the page and removes it on the chip button; "Clear all"; small Space shows no search; recently used
   adds a pick; one from each audience; reminders with an announcement filter in the browser; wording. Commit alone.
8. Add the client calls, the sources and the small components; rewrite the "Specific channels" mode on them. Verify: new
   tests pass, `send-to-picker` tests pass.
9. Compose page: replace the full channel load with the summary (count, platforms), keeping "Connect a channel first" and
   the preview platforms. Reminder page: use the picker. Verify: web typecheck, tests.
10. PRD §47.15 and `build_prd_html.py`. Verify: `git diff --stat` shows both files.
11. Browser check on a local stack with 3,000 throwaway channels and a Space of 3: search, filters, Show more, picked row
    across searches, recently used, one from each audience, a real send of the picked channels (worker not needed: the
    delivery rows are what is checked), compose opens quickly. Light mode. Verify: write what was seen in the PR.
12. Plan status `done` in the last commit. Run web lint (ceiling 211, not raised), `format:check`, tests; open the PR, run
    `/code-review high`, handle findings.

### Pull requests
- PR 1: steps 1 to 5. Gate: api tests (also with `TENANT_RLS=on`), lint, duplicates, `/code-review`. Not released alone: the web
  does not use it yet, and the endpoints are additive.
- PR 2: steps 6 to 12. Gate: web tests, lint, browser check, `/code-review`. The owner reads the new wording. Release: one tag
  with PR 1.

### Risks and mitigations
- Paging by name can skip or repeat a channel when two share a name -> order by lower(name), then id; the cursor holds both.
- `ILIKE` treats `%` and `_` as wildcards -> escape them; a test searches for `50%`.
- A sender typing fast fires many requests -> 250 ms wait, and an older answer never replaces a newer one.
- Names of picked channels are lost after a search -> the picker keeps `{ id, name, platform }` for every pick.
- Existing picker tests assume audience groups -> changed in their own commit with a reason.
- Thousands of channels slow the query -> read by `org_id` and the Space with a limit; measure in step 11 and add a
  trigram index in a later unit only if it is slow.
- A missed Space check leaks across Spaces (ADR 0028) -> `canSeeSpace` on every route and a test for a member of another Space.
- The compose page depends on the full list in other places -> checked in step 9; only the count, platforms and picker use it.

### Proof
- Tests: requirements 1 to 5 and 13 by `channel-picker.test.ts` and the web search and picked-row tests; 6 and 14 by the
  picker tests; 7 by the service and web tests; 8 by the existing send test plus the picker test of the sent ids; 9 by the
  compose page and summary tests; 10 by the reminders test; 11 by the cross-Space and cross-organisation tests; 12 by the
  wording tests.
- Manual: step 11, with the numbers and what was seen recorded in the PR body.

## Deviations log

- PR 1: the one-from-each-audience rule lives in `api/src/services/channel-picker.ts` (not `services/audiences.ts`), next to the other picker reads. Its tests, and the cursor tests, are in `api/src/__tests__/channel-picker.test.ts` instead of a separate `channel-picker-service.test.ts`, because they need the database through the route.
- PR 1: the paging cursor holds the database-lowered name (`sortName`), and an unreadable cursor answers 400.
- PR 2: `GET /api/channels/summary` also returns the Space's audiences with channel counts (`audiences: [{id, name, channelCount}]`), so "Audiences" mode and the Audience filter need no full channel list. Failing api test committed first.
- PR 2: compose treats a Space with only test channels as having channels (a second summary call with `env=test` when the live count is 0), as before. The "channels elsewhere" hint still lists the organisation's channels, only when the Space has none.
- PR 2: the 3,000-channel browser check: first page 40 ms, search 110 ms on the API; no trigram index needed.
