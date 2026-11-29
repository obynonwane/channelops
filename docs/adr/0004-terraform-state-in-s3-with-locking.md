# 0004. Terraform state in S3 with locking

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 4)

## Context
state held only on a laptop is lost with the laptop, and two runs at once could corrupt it. This replaces the Oracle Resource Manager plan in the proposal.

## Decision
keep Terraform's state in a private, versioned, encrypted S3 bucket with native locking (`use_lockfile`), created by hand once.

## Consequences
the bucket is created outside Terraform, so `terraform destroy` does not remove it. It must be deleted by hand at the very end (see "Final clean-up" in the README).
