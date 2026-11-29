# 0002. Region: Mumbai (`ap-south-1`)

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 2)

## Context
it is the cheapest region for this server type, and it is enabled by default in every account.

## Decision
`ap-south-1`.

## Consequences
The Supabase database is in Paris (`eu-west-3`). Measured on 2026-11-28: the readiness check (which checks the database, migrations and Redis) takes about 228 ms against 2 ms for a plain health check. That is an upper bound on the cost of a few queries, not a per-query figure, so a single `SELECT 1` is still to be measured. Pages that run several queries in a row feel slower. Moving the server to `eu-west-3` costs about 5 USD a month more and removes the gap.
