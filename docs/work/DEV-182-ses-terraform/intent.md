---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-29
branch: feat/dev-182-ses-terraform
adr: none
implements: [0039, 0040]
external_refs: ['#783', 'DEV-182']
---

# Intent: Terraform for the SES resources

## Problem
Amazon SES needs three kinds of AWS resource beside the sending domain: two SNS topics that carry bounce, complaint and received-mail
events to the api, a private bucket that holds received mail for two days, and a receipt rule that stores and announces it.
`deploy/ses/README.md` sections 3 to 5 create them with about twenty hand-typed commands. A typo, a skipped step or a second
person repeating them leaves the account in a state nobody can read back, and nothing records what exists. The owner feels it.

## Proposed outcome
- One `terraform apply` creates the two topics (with their policy), the received-mail bucket (private, encrypted, public access
  blocked, two-day lifecycle, bucket policy) and the receipt rule set and rule, and makes the rule set active.
- Terraform prints the two topic ARNs and the bucket name, the values `deploy/ansible/group_vars/all/main.yml` needs.
- The resources live in their own folder and state, so changing or rebuilding the server never plans a change to them.
- `deploy/ses/README.md` sections 3 to 5 point to the Terraform route; the commands stay only if they are still the fallback.

## Affected users and systems
- Users: the owner, who applies it.
- Systems: `deploy/terraform-ses/` (new), `deploy/ses/` JSON files (topic policy, bucket policy, lifecycle, receipt rule are the source for
  the resources), `deploy/ses/README.md`, the `deploy` CI checks if any validate Terraform. No app code, no migration.
- Governing ADRs: 0039 (SES provider, topics, bucket, receipt rule), 0040 (scoped access key for the containers), 0001 (Terraform
  makes the server, Ansible sets it up).

## Constraints
- Terraform is already the locked tool for AWS (ADR 0001). The state of this stack is separate from the server's.
- Applying is the owner's. No secret enters Terraform code or state: the container access key stays out, and is still made by hand.
- The `channelops-messaging` IAM user and policy stay hand-made. The SNS subscriptions stay a manual step after the release,
  because they stay pending until the api runs the new code.
- The resource names stay `channelops-ses-events`, `channelops-ses-inbound` and `channelops-ses-inbound-<account id>`: the Ansible
  settings and tests use them.
- The region is us-east-1, where the sending identity and the receipt rule are.

## Open questions
- [ ] Which identity runs `terraform apply`, and does it have rights over SNS, S3 and SES receipt rules? Owner: owner.
- [ ] Where does this stack keep its state: the same remote bucket as the server stack under another key, or its own? Owner: owner.
- [ ] A receipt rule set is one per account and region: does the account already have an active one? Owner: owner.

## Acceptance
- `terraform validate` and `terraform plan` on an empty account show exactly the resources above and nothing else.
- After an apply, the console shows the two topics, the bucket with the lifecycle and policy, and the `channelops` rule set active, and
  the README commands are no longer needed.
