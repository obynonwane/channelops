# 0010. Publishing waits for the CI checks

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 10)

## Context
before this, a failing test could not stop a release. This was shown working both ways: a planted failing test blocked a publish, and a clean push published.

## Decision
The publish workflow runs the `ci` checks first and builds images only if they pass. There is no switch to skip them.

## Consequences
A flaky check delays a release until the failed jobs are re-run. For an urgent release blocked by a new advisory, the route is a reviewed, time-boxed exception (see decision 11), not a skip. GitHub cannot block merges on a red check on a private repository on the free plan, so the rule against merging red is by agreement.
