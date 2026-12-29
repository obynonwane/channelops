
## PR 1 (#547): api, `/code-review high`

+---+-------------------------------------------------------+----------------------------------------------------------+
| # | Finding                                               | Disposition                                              |
+===+=======================================================+==========================================================+
| 1 | Linking a channel to a partner of another Space, or   | Fixed: the partner must be visible and in one of the     |
|   | to a removed partner, was allowed                     | channel's Spaces, otherwise 404                          |
+---+-------------------------------------------------------+----------------------------------------------------------+
| 2 | The tag suggestions and the linkable channels reads   | Fixed: both answer 404 unless the caller can see the     |
|   | did not check the caller may see the Space            | Space (`canSeeSpace`)                                    |
+---+-------------------------------------------------------+----------------------------------------------------------+
| 3 | CSV import wrote tags with no limits, so the Edit     | Fixed: import uses the same limits (`normaliseTags`:     |
|   | form could then be refused                            | trimmed, repeats once, 40 characters, 20 tags)           |
+---+-------------------------------------------------------+----------------------------------------------------------+
| 4 | Suggestions counted repeats, treated capitals as      | Fixed: counted once per partner, case-insensitive, empty |
|   | different tags and could return an empty tag          | entries skipped                                          |
+---+-------------------------------------------------------+----------------------------------------------------------+
| 5 | Partners imported before this change keep the email   | Fixed: the data-request lookup reads both keys and       |
|   | under `email`, so a data request missed them          | erasure removes both                                     |
+---+-------------------------------------------------------+----------------------------------------------------------+
| 6 | A test locks in that any member can still rename a    | Accepted: renamed to say it is the known gap in backlog  |
|   | channel                                               | #528                                                     |
+---+-------------------------------------------------------+----------------------------------------------------------+

Verified each in code before fixing. Tests added for 1, 2, 3, 4, 5. `channels-ownership.test.ts` mock partner now carries a Space (own commit).

## PR 2 (#549): web, `/code-review high`

+---+-----------------------------------------+------------------------------------------------------------------------+
| # | Finding                                 | Disposition                                                            |
+===+=========================================+========================================================================+
| 1 | Tag suggestions on the partner page     | Fixed: `GET /api/partners/:id` returns `spaceId` and the page uses it  |
|   | came from the active Space, not the     |                                                                        |
|   | partner's                               |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 2 | Slow search answers could overwrite     | Fixed: an answer for an old search is ignored; "Show more" ignores a   |
|   | newer ones in the channel picker        | changed search                                                         |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 3 | Picker kept stale rows after linking or | Fixed: cleared on link; list reloaded after a refusal                  |
|   | after a refused link                    |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 4 | "Tags (optional)" was a label with no   | Fixed: plain text, the field keeps its own name                        |
|   | field                                   |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 5 | Loading and not-found states sat        | Fixed                                                                  |
|   | outside the page container              |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 6 | `WhatIsThis` relies on the header's     | Accepted: `PageHeader` spacing is shared and stable; both uses sit     |
|   | bottom margin                           | right under it and were checked in the browser                         |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 7 | No tests for saving tags, unlinking and | Fixed: `partner-links` test                                            |
|   | their failures                          |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+
| 8 | Custom fields tab used the first Space, | Fixed with 1: the whole page uses the partner's Space                  |
|   | not the partner's (existing)            |                                                                        |
+---+-----------------------------------------+------------------------------------------------------------------------+

Verified each in code before fixing. One api line (`spaceId` in the partner read) with a test in `partner-tags`.

## PR 3 (#550): web and PRD, `/code-review high`

+---+-----------------+------------------------------------------------------------------------------------------------+
| # | Finding         | Disposition                                                                                    |
+===+=================+================================================================================================+
| 1 | The menu could  | Fixed: the menu is fixed-positioned; checked in the browser with a single channel              |
|   | be clipped by   |                                                                                                |
|   | the table card  |                                                                                                |
|   | when a Space    |                                                                                                |
|   | has one or two  |                                                                                                |
|   | channels        |                                                                                                |
+---+-----------------+------------------------------------------------------------------------------------------------+
| 2 | One click moved | Fixed: a second step says "Real announcements, including scheduled ones, will no longer reach  |
|   | a live channel  | this channel." (the worker picks channels by Live or Test when it sends)                       |
|   | to Test with no |                                                                                                |
|   | confirmation    |                                                                                                |
+---+-----------------+------------------------------------------------------------------------------------------------+
| 3 | No Escape or    | Fixed, with tests                                                                              |
|   | outside-click   |                                                                                                |
|   | close, and an   |                                                                                                |
|   | old error       |                                                                                                |
|   | stayed after    |                                                                                                |
|   | reopening       |                                                                                                |
+---+-----------------+------------------------------------------------------------------------------------------------+
| 4 | People who      | Fixed: they see the plain label                                                                |
|   | cannot change a |                                                                                                |
|   | channel         |                                                                                                |
|   | (Viewer,        |                                                                                                |
|   | Drafter) saw a  |                                                                                                |
|   | control that    |                                                                                                |
|   | could only fail |                                                                                                |
+---+-----------------+------------------------------------------------------------------------------------------------+
| 5 | The composer    | Fixed: `TestSendError` with a test; the api keeps one message string, so a reword fails that   |
|   | link depends on | test                                                                                           |
|   | the api message |                                                                                                |
|   | text and had no |                                                                                                |
|   | test            |                                                                                                |
+---+-----------------+------------------------------------------------------------------------------------------------+

Verified each in code before fixing. Tests added for 2 to 5.
