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

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | Raising the limit or deadline on edit did not bring back a recipient the worker had stopped (`onConflictDoNothing`) | Important | Fixed: `restartStoppedTargets` sets stopped recipients back to pending when the new limit is above their count or the new deadline is ahead, and for recipients chosen again. Test: limit raised from 3 to 10 |
| 2 | Edit made separate writes with no transaction, and a failed queue add could leave an active reminder with no job that a retry never healed | Important | Fixed: config and recipient changes run in one transaction; the queue step runs last and adds the job for every active reminder (a no-op when it exists), so a retry heals it |
| 3 | `attachmentUrls` accepted any scheme or host, and the worker fetches each one every round | Important | Fixed for reminders: only addresses `assertAllowedUrl` allows (no private or internal IP addresses). The same loose check exists for announcements and a host name that resolves to a private address is not caught by any validation; the worker fetch is the place to guard it. Filed as an issue, not widened here |
| 4 | Bullet and heading patterns matched across newlines, and fenced code was converted | Nit | Fixed: `[ \t]` in the patterns; fenced blocks are kept as code. Tests added |
| 5 | A PATCH with only `channelIds` or only `audienceIds` dropped the other half of the recipients | Nit | Fixed: both must be sent together (400 otherwise) |
| 6 | Resume re-created the job for an ended reminder, which could restart it | Nit | Fixed: pause and resume on an ended reminder answer 409. Test added |
| 7 | A past deadline was accepted and silently ended the reminder at the next round | Nit | Fixed: create and edit refuse a deadline that is not in the future |
