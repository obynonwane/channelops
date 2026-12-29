---
stage: review
status: in-progress
---

# Review: DEV-156

## PR 1 (#504): paging helper, guard, indexes, Announcements
`/code-review high`, 8 findings.

+---+------------------------------+-----------------------------------------------------------------------------------+
| # | Finding                      | Disposition                                                                       |
+===+==============================+===================================================================================+
| 1 | A well-formed cursor with a  | Fixed: ids must be uuids, time-sorted lists check the timestamp; test added       |
|   | bad timestamp or uuid became |                                                                                   |
|   | a 500                        |                                                                                   |
+---+------------------------------+-----------------------------------------------------------------------------------+
| 2 | The page showed "No          | Fixed: loading starts true; test added                                            |
|   | announcements yet" before    |                                                                                   |
|   | the Space loaded             |                                                                                   |
+---+------------------------------+-----------------------------------------------------------------------------------+
| 3 | Needs You reads the newest   | Accepted: more than 100 waiting approvals in one Space is not realistic; revisit  |
|   | 100 pending approvals, not   | with a sort option if it happens                                                  |
|   | the oldest                   |                                                                                   |
+---+------------------------------+-----------------------------------------------------------------------------------+
| 4 | Duplicate check reads the    | Fixed in part (limit 100); a long-scheduled message sent after 100 newer ones     |
|   | newest sent by creation time | could be missed. Accepted                                                         |
+---+------------------------------+-----------------------------------------------------------------------------------+
| 5 | No index for the org-wide    | Accepted: the existing `announcements_org_idx` (org, created time) serves the     |
|   | order                        | org-wide path                                                                     |
+---+------------------------------+-----------------------------------------------------------------------------------+
| 6 | Unused indexes in 0106 and   | Accepted: the spec and plan call for one migration; the runner is transactional   |
|   | no `CONCURRENTLY`            | (plan deviation); the tables are small                                            |
+---+------------------------------+-----------------------------------------------------------------------------------+
| 7 | `announcementsPage` repeated | Fixed                                                                             |
|   | `pageOf`                     |                                                                                   |
+---+------------------------------+-----------------------------------------------------------------------------------+
| 8 | Guard matched the word       | Fixed: comments removed, needs `.limit(` or `limit:`; still a floor               |
|   | "limit" in comments          |                                                                                   |
+---+------------------------------+-----------------------------------------------------------------------------------+

## PR 2 (#505): Channels
`/code-review high`, 8 findings.

+---+-----------------------------------------------------------------------+------------------------------------------+
| # | Finding                                                               | Disposition                              |
+===+=======================================================================+==========================================+
| 1 | WhatsApp template pages could lose connections beyond the first 100   | Fixed: they read the connections         |
|   | channels                                                              | endpoint                                 |
+---+-----------------------------------------------------------------------+------------------------------------------+
| 2 | An in-row change reset the list to the first page                     | Fixed: `refresh` re-reads the pages      |
|   |                                                                       | already shown                            |
+---+-----------------------------------------------------------------------+------------------------------------------+
| 3 | Onboarding's `channels.list()` with no Space is now Space-scoped for  | Accepted: matches ADR 0028 and the       |
|   | non-admins                                                            | Dashboard                                |
+---+-----------------------------------------------------------------------+------------------------------------------+
| 4 | Space auto-assign write ran on every page                             | Fixed: first page only                   |
+---+-----------------------------------------------------------------------+------------------------------------------+
| 5 | No index for the name order                                           | Fixed: migration 0107                    |
+---+-----------------------------------------------------------------------+------------------------------------------+
| 6 | Effectiveness formula in a repository                                 | Fixed: moved to `lib/effectiveness.ts`   |
+---+-----------------------------------------------------------------------+------------------------------------------+
| 7 | A `pending` health row matched neither filter                         | Fixed: connected means not disconnected; |
|   |                                                                       | test added                               |
+---+-----------------------------------------------------------------------+------------------------------------------+
| 8 | Dashboard used a stand-in `{length}` object                           | Fixed: `unhealthyCount`                  |
+---+-----------------------------------------------------------------------+------------------------------------------+

## PR 3 (#506): Partners and Segments
`/code-review high`, 6 findings.

