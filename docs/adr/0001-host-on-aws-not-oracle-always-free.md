# 0001. Host on AWS, not Oracle Always Free

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 1)

## Context
Oracle's free tier asks for a credit card at sign-up, and the team did not want to give card details to a new provider. The team already had an AWS account, so AWS needed no new sign-up and no new card details. The objection was to opening a new account, not to paying for the server (see Consequences below).

## Decision
Run on one AWS EC2 server instead of Oracle Cloud Always Free, which the original proposal assumed.

## Consequences
It costs money. About 0.50 USD a day while running (server about 8 USD a month, public IP about 3.65 USD, disk about 3 USD), so the demo is destroyed after each run. The proposal's "no cloud charge" no longer holds.

## Later changes
The Oracle wording in the backlog was replaced with the AWS equivalent on 2026-11-27. The Oracle-only host firewall tasks were removed from the Ansible role on 2026-11-28 (DEV-053), so the playbook no longer supports Oracle images.
- 2026-12-17 (issue #71): **What stays the same.** The application, the evaluation method and the delivery chain do not depend on the host: one Ubuntu server, Docker Compose, release images in GHCR pulled by digest (ADR 0007), GitHub Actions for the checks and the publish (ADR 0010), Terraform for the server, Ansible for its preparation and Compose for the services (ADR 0003), and Supabase for the database (ADR 0005). Only the provider changed: Terraform provisions an EC2 instance instead of an Oracle instance. **Approval.** The change was reported as approved by the team on 2026-11-27, and the approval is recorded in `deploy/EVALUATION.md` (pull request #5). The form of the confirmation (email or message) is not recorded in the repository.
