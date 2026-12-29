---
stage: review
status: in-progress
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-158-schedule-and-time-zones
---

# Review: DEV-158

## PR 1: stop or edit a scheduled message (#531)

`/code-review high 531`. 7 findings, all verified in the code.

+---+----------------+-----------+-------------------------------------------------------------------------------------+
| # | Finding        | Severity  | Disposition                                                                         |
+===+================+===========+=====================================================================================+
| 1 | A scheduled    | Important | Fixed: the worker claims it (`scheduled` to `sending`, one conditional update)      |
|   | message stays  |           | before sending; stop and edit change status only `WHERE status = 'scheduled'` and   |
|   | `scheduled`    |           | refuse otherwise. Tests: `announcement-status-guard`, `announcement-unschedule`     |
|   | while the      |           |                                                                                     |
|   | worker sends,  |           |                                                                                     |
|   | so Edit or     |           |                                                                                     |
|   | Stop mid-send  |           |                                                                                     |
|   | passes the     |           |                                                                                     |
|   | status check   |           |                                                                                     |
+---+----------------+-----------+-------------------------------------------------------------------------------------+
| 2 | Earlier        | Important | Fixed: votes are deleted and `approved_by` cleared on edit. Test: votes 0 after     |
|   | approval votes |           | unschedule                                                                          |
|   | survive Edit   |           |                                                                                     |
|   | and count      |           |                                                                                     |
|   | toward quorum  |           |                                                                                     |
|   | after          |           |                                                                                     |
|   | resubmitting   |           |                                                                                     |
+---+----------------+-----------+-------------------------------------------------------------------------------------+
| 3 | Database steps | Important | Fixed: database steps run in one transaction; queue removal is best effort and      |
|   | not in a       |           | logged; known refusal gives a plain message, anything else a generic 500            |
|   | transaction,   |           |                                                                                     |
|   | and a Redis    |           |                                                                                     |
|   | error after    |           |                                                                                     |
|   | them gives a   |           |                                                                                     |
|   | half-done      |           |                                                                                     |
|   | change and a   |           |                                                                                     |
|   | raw error      |           |                                                                                     |
+---+----------------+-----------+-------------------------------------------------------------------------------------+
| 4 | A send queued  | Important | Fixed: when the id lookup finds nothing, delayed live jobs are scanned for the      |
|   | before this    |           | announcement and removed. Test: old-style job removed                               |
|   | change has no  |           |                                                                                     |
|   | job id, so it  |           |                                                                                     |
|   | is not removed |           |                                                                                     |
|   | and a          |           |                                                                                     |
|   | re-approval    |           |                                                                                     |
|   | sends twice    |           |                                                                                     |
+---+----------------+-----------+-------------------------------------------------------------------------------------+
| 5 | A silent       | Nit       | Accepted: the failure is now logged, and the worker's claim makes a stale job       |
|   | `remove`       |           | harmless (it only sends a `scheduled` message once)                                 |
|   | failure can    |           |                                                                                     |
|   | let a          |           |                                                                                     |
|   | re-approval be |           |                                                                                     |
|   | deduplicated   |           |                                                                                     |
|   | against a      |           |                                                                                     |
|   | stale job      |           |                                                                                     |
+---+----------------+-----------+-------------------------------------------------------------------------------------+
| 6 | Header label   | Nit       | Fixed                                                                               |
|   | missed         |           |                                                                                     |
|   | `scheduled`    |           |                                                                                     |
|   | (keyed on      |           |                                                                                     |
|   | `approved`)    |           |                                                                                     |
+---+----------------+-----------+-------------------------------------------------------------------------------------+
| 7 | Raw            | Nit       | Fixed with finding 3                                                                |
|   | `String(err)`  |           |                                                                                     |
|   | shown to       |           |                                                                                     |
|   | people         |           |                                                                                     |
+---+----------------+-----------+-------------------------------------------------------------------------------------+

## PR 2: the picker and time zones (#532)

`/code-review high 532`. 8 findings, all verified in the code.

+---+--------------------------+-----------+---------------------------------------------------------------------------+
| # | Finding                  | Severity  | Disposition                                                               |
+===+==========================+===========+===========================================================================+
| 1 | Picker and legal-hold    | Important | Fixed: the clock is pinned in both test files                             |
|   | tests only pass in       |           |                                                                           |
|   | December 2026            |           |                                                                           |
+---+--------------------------+-----------+---------------------------------------------------------------------------+
| 2 | Changing the zone moved  | Important | Fixed: with a value set the zone only changes how it is shown; with       |
|   | a saved time (Edit, open |           | nothing set it decides how the day and time are read. Tests updated       |
|   | the zone list, the send  |           |                                                                           |
|   | time shifts)             |           |                                                                           |
+---+--------------------------+-----------+---------------------------------------------------------------------------+
| 3 | A past time is flagged   | Nit       | Fixed: the picker does not hand a past time over and says why (spec 11)   |
|   | but still handed to the  |           |                                                                           |
|   | form                     |           |                                                                           |
+---+--------------------------+-----------+---------------------------------------------------------------------------+
| 4 | Default send time        | Nit       | Fixed: now plus one hour, rounded up to the hour                          |
|   | rounded down, can sit    |           |                                                                           |
|   | close to now             |           |                                                                           |
+---+--------------------------+-----------+---------------------------------------------------------------------------+
| 5 | Reopening a draft whose  | Nit       | Fixed: the saved time is kept, so the picker flags it and Send now is not |
|   | saved time has passed    |           | the quiet default                                                         |
|   | silently dropped the     |           |                                                                           |
|   | schedule                 |           |                                                                           |
+---+--------------------------+-----------+---------------------------------------------------------------------------+
| 6 | The button's label hid   | Nit       | Fixed: the label names the field and its value                            |
|   | the chosen time from     |           |                                                                           |
|   | screen readers           |           |                                                                           |
+---+--------------------------+-----------+---------------------------------------------------------------------------+
| 7 | Clearing a time segment  | Nit       | Fixed: typed text is held until it parses; the default day comes from the |
|   | snapped back; default    |           | chosen zone                                                               |
|   | day came from the        |           |                                                                           |
|   | browser zone             |           |                                                                           |
+---+--------------------------+-----------+---------------------------------------------------------------------------+
| 8 | Disabled days used the   | Nit       | Fixed: the earliest day is computed in the chosen zone                    |
|   | browser's calendar day,  |           |                                                                           |
|   | not the zone's           |           |                                                                           |
+---+--------------------------+-----------+---------------------------------------------------------------------------+
