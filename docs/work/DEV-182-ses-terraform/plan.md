---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-29
branch: feat/dev-182-ses-terraform
---

# Plan: Terraform for the SES resources

This adds a new Terraform folder that creates the two SNS topics, the received-mail bucket and the receipt rule for SES, so the owner runs
one plan and one apply instead of about twenty commands. It reuses the policy files already in `deploy/ses/`, so each policy has one
source. It ships as one pull request: the code, the README route and the work notes. The assistant checks it offline with `fmt` and
`validate` only; the first real plan against AWS is the owner's.

## Execution detail

### Files that change
- `deploy/terraform-ses/versions.tf` (new): Terraform and AWS provider constraints, empty `backend "s3" {}`, provider with `region` and optional `profile`.
- `deploy/terraform-ses/variables.tf` (new): `region`, `aws_profile`, `rule_set_name`.
- `deploy/terraform-ses/main.tf` (new): caller identity, two topics and their policies, bucket with public-access block, encryption, lifecycle and policy, receipt rule set, rule and active-set, `prevent_destroy` guards.
- `deploy/terraform-ses/outputs.tf` (new): the two ARNs, the bucket name and the joined `ses_sns_topic_arns`.
- `deploy/terraform-ses/backend.hcl.example` (new): state key `channelops/ses/terraform.tfstate`.
- `deploy/terraform-ses/terraform.tfvars.example` (new): the three variables.
- `deploy/terraform-ses/.terraform.lock.hcl` (new): the provider lock file, committed, as `deploy/.gitignore` allows.
- `deploy/ses/README.md` (modified): Terraform route first in sections 3 to 5, the active-rule-set check, the CLI route kept as manual.
- `deploy/README.md` (modified): one link to the new folder.
- `docs/work/DEV-182-ses-terraform/plan.md` (this file) and `review.md` (new, after the review).

### Order of work
1. Create the folder with `versions.tf`, `variables.tf` and `backend.hcl.example`. Verify: `cd deploy/terraform-ses && terraform init -backend=false` succeeds.
2. Write `main.tf`: topics and policies (policy text from `../ses/topic-policy.json` with placeholders replaced). Verify: `terraform validate`.
3. Add the bucket, its four sub-resources and the bucket policy (from `../ses/bucket-policy.json`). Verify: `terraform validate`; `terraform fmt -check`.
4. Add the receipt rule set, rule and active-set with `depends_on` on the bucket policy and the inbound topic policy, and the `prevent_destroy` guards. Verify: `terraform validate`.
5. Add `outputs.tf` and `terraform.tfvars.example`. Verify: `terraform validate`; `terraform fmt -check -recursive`.
6. Render the plan structure without credentials: `terraform validate` plus a check by reading `main.tf` against each numbered requirement in the spec (a table in the PR). Verify: every requirement 1 to 8 has a line in the table.
7. Update `deploy/ses/README.md` (Terraform route, the check for an existing active rule set, outputs to `main.yml`) and `deploy/README.md`. Verify: `grep` shows the new section; no `channelops-ses` user or policy name appears; the markdown tables follow the grid rule if any row is over 120 characters (`python3 tools/docs/grid-tables.py --check <file>` prints `tables: 0`).
8. Run `gitleaks detect --config .gitleaks.toml --log-opts=origin/main..HEAD`. Verify: no leaks.
9. Set plan status `in-progress` with the first code commit, `done` in the final commit; open the PR, run `/code-review`, record `review.md`.

### Pull requests
One PR, `feat/dev-182-ses-terraform` into `main`, carrying the intent, spec, plan, code and docs. Gated by CI and `/code-review`; the
apply is the owner's, after merge.

### Risks and mitigations
- An apply replaces an active receipt rule set the account already has -> the README check runs first; the spec flags it; the plan output shows the change before apply.
- A typo in a policy locks SES out of the topic or bucket -> policies come from the files already used by the CLI route; a plan shows them as text before apply.
- The state bucket or credentials are missing -> `init` fails early with a clear message; the README lists what the login needs.
- `prevent_destroy` blocks a wanted change -> the owner removes the guard on purpose in a later change; the spec says so.
- A provider version difference changes a resource argument -> the provider is pinned to the same range as the server stack, and the lock file is committed.

### Proof
- Offline: `terraform fmt -check -recursive`, `terraform init -backend=false` and `terraform validate` on `deploy/terraform-ses`, output pasted into the PR.
- Requirements 1 to 8: a table in the PR maps each to the lines in `main.tf`, `variables.tf`, `outputs.tf` that satisfy it.
- Manual, by the owner after merge: `terraform init -backend-config=backend.hcl`, `terraform plan` (expect the resources in the spec and nothing else), `terraform apply`, then compare the console and the outputs with `main.yml`.

## Deviations log
- 2026-12-29: `/code-review` found that the Terraform route had no way forward when the account already has an active receipt rule set. Added a `manage_rule_set` variable (default true, so requirement 4 holds by default): false skips the rule set, rule and activation, and the README tells the owner to add the rule to the existing set by hand. The plan with it false shows 9 resources to add instead of 12. Also corrected the `region` description and the README step labels, and the README now says a manual setup cannot be moved into Terraform without `terraform import`.