+---+----------------------------------------------+-------------------------------------------------------------------+
| # | Finding                                      | Disposition                                                       |
+===+==============================================+===================================================================+
| 1 | Migration 0108 reused the name of 0106's     | Fixed: 0108 now makes `partners_org_name_page_idx` on             |
|   | index, so it created nothing and its DOWN    | `(org_id, lower(name), id)`; up, down, up checked                 |
|   | would drop 0106's index                      |                                                                   |
+---+----------------------------------------------+-------------------------------------------------------------------+
| 2 | The org-wide segment match order had no      | Fixed by the same index                                           |
|   | index                                        |                                                                   |
+---+----------------------------------------------+-------------------------------------------------------------------+
| 3 | Segment matching reads every partner of the  | Accepted: the spec asks for the same answers as before; recorded  |
|   | organisation, including removed ones         | in the plan log; a change to Space scope needs its own decision   |
+---+----------------------------------------------+-------------------------------------------------------------------+
| 4 | Search box had no length limit, but the API  | Fixed: `maxLength` 100                                            |
|   | refuses more than 100 characters             |                                                                   |
+---+----------------------------------------------+-------------------------------------------------------------------+
| 5 | Endpoint monitor partner mappings page calls | Later: it already failed before this PR; issue #507               |
|   | the list with no Space and `limit=200`       |                                                                   |
+---+----------------------------------------------+-------------------------------------------------------------------+
| 6 | Unknown `engagement` value now answers 400   | Fixed: an unknown value is ignored as before; test changed        |
+---+----------------------------------------------+-------------------------------------------------------------------+

## PR 4 (#508): Reminders
`/code-review high`, 5 findings.

+---+------------------------------------------------+-----------------------------------------------------------------+
| # | Finding                                        | Disposition                                                     |
+===+================================================+=================================================================+
| 1 | The reminder id routes (open, pause, resume,   | Later: it was already so before this PR; issue #509             |
|   | end) ignore the Space rule the list now        |                                                                 |
|   | applies                                        |                                                                 |
+---+------------------------------------------------+-----------------------------------------------------------------+
| 2 | No test for a member seeing only their Spaces  | Fixed: test added (member in one Space, a reminder in another)  |
+---+------------------------------------------------+-----------------------------------------------------------------+
| 3 | Duplicated code with the announcements list    | No change needed: `npm run duplicates` exits 0 in api and web   |
+---+------------------------------------------------+-----------------------------------------------------------------+
| 4 | An empty scope returned `total: 0` even with a | Fixed in reminders, announcements and channels                  |
|   | cursor                                         |                                                                 |
+---+------------------------------------------------+-----------------------------------------------------------------+
| 5 | The 0109 index does not serve a member's       | Accepted: a member's Spaces keep the sets small; revisit with   |
|   | multi-Space order                              | EXPLAIN if a large organisation reports slowness                |
+---+------------------------------------------------+-----------------------------------------------------------------+

## PR 5 (#510): Suppression list
`/code-review high`, 7 findings.

+---+-------------------------------------------+----------------------------------------------------------------------+
| # | Finding                                   | Disposition                                                          |
+===+===========================================+======================================================================+
| 1 | "Show more" could stay disabled after a   | Fixed: `refresh` clears the loading state; test added                |
|   | refresh interrupted a load                |                                                                      |
+---+-------------------------------------------+----------------------------------------------------------------------+
| 2 | After Remove the row stayed and the       | Fixed: the row is dropped at once (`removeWhere`), total lowered;    |
|   | button came back                          | test added                                                           |
+---+-------------------------------------------+----------------------------------------------------------------------+
| 3 | A failed first load also said "No         | Fixed: only the error and "Try again" show; test added               |
|   | suppressed identifiers"                   |                                                                      |
+---+-------------------------------------------+----------------------------------------------------------------------+
| 4 | Every add or remove re-read every loaded  | Fixed for Remove (local); Add still re-reads the loaded pages,       |
|   | page                                      | accepted because adding is rare                                      |
+---+-------------------------------------------+----------------------------------------------------------------------+
| 5 | A comment restated the route              | Fixed: removed                                                       |
+---+-------------------------------------------+----------------------------------------------------------------------+
| 6 | No tests for add and remove               | Fixed: remove and failed-remove tests added; Add is covered by the   |
|   |                                           | refresh tests in the hook                                            |
+---+-------------------------------------------+----------------------------------------------------------------------+
| 7 | A failed removal was swallowed            | Fixed: a plain message shows and the row stays                       |
+---+-------------------------------------------+----------------------------------------------------------------------+


## PR 6: Conversations and Activity (#512)

