# 0011. Trivy policy: fix first, exceptions expire

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 11)

## Context
blocking everything blindly gets ignored. The first scan found four critical remote-code-execution advisories in the admin app, which were fixed by upgrading, not ignored.

## Decision
The scan blocks on any CRITICAL or HIGH finding that has a fix, and on any secret. An accepted finding goes in `.trivyignore.yaml` with a reason, an owner and an expiry date.

## Consequences
One exception exists (the server's outbound traffic is open on purpose, because it must reach GitHub, Let's Encrypt, Supabase and Redis). It expires on 2026-12-31 and must be reviewed (DEV-056), or every release is blocked after that date.

## Later changes
- 2026-12-17: the AWS-0104 exception was reviewed before it expired and renewed to 2027-06-30. This replaces the 2026-12-31 date in Consequences. It is still justified: the server must reach GitHub, Let's Encrypt, Supabase, Redis, the package mirrors and, since the seat plan, the payment provider and the other services the api and worker call, none with fixed addresses. Limiting egress by port would still leave an open 0.0.0.0/0 rule, so it would not clear the finding. Inbound access stays restricted. Next review: before 2027-06-30 and before each release (issue #83).
