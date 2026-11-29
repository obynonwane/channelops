# 0005. Supabase for the database, Redis as a container

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 5)

## Context
the application already uses Supabase, and moving data was out of scope. Redis only holds job queues.

## Decision
Keep Supabase as the database, and run Redis as a container on the same server.

## Consequences
Redis data does not survive a destroy, and migrations run against a database outside our control, so a Supabase backup is recommended before the first deploy.
