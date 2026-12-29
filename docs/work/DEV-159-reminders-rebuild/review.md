---
stage: review
status: in-progress
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-159-reminders-rebuild
---

# Review: DEV-159

## PR 1: edit a reminder, time zone, attachments, per-platform formatting (#534)

`/code-review high 534`. 7 findings, all verified in the code.

+---+-------------------------+-----------+----------------------------------------------------------------------------+
| # | Finding                 | Severity  | Disposition                                                                |
+===+=========================+===========+============================================================================+
| 1 | Raising the limit or    | Important | Fixed: `restartStoppedTargets` sets stopped recipients back to pending     |
|   | deadline on edit did    |           | when the new limit is above their count or the new deadline is ahead, and  |
|   | not bring back a        |           | for recipients chosen again. Test: limit raised from 3 to 10               |
|   | recipient the worker    |           |                                                                            |
|   | had stopped             |           |                                                                            |
|   | (`onConflictDoNothing`) |           |                                                                            |
+---+-------------------------+-----------+----------------------------------------------------------------------------+
| 2 | Edit made separate      | Important | Fixed: config and recipient changes run in one transaction; the queue step |
|   | writes with no          |           | runs last and adds the job for every active reminder (a no-op when it      |
|   | transaction, and a      |           | exists), so a retry heals it                                               |
|   | failed queue add could  |           |                                                                            |
|   | leave an active         |           |                                                                            |
|   | reminder with no job    |           |                                                                            |
|   | that a retry never      |           |                                                                            |
|   | healed                  |           |                                                                            |
+---+-------------------------+-----------+----------------------------------------------------------------------------+
| 3 | `attachmentUrls`        | Important | Fixed for reminders: only addresses `assertAllowedUrl` allows (no private  |
|   | accepted any scheme or  |           | or internal IP addresses). The same loose check exists for announcements   |
|   | host, and the worker    |           | and a host name that resolves to a private address is not caught by any    |
|   | fetches each one every  |           | validation; the worker fetch is the place to guard it. Filed as #535, not  |
|   | round                   |           | widened here                                                               |
+---+-------------------------+-----------+----------------------------------------------------------------------------+
| 4 | Bullet and heading      | Nit       | Fixed: `[ \t]` in the patterns; fenced blocks are kept as code. Tests      |
|   | patterns matched across |           | added                                                                      |
|   | newlines, and fenced    |           |                                                                            |
|   | code was converted      |           |                                                                            |
+---+-------------------------+-----------+----------------------------------------------------------------------------+
| 5 | A PATCH with only       | Nit       | Fixed: both must be sent together (400 otherwise)                          |
|   | `channelIds` or only    |           |                                                                            |
|   | `audienceIds` dropped   |           |                                                                            |
|   | the other half of the   |           |                                                                            |
|   | recipients              |           |                                                                            |
+---+-------------------------+-----------+----------------------------------------------------------------------------+
| 6 | Resume re-created the   | Nit       | Fixed: pause and resume on an ended reminder answer 409. Test added        |
|   | job for an ended        |           |                                                                            |
|   | reminder, which could   |           |                                                                            |
|   | restart it              |           |                                                                            |
+---+-------------------------+-----------+----------------------------------------------------------------------------+
| 7 | A past deadline was     | Nit       | Fixed: create and edit refuse a deadline that is not in the future         |
|   | accepted and silently   |           |                                                                            |
|   | ended the reminder at   |           |                                                                            |
|   | the next round          |           |                                                                            |
+---+-------------------------+-----------+----------------------------------------------------------------------------+

## PR 2: shared editor, live preview and attachments (#536)

`/code-review high 536`. 7 findings, all verified in the code.

