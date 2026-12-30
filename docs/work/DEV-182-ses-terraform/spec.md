---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-29
---

# Spec: Terraform for the SES resources

A new Terraform folder, `deploy/terraform-ses/`, with its own state, creates the two SNS topics, the received-mail bucket and the
receipt rule from `deploy/ses/README.md` sections 3 to 5. It reads the existing policy files in `deploy/ses/` so there is one source
for each policy. It prints the values `main.yml` needs. The owner applies it; nothing here changes app code, a migration or the server.

## Requirements
1. `deploy/terraform-ses/` holds its own Terraform root: its own provider block (region `us-east-1`), its own `backend "s3" {}`
   (partial configuration, a `backend.hcl.example` with the state key `channelops/ses/terraform.tfstate`), its own variables and outputs.
   It shares no state and no resource with `deploy/terraform/`.
2. Two SNS topics, `channelops-ses-events` and `channelops-ses-inbound`, each with the policy from `deploy/ses/topic-policy.json`
   (SES may publish, limited to this account and region) set through `aws_sns_topic_policy`.
3. A private bucket named `channelops-ses-inbound-<account id>`: all four public-access blocks on, default encryption AES256, a lifecycle
   rule that expires objects under `inbound/` after 2 days and aborts incomplete uploads after 1 day, and the policy from
   `deploy/ses/bucket-policy.json` (SES may put objects under `inbound/`, limited to this account and region).
4. A receipt rule set `channelops` and a rule `channelops-replies` (enabled, scan enabled, TLS optional) whose action stores the message in
   the bucket under `inbound/` and announces it on the inbound topic, with no recipient list (it applies to any domain whose MX points
   at SES in this account, as the README says). The rule set is made the active one.
5. The topic policy and bucket policy are read from the JSON files in `deploy/ses/` and have their placeholders replaced by Terraform
   (`replace(file(...))`), so a policy edit is made once.
6. Outputs: `events_topic_arn`, `inbound_topic_arn`, `inbound_bucket`, and `ses_sns_topic_arns` (the two ARNs joined with a comma, the
   exact value `ses_sns_topic_arns` in `main.yml` takes).
7. The two topics, the bucket and the rule set carry `prevent_destroy`, so a plan that would remove one fails until the owner removes
   the guard on purpose. A destroyed topic would orphan the subscriptions and the ARNs in `main.yml`.
8. No secret appears in the code, the variables, the outputs or the state. No IAM user, access key, subscription, sending identity or
   DNS record is managed here.
9. `terraform fmt -check` and `terraform validate` pass (the latter with `init -backend=false`). The result is recorded in the PR.
10. `deploy/ses/README.md` sections 3 to 5 gain a Terraform route first, with the commands to run and the one-time check for an existing
    active receipt rule set; the CLI commands stay as the manual route. `deploy/README.md` links to the new folder.

## Design
Files in `deploy/terraform-ses/`:

+-----------------------+----------------------------------------------------------------------------------------------+
| File                  | Holds                                                                                        |
+=======================+==============================================================================================+
| `versions.tf`         | Terraform and AWS provider versions (same constraints as `deploy/terraform`), the empty      |
|                       | `backend "s3" {}`, the provider                                                              |
+-----------------------+----------------------------------------------------------------------------------------------+
| `variables.tf`        | `region` (default `us-east-1`), `aws_profile` (default empty: use the default credential     |
|                       | chain), `rule_set_name` (default `channelops`)                                               |
+-----------------------+----------------------------------------------------------------------------------------------+
| `main.tf`             | `aws_caller_identity`, the topics, topic policies, bucket and its four sub-resources, the    |
|                       | receipt rule set, rule and active-set resources                                              |
+-----------------------+----------------------------------------------------------------------------------------------+
| `outputs.tf`          | the four outputs above                                                                       |
+-----------------------+----------------------------------------------------------------------------------------------+
| `backend.hcl.example` | the state bucket and the key `channelops/ses/terraform.tfstate`, with the state bucket's     |
|                       | region                                                                                       |
+-----------------------+----------------------------------------------------------------------------------------------+

