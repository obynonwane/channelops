---
stage: review
status: closed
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
| 1 | `deploy/terraform-ses/main.tf`            | Trivy reports    | Important | **accept**: owner chose exceptions;   |
|   |                                           | AWS-0095 on the  |           | both entries added to                 |
|   |                                           | two topics (no   |           | `.trivyignore.yaml` with reason,      |
|   |                                           | encryption) and  |           | owner and expiry 2027-06-30 (SES      |
|   |                                           | AWS-0132 on the  |           | cannot publish to a topic encrypted   |
|   |                                           | bucket (no       |           | with the AWS-managed key; bucket      |
|   |                                           | customer-managed |           | copy expires in two days)             |
|   |                                           | key); the        |           |                                       |
|   |                                           | `trivy` check    |           |                                       |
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
