---
stage: review
status: open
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
