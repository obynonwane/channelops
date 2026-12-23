---
stage: review
status: in-progress
---

# Review: DEV-156

## PR 1 (#504): paging helper, guard, indexes, Announcements
`/code-review high`, 8 findings.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | A well-formed cursor with a bad timestamp or uuid became a 500 | Fixed: ids must be uuids, time-sorted lists check the timestamp; test added |
| 2 | The page showed "No announcements yet" before the Space loaded | Fixed: loading starts true; test added |
| 3 | Needs You reads the newest 100 pending approvals, not the oldest | Accepted: more than 100 waiting approvals in one Space is not realistic; revisit with a sort option if it happens |
| 4 | Duplicate check reads the newest sent by creation time | Fixed in part (limit 100); a long-scheduled message sent after 100 newer ones could be missed. Accepted |
| 5 | No index for the org-wide order | Accepted: the existing `announcements_org_idx` (org, created time) serves the org-wide path |
| 6 | Unused indexes in 0106 and no `CONCURRENTLY` | Accepted: the spec and plan call for one migration; the runner is transactional (plan deviation); the tables are small |
| 7 | `announcementsPage` repeated `pageOf` | Fixed |
| 8 | Guard matched the word "limit" in comments | Fixed: comments removed, needs `.limit(` or `limit:`; still a floor |

## PR 2 (#505): Channels
`/code-review high`, 8 findings.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | WhatsApp template pages could lose connections beyond the first 100 channels | Fixed: they read the connections endpoint |
| 2 | An in-row change reset the list to the first page | Fixed: `refresh` re-reads the pages already shown |
| 3 | Onboarding's `channels.list()` with no Space is now Space-scoped for non-admins | Accepted: matches ADR 0028 and the Dashboard |
| 4 | Space auto-assign write ran on every page | Fixed: first page only |
| 5 | No index for the name order | Fixed: migration 0107 |
| 6 | Effectiveness formula in a repository | Fixed: moved to `lib/effectiveness.ts` |
| 7 | A `pending` health row matched neither filter | Fixed: connected means not disconnected; test added |
| 8 | Dashboard used a stand-in `{length}` object | Fixed: `unhealthyCount` |

## PR 3 (#506): Partners and Segments
`/code-review high`, 6 findings.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | Migration 0108 reused the name of 0106's index, so it created nothing and its DOWN would drop 0106's index | Fixed: 0108 now makes `partners_org_name_page_idx` on `(org_id, lower(name), id)`; up, down, up checked |
| 2 | The org-wide segment match order had no index | Fixed by the same index |
| 3 | Segment matching reads every partner of the organisation, including removed ones | Accepted: the spec asks for the same answers as before; recorded in the plan log; a change to Space scope needs its own decision |
| 4 | Search box had no length limit, but the API refuses more than 100 characters | Fixed: `maxLength` 100 |
| 5 | Endpoint monitor partner mappings page calls the list with no Space and `limit=200` | Later: it already failed before this PR; issue #507 |
| 6 | Unknown `engagement` value now answers 400 | Fixed: an unknown value is ignored as before; test changed |

## PR 4 (#508): Reminders
`/code-review high`, 5 findings.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | The reminder id routes (open, pause, resume, end) ignore the Space rule the list now applies | Later: it was already so before this PR; issue #509 |
| 2 | No test for a member seeing only their Spaces | Fixed: test added (member in one Space, a reminder in another) |
| 3 | Duplicated code with the announcements list | No change needed: `npm run duplicates` exits 0 in api and web |
| 4 | An empty scope returned `total: 0` even with a cursor | Fixed in reminders, announcements and channels |
| 5 | The 0109 index does not serve a member's multi-Space order | Accepted: a member's Spaces keep the sets small; revisit with EXPLAIN if a large organisation reports slowness |

## PR 5 (#510): Suppression list
`/code-review high`, 7 findings.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | "Show more" could stay disabled after a refresh interrupted a load | Fixed: `refresh` clears the loading state; test added |
| 2 | After Remove the row stayed and the button came back | Fixed: the row is dropped at once (`removeWhere`), total lowered; test added |
| 3 | A failed first load also said "No suppressed identifiers" | Fixed: only the error and "Try again" show; test added |
| 4 | Every add or remove re-read every loaded page | Fixed for Remove (local); Add still re-reads the loaded pages, accepted because adding is rare |
| 5 | A comment restated the route | Fixed: removed |
| 6 | No tests for add and remove | Fixed: remove and failed-remove tests added; Add is covered by the refresh tests in the hook |
| 7 | A failed removal was swallowed | Fixed: a plain message shows and the row stays |


## PR 6: Conversations and Activity (#512)

