# 0011. Trivy policy: fix first, exceptions expire

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 11)

## Context
blocking everything blindly gets ignored. The first scan found four critical remote-code-execution advisories in the admin app, which were fixed by upgrading, not ignored.

## Decision
the scan blocks on any CRITICAL or HIGH finding that has a fix, and on any secret. An accepted finding goes in `.trivyignore.yaml` with a reason, an owner and an expiry date.

## Consequences
one exception exists (the server's outbound traffic is open on purpose, because it must reach GitHub, Let's Encrypt, Supabase and Redis). It expires on 2026-12-31 and must be reviewed (DEV-056), or every release is blocked after that date.
