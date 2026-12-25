---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-22
branch: feat/dev-156-announcements-list-at-scale
---

# Plan: Every list page at scale

First pull request lays the shared paging code, the test that stops new unbounded lists, the new indexes and the Announcements list, so
the pattern is proven on one real page. Each later pull request moves one more list (or group of lists) onto it and shrinks the test's
allowlist, so the allowlist reaches only the lists that are small by design. Every pull request leaves the app working on its own,
and api and web are released together. A new ADR (0030) records the rule.

## Execution detail

### Files that change
- `docs/adr/0030-lists-are-read-one-page-at-a-time.md`, `docs/adr/README.md` (new, modified): the rule; flips to Accepted when this plan is approved.
- `api/src/lib/paging.ts` (new): `pageQuery`, `encodeCursor`, `decodeCursor`, `pageOf`; `api/src/__tests__/paging.test.ts` (new).
- `api/src/__tests__/list-queries-are-bounded.test.ts` and `api/src/__tests__/list-queries.allowlist.ts` (new): the guard and its reasons.
- `api/migrations/0106_list_paging_indexes.sql` (new): the index-only migration, UP and DOWN.
- `api/src/{routes,services,repositories}/` for announcements, channels, partners, personalization (segments), reminders, suppression (block-list), conversations, audit, platform connections and connectors, spaces, team, api-keys, labels, audiences, announcement-templates, campaigns, admin orgs and users (modified): paged reads.
- `api/src/__tests__/<list>-paging.test.ts` (new, one per list): paging, filters, Space scoping, bad cursor.
- `web/src/lib/use-paged-list.ts`, `web/src/components/ShowMore.tsx` (new); `web/src/lib/api.ts` (modified): list clients take `limit`, `cursor`, filters.
- Web pages (modified): announcements, channels, partners, segments, reminders, suppression, conversations, activity, settings/integrations (and `ConnectionChannels`), spaces, team, api keys, labels, audiences, templates, campaigns; tests per page.
- `admin/src/app/orgs`, `admin/src/app/users` and admin client (modified).
- Other callers of changed reads (modified): MCP tools in `api/src/routes/mcp.ts` and the reminders and compose pages where they read these lists; checked by search for each client function before it changes.
- `SAAS_PRD.md` (+ `python3 build_prd_html.py`), `CLAUDE.md` (one line): paging rule and API contract note.