+---+--------------------------------------------------+--------------+------------------------------------------------+
| # | Finding                                          | Severity     | Disposition                                    |
+===+==================================================+==============+================================================+
| 1 | The preview width reset to 340 when the composer | Important    | Fixed: the page keeps the width and passes it  |
|   | left the compose stage and came back             |              | down                                           |
+---+--------------------------------------------------+--------------+------------------------------------------------+
| 2 | Clean-paste and the formatting highlights reset  | Nit          | Accepted: the text is unchanged and the        |
|   | after a Preview-and-back round trip because that |              | highlights return on the first click; recorded |
|   | state moved into the editor                      |              | here                                           |
+---+--------------------------------------------------+--------------+------------------------------------------------+
| 3 | The 5-file limit was checked against a stale     | Pre-existing | Fixed in the shared component: the pick is cut |
|   | value, so a multi-file pick could pass 5         |              | to the room left                               |
+---+--------------------------------------------------+--------------+------------------------------------------------+
| 4 | `AttachmentsField` took a state setter, a poor   | Nit          | Fixed: it takes `value` and `onChange(next)`   |
|   | contract for a shared component                  |              |                                                |
+---+--------------------------------------------------+--------------+------------------------------------------------+
| 5 | Hard-coded hex and `rgba` colours in the moved   | Nit          | Accepted: moved unchanged from the composer,   |
|   | code                                             |              | which already uses them throughout; a colour   |
|   |                                                  |              | clean-up is its own change                     |
+---+--------------------------------------------------+--------------+------------------------------------------------+
| 6 | Comments restating the JSX in the new files      | Nit          | Fixed: removed                                 |
+---+--------------------------------------------------+--------------+------------------------------------------------+
| 7 | No test for `renderMarkdownPreview`, which feeds | Nit          | Fixed: `message-preview.test.ts` covers        |
|   | `dangerouslySetInnerHTML`                        |              | escaping in text and code, the code-block      |
|   |                                                  |              | restore, bold, italic, links and warnings      |
+---+--------------------------------------------------+--------------+------------------------------------------------+

## PR 3: reminder form, Edit screen, PRD (#537)

Range: `origin/main..feat/dev-159-reminder-form`, `/code-review high`.

+---+------------------------------------+----------------+------------------------------------------------------------+
| # | Finding                            | Verdict        | Disposition                                                |
+===+====================================+================+============================================================+
| 1 | Edit always sent the saved         | Confirmed      | Fixed: the form sends only the fields that changed         |
|   | deadline, so a title-only edit of  |                |                                                            |
|   | a reminder whose deadline had      |                |                                                            |
|   | passed was refused                 |                |                                                            |
+---+------------------------------------+----------------+------------------------------------------------------------+
| 2 | Edit always sent the limit,        | Confirmed      | Fixed: same change; recipients are sent only when the      |
|   | deadline and every channel, so     |                | selection changed. Tests added                             |
|   | every save restarted stopped       |                |                                                            |
|   | recipients                         |                |                                                            |
+---+------------------------------------+----------------+------------------------------------------------------------+
| 3 | Save enabled with an empty or      | Confirmed      | Fixed: Save stays off outside 1 to 720 hours and 1 to 100  |
|   | out-of-range interval or limit     | (nit)          | reminders                                                  |
+---+------------------------------------+----------------+------------------------------------------------------------+
| 4 | Saved attachments showed "0KB"     | Confirmed      | Fixed: the chip hides the size when it is unknown          |
|   |                                    | (nit)          |                                                            |
+---+------------------------------------+----------------+------------------------------------------------------------+
| 5 | Preview panel squeezes the form on | Confirmed      | Accepted: the announcement composer has the same layout    |
|   | a phone                            | (nit)          | and the app is used on desktop; a responsive pass covers   |
|   |                                    |                | both screens together                                      |
+---+------------------------------------+----------------+------------------------------------------------------------+
| 6 | PRD said the zone defaults to the  | Confirmed      | Fixed: PRD now says last zone picked, else the browser's   |
|   | browser's zone                     | (nit)          |                                                            |
+---+------------------------------------+----------------+------------------------------------------------------------+