`/code-review high 512`. 8 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | Activity member and category filters only see the entries loaded so far, so a filter can say "no activity" while older matches exist | Fixed: the empty message says "No match in the activity loaded so far" and points to Show more; filtering on the server is later work, the counts are labelled "loaded" |
| 2 | The audit route read its query without Zod (`offset=abc` gave a 500, no search or cursor length cap) | Fixed: Zod query schema; `limit` still clamps to 200 as before; new test for bad offset, long search and bad space id |
| 3 | Settings > Audit Log stops at 100 entries | Later: #513 (older than this PR) |
| 4 | The audit read ignores the Space rule | Later: #514 (older than this PR, like #509) |
| 5 | Index without `CONCURRENTLY` | Accepted: the runner wraps each migration in a transaction, where `CONCURRENTLY` is not allowed; 0106 to 0109 do the same |
| 6 | The first page's rows and count are two statements, so the total can drift by one | Accepted: a one-off drift on a busy list, and the next page and a reload correct it |
| 7 | Needs You asked for the server default of 50 where it had 100 | Fixed: asks for `limit: 100` |
| 8 | The Held tab list key changed with the type chip | Fixed: the key ignores the type chip on Held |

## PR 7: Platforms page (#515)

`/code-review high 515`. 7 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | A Slack search that finds nothing in the five pages read says "No channels match" with no way to go on | Fixed: with more to read it says "Nothing yet in the channels read so far" and offers Show more; test added |
| 2 | Each connection's preview also counted its channels again (1 + 2N queries) | Fixed: the preview read skips the count (`countTotal: false`) |
| 3 | The search box disappeared when a search failed | Fixed: it stays while there is search text |
| 4 | An already added channel could be unticked, which does nothing | Fixed: it is disabled and says "Already added"; test added |
| 5 | A name search can use up Slack's rate limit | Accepted: the picker says it could not load and offers Try again; a cache is later work if it shows up in use |
| 6 | A stray full stop in the PRD paragraph | Fixed, HTML regenerated |
| 7 | A connection with no channels rendered an empty paragraph on the Telegram card | Fixed: renders nothing |

## PR 8: Settings lists (#516)

`/code-review high 516`. 5 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | When the first page of API keys failed, the page said "No API keys yet" above the failure notice | Fixed: the empty message waits for a successful read; test added |
| 2 | A key created on a list longer than one page did not appear until "Show more" reached the end | Fixed: the banner names the key that was created ("Key “name” created") |
| 3 | `removeWhere` lowered the total inside a state updater, so React running it twice took off two | Fixed in the hook (computed from a ref); StrictMode test added |
| 4 | `allAudiences` stopped at 50 pages silently, so past 5,000 audiences a name could look new and a duplicate be created | Fixed: it now throws, so the picker shows an error and no duplicate is made |
| 5 | The first-page count block was copied into five repository reads | Fixed: `firstPageTotal` in `lib/paging.ts`; measured duplicate share unchanged at 0.34%, threshold kept |

## PR 8b: Spaces and Team (#519)

`/code-review high 519`. 8 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | The transfer-ownership dialog said "No org admins" while it was still loading, and ignored a failed load | Fixed: it waits for the list and shows a plain error |
| 2 | Revoking every loaded invite hid the whole block, including "Show more", while more remained | Fixed: the block shows while there is more to load |
| 3 | SCIM: a non-numeric `count` returned no users, and a huge `startIndex` gave a 500 | Fixed: `count` falls back to 100, `startIndex` is capped |
| 4 | The single-Space lookup also ran a count it did not use | Fixed: `skipTotal` |
| 5 | `spaces-email-sender.test.ts` still mocked a removed function | Fixed: line removed (in the test commit) |
| 6 | The keyset block is repeated across the seven new reads | Accepted: measured duplicate share unchanged (0.34%), under the 0.4% threshold |
| 7 | "more rows than can be read at once" is not plain language | Fixed: "This list is too long to show at once." |
| 8 | A deactivated person was offered as a Space candidate and as a backup approver (as before) | Fixed in both reads; test totals updated |

## PR 9: Staff admin (#521)

`/code-review high 521`. 6 findings.

| # | Finding | Disposition |
|---|---|---|
| 1 | A failed "Show more" showed no message in the Members tab, and an old error stayed after a retry worked | Fixed: the error clears when a load starts, and the Members tab shows it under the rows |
| 2 | After a new search or another organisation, the old rows showed for one frame | Partly fixed: the Members tab is keyed by organisation. The search list keeps the old rows for a frame while the new ones load; accepted |
| 3 | `GET /admin/orgs/:id` (and the new members route) answered 500 for an id that is not a UUID | Fixed on both routes: a bad id answers 400; test added |
| 4 | The partial-match search and first-page count scan the whole table | Accepted: staff-only, a handful of requests; add trigram indexes if staff lists ever slow down |
| 5 | The Users empty message changed as the person typed | Fixed: it follows the applied filters |
| 6 | The keyset block is repeated across the three new reads | Accepted: measured duplicate share is under the threshold |