### Order of work
1. Write ADR 0030 (Proposed) and add it to the index. Verify: file in index.
2. `lib/paging.ts` with its test (cursor round trip, oversized and malformed cursor, `limit` bounds, `limit + 1` next-page check). Verify: `cd api && npx vitest run src/__tests__/paging.test.ts`.
3. Migration 0106 indexes. Verify: apply up, down, up on a throwaway empty local Postgres.
4. Guard test with an allowlist holding every current unbounded `list*` function, each with a reason "to convert in DEV-156 PR n". Verify: test passes, and fails when a new unbounded function is added (checked once by hand).
5. Announcements: repository (title search, status filter, keyset on created time then id, counts for the page's ids only), service, route, test. Verify: api tests, also with `TENANT_RLS=on`.
6. Web `use-paged-list` and `ShowMore`, with tests; announcements page on them. Verify: web tests, typecheck, lint, format.
7. Browser check at several thousand announcements on the throwaway stack. Verify: first page 50, "Show more", search and status filter together, drafts still open.
8. Open PR 1; `/code-review high`; merge when green. Then repeat steps (repository, service, route, API test, web page, web test, allowlist entry removed, browser check) for each later PR below.

### Pull requests
1. ADR, paging helper, guard, indexes, Announcements.
2. Channels (extends the picker query; the page's Audience options come from the audiences read, not from loaded rows).
3. Partners and Segments (matching moves into the database).
4. Reminders.
5. Suppression list.
6. Conversations and Activity.
7. Platforms page (connection count and first channels, "Show all", Slack "Choose channels" paged and searchable).
8. Settings lists: API keys, Labels, Audiences, Templates, Campaigns.
8b. Spaces and Team (the space switcher, the Team page, space members and member candidates).
9. Staff admin orgs and users; PRD and CLAUDE.md note if not already in PR 1; allowlist now holds only lists bounded by design.
Each PR links #503, carries its own `/code-review`, and is merged on green by the merge rule. A release tag is cut only on the owner's say.

### Risks and mitigations
- A page used a full list to build something else (for example the Audience filter built from loaded channels) -> search every client function before changing it; the audiences read supplies filter options.
- Segment matching gives a different answer in SQL than in JavaScript (case, missing fields, empty rules) -> write the existing behaviour as tests first, in their own commit, and run them against both versions.
- Outside API callers see only a first page -> accepted in the spec; release notes and PRD say so.
- Index creation locks a table in production -> `CONCURRENTLY` in production, per the migration rules.
- Total count is slow on very large tables -> count only on the first page, only over the filtered rows; measure at several thousand rows in the browser check.
- Nine PRs is long -> each stands alone, so the unit can stop after any of them.

### Proof
- Tests: paging helper (requirements 1 to 5); one api test file per list (7 to 17, including Space scoping and a bad cursor); the guard (18); web hook and page tests (6); segment parity tests (10).
- Manual: at several thousand rows, each list opens at 50 rows, "Show more" adds the next 50 with no repeats or gaps, search and filters narrow across all rows, a bad network answer shows "Try again". On Platforms with 500 channels the card stays short.

## Deviations log
- 2026-12-22 (PR 1): migration 0106 creates its indexes with plain `CREATE INDEX IF NOT EXISTS`, not `CONCURRENTLY`: the migration runner wraps every migration in a transaction, where `CONCURRENTLY` is refused, and every earlier migration does the same. The tables are small enough today for the build to be short.
- 2026-12-22 (PR 1): the announcements list now applies the Space rule (ADR 0028): with no `spaceId` it shows only the Spaces the caller belongs to (org owners and admins see all), and a Space the caller cannot see answers "not found". Before, any org member could read any Space's announcements. This follows the spec's requirement 4.
- 2026-12-22 (PR 1): two other callers of the list changed with it: the compose page's duplicate check asks for the 20 newest sent announcements, and Needs You asks for up to 100 pending approvals.
- 2026-12-22 (PR 2): the Channels page fetched an effectiveness score once per channel (one request for each row). The list read now returns `score` for the page's rows in two grouped queries, and the per-channel requests are gone.
- 2026-12-22 (PR 2): `getChannelsByOrg` is removed (only the list route used it); `getChannelsBySpace` stays, whole, for the send and recipient paths and is allowlisted with that reason. The channels list applies the Space rule (ADR 0028) as the announcements list does.
- 2026-12-22 (PR 2): the Dashboard read every channel to show its health strip. It now reads the new health summary plus the first 3 disconnected channels, and the strip shows one chip per platform ("Slack 120") in place of the first 8 channel names. A loop there that looked for a channel `status` of `pending_approval` was removed: channels have no such column, so it never matched.
- 2026-12-22 (PR 2): `AudienceFilter` and `lib/audience-filter.ts` are removed (the Audience filter now runs on the server); the WhatsApp template pages read `GET /api/connectors/whatsapp/connections` (a channel list capped at 100 could miss a connection).
- 2026-12-22 (PR 2): the channel-name order index is its own migration, 0107, because 0106 had already merged. The first-page-only Space auto-assign and the `pending` health state counting as connected came out of the review.
- 2026-12-23 (PR 3): segment matching now runs in the database. It keeps today's answers, including the parts that look odd: it reads every partner of the organisation (any Space, including removed partners), not only the segment's Space; a list in `meta` reads as its items joined with commas. The parity tests (own commit, written first) pass against both versions. A number kept with trailing decimals in `meta` (for example `5.0`) would read as `5.0` in the database and `5` before; not found in use, not handled.
- 2026-12-23 (PR 3): partner search covers name, contact name and contact email (the page searched those three in the browser); the spec said name only. The Segments list pages too (it was in the PR 3 allowlist group); the evaluate route answers `count` and `total` on the first page only. Lint ceiling for api goes 97 to 96 (a function that used a pattern the lint counted is gone).
- 2026-12-23 (PR 3): the Dashboard's partner count reads `total` from a one-row page. Migration 0108 adds `partners (org_id, lower(name), id)` for the org-wide segment match; the Space-ordered partners list already uses the index 0106 created.
- 2026-12-23 (PR 4): the reminders list now applies the Space rule (ADR 0028) as the announcements list does: with no `spaceId` it shows the Spaces the caller belongs to, and a Space the caller cannot see answers "not found". Before, any org member read every reminder of the organisation. Migration 0109 adds `(org_id, space_id, created_at desc, id desc)`; the org-wide index came in 0106.
- 2026-12-23 (PR 5): the suppression list was oldest first and is now newest first, as the spec says; the page adds search by address or number and a reason filter. The org-wide index came in 0106, so this PR has no migration.
- 2026-12-23 (PR 5): web lint ceiling goes 211 to 210 (the page got shorter pieces). `usePagedList` gains `removeWhere` and clears its loading state on refresh.
- 2026-12-23 (PR 6): the Conversations page shows no count beside each tab any more: the counts were worked out from the loaded rows (at most 100), so they were wrong past the first page. The page shows "Showing N of total" for the chosen tab. The type filter now runs on the server only (the page also filtered again in the browser).
- 2026-12-23 (PR 6): the audit read keeps `offset` for older callers but the Activity page uses the cursor, so an entry that arrives while the page is open cannot repeat a row. The Activity page's member and category filters still work over the entries already loaded; "Actions logged" is now "Actions loaded". Audit search escapes `%` and `_`. Migration 0110 adds `monitored_messages (org_id, received_at desc, id desc)`; the audit log already had `(org_id, created_at)`.
- 2026-12-23 (PR 7): the "Show all" read is `GET /api/connectors/<platform>/connections/:id/connected-channels`, not `/connections/:id/channels`, because `/channels` is already Slack's own list for "Choose channels" (now paged by Slack's cursor). Slack and Telegram share one route function. No migration: the channel count and page use the existing indexes on the connection id.
- 2026-12-25: the `connected-channels` route above was removed (#589) once the Platforms page stopped listing channels (#582, #586); the Channels page is where a connection's channels are paged and searched.
- 2026-12-23 (PR 7): Slack cannot search by name, so a search reads up to five Slack pages (200 channels each) and filters here; Slack's cursor lets the person go on. Without a search it reads exactly one page.
- 2026-12-23 (PR 7): the picker now sends only the channels newly ticked (it used to send the already-added ones too, which changed nothing), and "Import N channels" counts those. The Telegram groups on the Platforms page use the same list as the other cards (first five, "Show all"), so the plain "live" label beside a group is gone; "Test" still shows.
- 2026-12-23 (PR 7): `listConnectionSummariesByOrg` stays unpaged and is in the allowlist as small by nature (one row per workspace or bot), where the plan said it would be converted.
- 2026-12-23 (PR 8): the small lists are split in two. PR 8 does API keys, Labels, Audiences, Templates and Campaigns; PR 8b does Spaces and Team, because the Space switcher, the Team page, the removal page, agent triggers, custom fields and the Space settings page all read the whole Spaces or Team list and each needs its own decision. The allowlist group is renamed "PR 8b (Spaces and Team)".
- 2026-12-23 (PR 8): the pickers that need every audience (the channel audience editor, the audience suggestions and the Channels page filter) read all pages through `allAudiences` (100 a page, at most 50 pages), so no audience is hidden. Labels have no page in the web app, so only the API changes for them.
- 2026-12-23 (PR 8): API keys are listed oldest first, as before; a key made on a long list appears when "Show more" reaches the end.
- 2026-12-23 (PR 8b): the Space switcher, Spaces directory, Space settings, Team removal page, agent triggers, custom fields and other pickers keep reading whole lists: `spaces.list()`, `spaces.directory()`, `spaces.members()`, `team.members()` and the like now walk the pages (100 a time, at most 50 pages, an error past that) in the API client. Only the Team page (people and invites) shows "Show more". The directory and Space settings search and count on the client, so paging them needs server search, which the spec leaves out.
- 2026-12-23 (PR 8b): small internal reads became purpose-built: `countSpacesForUser`, `isInActiveSpace`, `countNonArchivedSpaces`, and the directory's member counts and adder names read only the Spaces on the page. `listNonArchivedSpaces` stays whole (cross-Space send acts on every Space) and is allowlisted. SCIM list reads by position in the database (`count` capped at 200).
- 2026-12-23 (PR 8b): the Team page learns the signed-in person's role from `/api/me`, not from the members list, and the transfer-ownership list reads every person when it opens.
- 2026-12-23 (PR 9): the users page already sent `limit`, `offset` and `name`, but the API ignored them and answered the newest 100. `GET /admin/users` now takes `email` and `name` (each matches part of the text, as the page's "Filter by..." boxes say; the API matched the whole email before) plus `limit` and `cursor`. The organisations search matches the name or the slug on the server (the page matched both in the browser) and is debounced as you type.
- 2026-12-23 (PR 9): `GET /admin/orgs/:id` answers `memberCount` and no longer lists the people; they come from `GET /admin/orgs/:id/members`, paged. The admin app and the API are released together. Admin lint ceiling goes 30 to 28 (the users page got shorter pieces).
