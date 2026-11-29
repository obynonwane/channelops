# 0001. Host on AWS, not Oracle Always Free

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 1)

## Context
Oracle's free tier asks for a credit card at sign-up, and the team did not want to give card details to a new provider. The team already had an AWS account, so AWS needed no new sign-up and no new card details. The objection was to opening a new account, not to paying for the server (see the trade-off below).

## Decision
run on one AWS EC2 server instead of Oracle Cloud Always Free, which the original proposal assumed.

## Consequences
it costs money. About 0.50 USD a day while running (server about 8 USD a month, public IP about 3.65 USD, disk about 3 USD), so the demo is destroyed after each run. The proposal's "no cloud charge" no longer holds.

## Later changes
the Oracle wording in the backlog was replaced with the AWS equivalent on 2026-11-27. The Oracle-only host firewall tasks were removed from the Ansible role on 2026-11-28 (DEV-053), so the playbook no longer supports Oracle images.
