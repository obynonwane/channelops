---
stage: review
status: closed
plan: ./plan.md
author: claude
created: 2027-01-01
---

# Review: Confirm a Discord announcement with a button

One section per pull request, appended in order. Disposition: **fix**, **accept**, **later**.

## PR #869: Confirm button on Discord announcements (2027-01-01)

Range reviewed: `main..feat/dev-186-discord-interactions` (migration, sender, dispatchers, Gateway answer).

### Important

- 1. `announcement.ts` / `channel-dispatch.ts`: the dispatchers' wiring of `requestAck` and `confirmToken` had no test. **fix**: d8f261c7
  added `channel-dispatch-discord-confirm.test.ts`. The bulk path in `announcement.ts` is the same two lines and has no test:
  **accept**, `processAnnouncement` is too large to arrange in a test; typecheck covers it.
- 2. `discord-confirm.ts`: a failed completion check was swallowed silently. **fix**: d8f261c7 logs it with no name or token. A retry
  path is **accept**: the same gap exists for the reaction path.
- 3. `discord-confirm.ts`: a press racing the ✅ reaction could re-stamp the time and emit `ack.completed` twice. **fix**: d8f261c7
  the update now returns the rows it changed and only a change counts as confirming.

### Nits

- 4. Status is not checked, so a late press on an expired request is stored: **accept**, recording it is harmless and the person
  did confirm.
- 5. The Discord answer had no timeout: **fix**: d8f261c7 2 second abort.
- 6. A press from a server not loaded yet got no reply: **fix**: d8f261c7 the person is asked to press again.
- 7. CLAUDE.md and RUNBOOK lagged the code: **fix**: d8f261c7 both updated in this PR; the PRD rows follow in PR 2.

### Process

- None. The ✅ reaction fix is logged in the plan's deviations.

## PR #870: Show who pressed Confirm on the announcement page (2027-01-01)

Range reviewed: `main..feat/dev-186-who-confirmed`.

### Important

- 1. `ack.ts`: one global newest-500 slice could leave a quiet channel with a count but no names. **fix**: a8b59530 ranks per channel
  in the query (ten each) and drops the global limit.

### Nits

- 2. `ack-people.ts` filtered per channel and read three queries with no shared snapshot. **fix**: a8b59530 groups once; the snapshot
  gap is **accept**, a press landing mid-request shows "and 1 other" for one refresh.
- 3. Worker role and row-level security. **accept**: the worker sets no organisation and connects as the database owner, as it
  does for `announcement_acks`; PR 1's real-database run confirmed it.
- 4. Unseen-Space and RLS isolation tests. **accept**: `/:id/acks` is already in `announcement-routes-unseen-space.test.ts`, and
  the table follows the `announcement_acks` policy.
- 5. Long Discord names overflow the row. **fix**: a8b59530 the line sits outside the bold span and wraps.

### Process

- None.
