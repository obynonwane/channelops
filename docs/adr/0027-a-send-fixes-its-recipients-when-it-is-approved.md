# 0027. A send fixes its recipients when it is approved, and the worker sends to exactly those

- Status: Accepted
- Date: 2026-12-20
- Issue: #411

## Context
When an announcement is approved, the api resolves its channels (`getChannelsBySpace(..., 'live')`), writes `delivery_log` rows, places credit holds and creates acknowledgement rows. The worker then ignores those rows: `processAnnouncement` re-reads the space's channels when the job runs and sends to all of them. For an immediate send the two lists match. For a scheduled send a channel added or removed in between is sent to, but was not counted, held for or tracked. Audiences (DEV-114) let a person choose recipients, so the chosen set must be the one that is sent to.

## Decision
The set of channels an announcement goes to is decided once, at approval, and stored as its `delivery_log` rows. The worker sends to the channels of those rows (still filtered by `env` and by a channel that has not been removed) and never widens the set. Changing an audience after approval does not change a scheduled send. Reminders do the same with `reminder_targets`, which already work this way.

## Alternatives considered
- **Re-resolve audiences at send time.** A channel added to an audience after scheduling would receive the message, but credit holds, acknowledgement rows and the confirm step's count would no longer match who is sent to.
- **Filter in both api and worker with the same query.** Two copies of the rule, and the worker keeps its own schema copy, so they drift.

## Consequences
One list drives credits, tracking and delivery, so what the confirm step shows is what is sent. A scheduled send ignores channels added later; the person re-schedules to include them. The worker reads `delivery_log` instead of space assignments, so a send with no rows sends nothing, and the api must write the rows for every path that enqueues a send (the draft creators in the worker, such as `autopilot-draft`, go through the same approval).