`/code-review high 512`. 8 findings.

+---+---------------------------------------+--------------------------------------------------------------------------+
| # | Finding                               | Disposition                                                              |
+===+=======================================+==========================================================================+
| 1 | Activity member and category filters  | Fixed: the empty message says "No match in the activity loaded so far"   |
|   | only see the entries loaded so far,   | and points to Show more; filtering on the server is later work, the      |
|   | so a filter can say "no activity"     | counts are labelled "loaded"                                             |
|   | while older matches exist             |                                                                          |
+---+---------------------------------------+--------------------------------------------------------------------------+
| 2 | The audit route read its query        | Fixed: Zod query schema; `limit` still clamps to 200 as before; new test |
|   | without Zod (`offset=abc` gave a 500, | for bad offset, long search and bad space id                             |
|   | no search or cursor length cap)       |                                                                          |
+---+---------------------------------------+--------------------------------------------------------------------------+
| 3 | Settings > Audit Log stops at 100     | Later: #513 (older than this PR)                                         |
|   | entries                               |                                                                          |
+---+---------------------------------------+--------------------------------------------------------------------------+
| 4 | The audit read ignores the Space rule | Later: #514 (older than this PR, like #509)                              |
+---+---------------------------------------+--------------------------------------------------------------------------+
| 5 | Index without `CONCURRENTLY`          | Accepted: the runner wraps each migration in a transaction, where        |
|   |                                       | `CONCURRENTLY` is not allowed; 0106 to 0109 do the same                  |
+---+---------------------------------------+--------------------------------------------------------------------------+
| 6 | The first page's rows and count are   | Accepted: a one-off drift on a busy list, and the next page and a reload |
|   | two statements, so the total can      | correct it                                                               |
|   | drift by one                          |                                                                          |
+---+---------------------------------------+--------------------------------------------------------------------------+
| 7 | Needs You asked for the server        | Fixed: asks for `limit: 100`                                             |
|   | default of 50 where it had 100        |                                                                          |
+---+---------------------------------------+--------------------------------------------------------------------------+
| 8 | The Held tab list key changed with    | Fixed: the key ignores the type chip on Held                             |
|   | the type chip                         |                                                                          |
+---+---------------------------------------+--------------------------------------------------------------------------+

## PR 7: Platforms page (#515)

`/code-review high 515`. 7 findings.

