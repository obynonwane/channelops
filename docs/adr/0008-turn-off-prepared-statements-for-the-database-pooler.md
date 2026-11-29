# 0008. Turn off prepared statements for the database pooler

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 8)

## Context
Supabase's transaction pooler stalls with named prepared statements when queries run at the same time. This was reproduced and fixed before the first deploy.

## Decision
`prepare: false` on the database clients in the api and worker.

## Consequences
a small loss of query efficiency.
