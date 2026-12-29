---
stage: review
status: open
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-29
---

# Review: Terraform for the SES resources

One section per pull request, appended in order. Disposition: **fix**, **accept** (reason given), **later** (issue named).

## PR #784: the SES topics, bucket and receipt rule in Terraform (2026-12-29)

`/code-review high 784`

+---+-------------------------------------------+------------------+-----------+---------------------------------------+
| # | Where                                     | Finding          | Severity  | Disposition                           |
+===+===========================================+==================+===========+=======================================+
| 1 | `deploy/terraform-ses/main.tf`            | Trivy reports    | Important | **open**: owner decision. Either      |
|   |                                           | AWS-0095 on the  |           | accept both in `.trivyignore.yaml`    |
|   |                                           | two topics (no   |           | with a reason, owner and expiry (SES  |
|   |                                           | encryption) and  |           | cannot publish to a topic encrypted   |
|   |                                           | AWS-0132 on the  |           | with the AWS-managed key; the bucket  |
|   |                                           | bucket (no       |           | copy expires in two days), or add     |
|   |                                           | customer-managed |           | customer-managed keys whose policy    |
|   |                                           | key); the        |           | allows SES. Not decided by the        |
|   |                                           | `trivy` check    |           | assistant                             |
|   |                                           | fails            |           |                                       |
+---+-------------------------------------------+------------------+-----------+---------------------------------------+
| 2 | `deploy/ses/README.md`                    | No way forward   | Nit       | **fix**: `manage_rule_set` variable;  |
|   |                                           | when the account |           | the README gives the by-hand path for |
|   |                                           | already has an   |           | the rule                              |
|   |                                           | active receipt   |           |                                       |
|   |                                           | rule set         |           |                                       |
+---+-------------------------------------------+------------------+-----------+---------------------------------------+
| 3 | `deploy/terraform-ses/variables.tf`       | The `region`     | Nit       | **fix**: description reworded         |
|   |                                           | description said |           |                                       |
|   |                                           | the policies     |           |                                       |
|   |                                           | assume           |           |                                       |
|   |                                           | us-east-1, which |           |                                       |
|   |                                           | the code         |           |                                       |
|   |                                           | contradicts      |           |                                       |
+---+-------------------------------------------+------------------+-----------+---------------------------------------+
| 4 | `deploy/ses/README.md`                    | Step labels      | Nit       | **fix**: steps are named, and the     |
|   |                                           | collided with    |           | README says a manual setup stays      |
|   |                                           | the real section |           | manual without `terraform import`     |
|   |                                           | numbers; no word |           |                                       |
|   |                                           | on moving a      |           |                                       |
|   |                                           | manual setup     |           |                                       |
|   |                                           | into Terraform   |           |                                       |
+---+-------------------------------------------+------------------+-----------+---------------------------------------+
| 5 | `docs/work/DEV-182-ses-terraform/plan.md` | Plan still       | Nit       | **fix**: plan `done`, this file added |
|   |                                           | `in-progress`;   |           |                                       |
|   |                                           | no `review.md`   |           |                                       |
+---+-------------------------------------------+------------------+-----------+---------------------------------------+