Order of creation that matters: the bucket policy and the topic policy exist before the receipt rule (`depends_on`), because SES checks
that it may write to the bucket and publish to the topic when the rule is saved.

The provider region is `us-east-1` and is independent of the server stack's region (`deploy/terraform` uses another region for the
state bucket). The state bucket may be the same bucket the server stack uses, under a different key.

### Data
None. No table, no migration.

### Interfaces
- Environment variables: none new for the apps. `ses_*` values in `main.yml` take the new outputs.
- Terraform variables as in the table above; `terraform.tfvars.example` shows them.

### Role and route matrix
Not applicable: no route, no role.

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | pass   | The PRD describes email replies and SES only in terms of what they do; this changes how    |
| with           |        | the AWS side is created                                                                    |
| SAAS_PRD.md    |        |                                                                                            |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | pass   | ADR 0001 makes Terraform the tool for AWS; ADR 0039 names the topics, bucket and rule; ADR |
| and accepted   |        | 0040 is unchanged. A separate state folder is a layout choice inside ADR 0001, not a new   |
| ADRs not       |        | decision                                                                                   |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | n/a    | No product surface                                                                         |
| product rules  |        |                                                                                            |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | n/a    | No app code                                                                                |
| routes HTTP    |        |                                                                                            |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | n/a    | None                                                                                       |
| have a working |        |                                                                                            |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | n/a    | None                                                                                       |
| isolation: no  |        |                                                                                            |
| query can      |        |                                                                                            |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Access: a      | n/a    | None                                                                                       |
| role-by-route  |        |                                                                                            |
| table names    |        |                                                                                            |
| the role every |        |                                                                                            |
| changing route |        |                                                                                            |
| needs          |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | No secret, no new app variable. `backend.hcl` and `*.tfvars` are already ignored by        |
| out of code,   |        | `deploy/.gitignore` for any folder                                                         |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | n/a    | None                                                                                       |
| change: api    |        |                                                                                            |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | `deploy/ses/README.md` and `deploy/README.md` change in this unit. CLAUDE.md and the PRD   |
| deploy docs    |        | do not describe this                                                                       |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | no     |                                                                                            |
| or changed     |        |                                                                                            |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
- **One active receipt rule set per account and region.** `aws_ses_active_receipt_rule_set` replaces whatever is active. If the account
  already has one, an apply would switch to `channelops` and stop that set's rules. The README adds a check to run first
  (`aws ses describe-active-receipt-rule-set`); an empty answer means it is safe.
- **State lives outside the repo.** The first `terraform init` needs the state bucket from the server stack (or a new one) and a login
  that can read and write it. That is the owner's.
- **No plan has been run against AWS by the assistant.** Only `fmt` and `validate` run offline. The first `terraform plan` is the owner's,
  and its output should be read before `apply`.

## Open questions resolved
- Which identity runs `terraform apply`? -> The owner's AWS login. It needs rights to manage SNS topics, S3 buckets, and SES receipt
  rules, and to use the state bucket. The README lists these. `channelops-deploy` may already have them; the first plan shows any
  "access denied".
- Where is the state kept? -> In the same remote state bucket as the server stack, under the key `channelops/ses/terraform.tfstate`.
  The example file names it; the owner can point `backend.hcl` at another bucket.
- Does the account already have an active receipt rule set? -> Unknown to the assistant. The README check answers it before apply; see the
  flagged concern.

## Out of scope
- The IAM user and policy `channelops-messaging` and its access key, which stay hand-made.
- The SNS subscriptions to the api, which wait for the release, and the subscription retry policy.
- Sending identities, DKIM and DNS records, and SES account settings, including production access.
- A CI job for Terraform. `fmt` and `validate` run in this unit by hand; a CI check is a follow-up.
- SMS over AWS, which is separate backlog.
