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

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | A scheduled message stays `scheduled` while the worker sends, so Edit or Stop mid-send passes the status check | Important | Fixed: the worker claims it (`scheduled` to `sending`, one conditional update) before sending; stop and edit change status only `WHERE status = 'scheduled'` and refuse otherwise. Tests: `announcement-status-guard`, `announcement-unschedule` |
| 2 | Earlier approval votes survive Edit and count toward quorum after resubmitting | Important | Fixed: votes are deleted and `approved_by` cleared on edit. Test: votes 0 after unschedule |
| 3 | Database steps not in a transaction, and a Redis error after them gives a half-done change and a raw error | Important | Fixed: database steps run in one transaction; queue removal is best effort and logged; known refusal gives a plain message, anything else a generic 500 |
| 4 | A send queued before this change has no job id, so it is not removed and a re-approval sends twice | Important | Fixed: when the id lookup finds nothing, delayed live jobs are scanned for the announcement and removed. Test: old-style job removed |
| 5 | A silent `remove` failure can let a re-approval be deduplicated against a stale job | Nit | Accepted: the failure is now logged, and the worker's claim makes a stale job harmless (it only sends a `scheduled` message once) |
| 6 | Header label missed `scheduled` (keyed on `approved`) | Nit | Fixed |
| 7 | Raw `String(err)` shown to people | Nit | Fixed with finding 3 |

## PR 2: the picker and time zones (#532)

`/code-review high 532`. 8 findings, all verified in the code.

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | Picker and legal-hold tests only pass in December 2026 | Important | Fixed: the clock is pinned in both test files |
| 2 | Changing the zone moved a saved time (Edit, open the zone list, the send time shifts) | Important | Fixed: with a value set the zone only changes how it is shown; with nothing set it decides how the day and time are read. Tests updated |
| 3 | A past time is flagged but still handed to the form | Nit | Fixed: the picker does not hand a past time over and says why (spec 11) |
| 4 | Default send time rounded down, can sit close to now | Nit | Fixed: now plus one hour, rounded up to the hour |
| 5 | Reopening a draft whose saved time has passed silently dropped the schedule | Nit | Fixed: the saved time is kept, so the picker flags it and Send now is not the quiet default |
| 6 | The button's label hid the chosen time from screen readers | Nit | Fixed: the label names the field and its value |
| 7 | Clearing a time segment snapped back; default day came from the browser zone | Nit | Fixed: typed text is held until it parses; the default day comes from the chosen zone |
| 8 | Disabled days used the browser's calendar day, not the zone's | Nit | Fixed: the earliest day is computed in the chosen zone |