+---+-----------------------------------------------------+------------------------------------------------------------+
| # | Finding                                             | Disposition                                                |
+===+=====================================================+============================================================+
| 1 | A Slack search that finds nothing in the five pages | Fixed: with more to read it says "Nothing yet in the       |
|   | read says "No channels match" with no way to go on  | channels read so far" and offers Show more; test added     |
+---+-----------------------------------------------------+------------------------------------------------------------+
| 2 | Each connection's preview also counted its channels | Fixed: the preview read skips the count (`countTotal:      |
|   | again (1 + 2N queries)                              | false`)                                                    |
+---+-----------------------------------------------------+------------------------------------------------------------+
| 3 | The search box disappeared when a search failed     | Fixed: it stays while there is search text                 |
+---+-----------------------------------------------------+------------------------------------------------------------+
| 4 | An already added channel could be unticked, which   | Fixed: it is disabled and says "Already added"; test added |
|   | does nothing                                        |                                                            |
+---+-----------------------------------------------------+------------------------------------------------------------+
| 5 | A name search can use up Slack's rate limit         | Accepted: the picker says it could not load and offers Try |
|   |                                                     | again; a cache is later work if it shows up in use         |
+---+-----------------------------------------------------+------------------------------------------------------------+
| 6 | A stray full stop in the PRD paragraph              | Fixed, HTML regenerated                                    |
+---+-----------------------------------------------------+------------------------------------------------------------+
| 7 | A connection with no channels rendered an empty     | Fixed: renders nothing                                     |
|   | paragraph on the Telegram card                      |                                                            |
+---+-----------------------------------------------------+------------------------------------------------------------+

## PR 8: Settings lists (#516)

`/code-review high 516`. 5 findings.

+---+----------------------------------------------------------------+-------------------------------------------------+
| # | Finding                                                        | Disposition                                     |
+===+================================================================+=================================================+
| 1 | When the first page of API keys failed, the page said "No API  | Fixed: the empty message waits for a successful |
|   | keys yet" above the failure notice                             | read; test added                                |
+---+----------------------------------------------------------------+-------------------------------------------------+
| 2 | A key created on a list longer than one page did not appear    | Fixed: the banner names the key that was        |
|   | until "Show more" reached the end                              | created ("Key “name” created")                  |
+---+----------------------------------------------------------------+-------------------------------------------------+
| 3 | `removeWhere` lowered the total inside a state updater, so     | Fixed in the hook (computed from a ref);        |
|   | React running it twice took off two                            | StrictMode test added                           |
+---+----------------------------------------------------------------+-------------------------------------------------+
| 4 | `allAudiences` stopped at 50 pages silently, so past 5,000     | Fixed: it now throws, so the picker shows an    |
|   | audiences a name could look new and a duplicate be created     | error and no duplicate is made                  |
+---+----------------------------------------------------------------+-------------------------------------------------+
| 5 | The first-page count block was copied into five repository     | Fixed: `firstPageTotal` in `lib/paging.ts`;     |
|   | reads                                                          | measured duplicate share unchanged at 0.34%,    |
|   |                                                                | threshold kept                                  |
+---+----------------------------------------------------------------+-------------------------------------------------+

## PR 8b: Spaces and Team (#519)

`/code-review high 519`. 8 findings.

+---+----------------------------------------------------------------------+-------------------------------------------+
| # | Finding                                                              | Disposition                               |
+===+======================================================================+===========================================+
| 1 | The transfer-ownership dialog said "No org admins" while it was      | Fixed: it waits for the list and shows a  |
|   | still loading, and ignored a failed load                             | plain error                               |
+---+----------------------------------------------------------------------+-------------------------------------------+
| 2 | Revoking every loaded invite hid the whole block, including "Show    | Fixed: the block shows while there is     |
|   | more", while more remained                                           | more to load                              |
+---+----------------------------------------------------------------------+-------------------------------------------+
| 3 | SCIM: a non-numeric `count` returned no users, and a huge            | Fixed: `count` falls back to 100,         |
|   | `startIndex` gave a 500                                              | `startIndex` is capped                    |
+---+----------------------------------------------------------------------+-------------------------------------------+
| 4 | The single-Space lookup also ran a count it did not use              | Fixed: `skipTotal`                        |
+---+----------------------------------------------------------------------+-------------------------------------------+
| 5 | `spaces-email-sender.test.ts` still mocked a removed function        | Fixed: line removed (in the test commit)  |
+---+----------------------------------------------------------------------+-------------------------------------------+
| 6 | The keyset block is repeated across the seven new reads              | Accepted: measured duplicate share        |
|   |                                                                      | unchanged (0.34%), under the 0.4%         |
|   |                                                                      | threshold                                 |
+---+----------------------------------------------------------------------+-------------------------------------------+
| 7 | "more rows than can be read at once" is not plain language           | Fixed: "This list is too long to show at  |
|   |                                                                      | once."                                    |
+---+----------------------------------------------------------------------+-------------------------------------------+
| 8 | A deactivated person was offered as a Space candidate and as a       | Fixed in both reads; test totals updated  |
|   | backup approver (as before)                                          |                                           |
+---+----------------------------------------------------------------------+-------------------------------------------+

## PR 9: Staff admin (#521)

`/code-review high 521`. 6 findings.

+---+----------------------------------------+-------------------------------------------------------------------------+
| # | Finding                                | Disposition                                                             |
+===+========================================+=========================================================================+
| 1 | A failed "Show more" showed no message | Fixed: the error clears when a load starts, and the Members tab shows   |
|   | in the Members tab, and an old error   | it under the rows                                                       |
|   | stayed after a retry worked            |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 2 | After a new search or another          | Partly fixed: the Members tab is keyed by organisation. The search list |
|   | organisation, the old rows showed for  | keeps the old rows for a frame while the new ones load; accepted        |
|   | one frame                              |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 3 | `GET /admin/orgs/:id` (and the new     | Fixed on both routes: a bad id answers 400; test added                  |
|   | members route) answered 500 for an id  |                                                                         |
|   | that is not a UUID                     |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 4 | The partial-match search and           | Accepted: staff-only, a handful of requests; add trigram indexes if     |
|   | first-page count scan the whole table  | staff lists ever slow down                                              |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 5 | The Users empty message changed as the | Fixed: it follows the applied filters                                   |
|   | person typed                           |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 6 | The keyset block is repeated across    | Accepted: measured duplicate share is under the threshold               |
|   | the three new reads                    |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
