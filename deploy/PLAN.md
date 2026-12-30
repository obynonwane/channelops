# Plan, owners and risks

Backlog item: DEV-007. A short, factual page: who owns what, how far each milestone got, and the risk register. It serves
learning goal 2 (planning and running a project).

**Contents:** [Owners and reviewers](#owners-and-reviewers) · [Milestones](#milestones) · [Review cadence](#review-cadence) · [Risk register](#risk-register)

---

## Owners and reviewers

- **Owner:** the repository owner owns every backlog issue and is the only person who approves and tags releases; pull requests are merged by the owner or, once the checks pass, by the assistant (ADR 0023). The project had one developer, so
  owners and reviewers were not assigned issue by issue.
- **Reviewer:** every pull request gets an AI-assisted `/code-review` (an automated check, **not** a human peer review). Its findings
  and what was done with each are recorded on the pull request. No second human reviewed the code.
- **AI assistance:** an AI coding assistant (Claude Code) wrote and ran most of the code, scripts, tests and documents under the owner's
  direction. See section 10 of the report for the disclosure.

## Milestones

Milestone dates were **not agreed in advance**: the plan was driven by the course deadline, and the dates below are what actually
happened. The backlog was created on 2026-11-12 and the work described here ran from 2026-11-23 to 2026-11-28.

+---------------------------+--------+------+--------------+-------------+
| Milestone                 | Closed | Open | First closed | Last closed |
+===========================+========+======+==============+=============+
| M1 Ready to build         | 4      | 4    | 2026-11-23   | 2026-11-28  |
+---------------------------+--------+------+--------------+-------------+
| M2 Build and provision    | 15     | 12   | 2026-11-26   | 2026-11-28  |
+---------------------------+--------+------+--------------+-------------+
| M3 Release and observe    | 6      | 13   | 2026-11-27   | 2026-11-28  |
+---------------------------+--------+------+--------------+-------------+
| M4 Evaluate and hand over | 1      | 7    | 2026-11-28   | 2026-11-28  |
+---------------------------+--------+------+--------------+-------------+

Counts are a snapshot taken on 2026-11-28 from this repository's milestones (`gh api repos/<this repo>/milestones`) and will drift. The issues were moved here from the separate backlog repository on 2026-11-28.
The four open M1 items are DEV-003, 004, 007 and 008: each is mostly done and was moved back to Todo with a note of what remains.
Open items in M2 and M3 are mostly the parts that were deliberately not built (automated deployment, rollback, the monitoring
stack); the report lists them.

## Review cadence

As practised: every change is a branch and a pull request, checked by CI and reviewed
before it is merged; the board is reviewed at the end of each working session, with a limit of five items In Progress and
"Done" only when every acceptance criterion is ticked (see `CONTRIBUTING.md`).

## Risk register

+----------------+--------------------------------------------+--------------------------------------------------------+
| Risk           | Mitigation                                 | Status and outcome                                     |
+================+============================================+========================================================+
| Cloud capacity | A zone setting with a fallback zone and a  | **Happened** on 2026-11-27: no capacity for the server |
|                | fallback region                            | type in zone a. Fixed in 30 s with the fallback; found |
|                |                                            | through the audit log                                  |
+----------------+--------------------------------------------+--------------------------------------------------------+
| Credential     | Encrypted vault, one secrets file per      | The scanner flagged a password-shaped string in the CI |
| exposure       | service, secret scanning in CI and in the  | config; removed before merge. No secret has been       |
|                | pull request scan                          | committed                                              |
+----------------+--------------------------------------------+--------------------------------------------------------+
| Arm support    | Multi-architecture images, an Arm server,  | No problem on the server; arm64 builds are slow when   |
|                | builds for both CPU types                  | web and admin rebuild. Fixed 2026-12-01: the           |
|                |                                            | Dockerfiles compile and install on the runner's own    |
|                |                                            | CPU and only copy files into the Arm image, so no Arm  |
|                |                                            | code runs during the build                             |
+----------------+--------------------------------------------+--------------------------------------------------------+
| Single-VM      | A fast, tested rebuild; recovery tested    | A stopped service recovers in 12 s with the right      |
| failure        |                                            | command. The server itself is a single point of        |
|                |                                            | failure by design                                      |
+----------------+--------------------------------------------+--------------------------------------------------------+
| Time lost to   | A 1-minute DNS TTL, preflight checks, a    | **Happened** in trial 1 (about 70 minutes of DNS wait, |
| waiting and    | runbook                                    | about 30 minutes of setup mistakes); reduced from      |
| mistakes       |                                            | trial 2                                                |
+----------------+--------------------------------------------+--------------------------------------------------------+
| Cost           | Destroy after every run, termination       | About 0.50 USD a day while running. An optional        |
|                | protection, a documented daily cost (see   | Terraform budget alert exists but `budget_alert_email` |
|                | "Cost and sizing" in REFERENCE.md)         | is not set, **by the owner's decision (2026-11-28)**,  |
|                |                                            | so nothing alerts on spending; the control is          |
|                |                                            | destroying after every run (DEV-045 closed as not      |
|                |                                            | planned)                                               |
+----------------+--------------------------------------------+--------------------------------------------------------+
| Data loss or a | The README advises a backup before the     | Has not happened. No restore test has been run         |
| failed         | first deploy against a database (a         | (DEV-039), and the Supabase plan's backup features     |
| migration on   | `pg_dump` works on any plan); migrations   | were not checked: **that check was declined by the     |
| the only       | run before any container is replaced and   | owner (2026-11-28) and the risk accepted**             |
| database copy  | each has a DOWN. Checking the plan's own   |                                                        |
|                | backup features and a restore test are not |                                                        |
|                | required                                   |                                                        |
+----------------+--------------------------------------------+--------------------------------------------------------+
| Docker socket  | None beyond the `:ro` mount, which does    | **Accepted** (2026-11-28 design): whoever takes over   |
| access for the | not limit the Docker API; a read-only      | the Alloy container can start containers on the host,  |
| log collector  | socket proxy would remove it               | which is root on the server. The server holds no       |
| (Alloy)        |                                            | customer data of its own (the database is hosted)      |
+----------------+--------------------------------------------+--------------------------------------------------------+
| Certificate    | Count certificates; an HTTP-only fallback  | Five identical certificates a week; the limit is now   |
| limit          |                                            | used up until about 2026-12-03, so rebuilds before     |
|                |                                            | then use the fallback                                  |
+----------------+--------------------------------------------+--------------------------------------------------------+
