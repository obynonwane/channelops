# Plan, owners and risks

Backlog item: DEV-007. A short, factual page: who owns what, how far each milestone got, and the risk register. It serves
learning goal 2 (planning and running a project).

**Contents:** [Owners and reviewers](#owners-and-reviewers) · [Milestones](#milestones) · [Review cadence](#review-cadence) · [Risk register](#risk-register)

---

## Owners and reviewers

- **Owner:** the repository owner owns every backlog issue and is the only person who merges. The project had one developer, so
  owners and reviewers were not assigned issue by issue.
- **Reviewer:** every pull request gets an AI-assisted `/code-review` (an automated check, **not** a human peer review). Its findings
  and what was done with each are recorded on the pull request. No second human reviewed the code.
- **AI assistance:** an AI coding assistant (Claude Code) wrote and ran most of the code, scripts, tests and documents under the owner's
  direction. See section 10 of the report for the disclosure.

## Milestones

Milestone dates were **not agreed in advance**: the plan was driven by the course deadline, and the dates below are what actually
happened. The backlog was created on 2026-11-12 and the work described here ran from 2026-11-23 to 2026-11-28.

| Milestone | Issues closed / open (2026-11-28) | First and last closed |
| --------- | ---------------------------------- | --------------------- |
| M1 Ready to build | 4 / 4 | 2026-11-23 to 2026-11-28 |
| M2 Build and provision | 15 / 12 | 2026-11-26 to 2026-11-28 |
| M3 Release and observe | 6 / 13 | 2026-11-27 to 2026-11-28 |
| M4 Evaluate and hand over | 1 / 7 | 2026-11-28 |

Open items in M2 and M3 are mostly the parts that were deliberately not built (automated deployment, rollback, the monitoring
stack); the report lists them.

## Review cadence

*To be confirmed by the owner.* What was actually done: every change is a branch and a pull request, checked by CI and reviewed
before it is merged; the board is reviewed at the end of each working session, with a limit of five items In Progress and
"Done" only when every acceptance criterion is ticked (see `CONTRIBUTING.md`).

## Risk register

| Risk | Mitigation | Status and outcome |
| ---- | ---------- | ------------------ |
| Cloud capacity | A zone setting with a fallback zone and a fallback region | **Happened** on 2026-11-27: no capacity for the server type in zone a. Fixed in 30 s with the fallback; found through the audit log |
| Credential exposure | Encrypted vault, one secrets file per service, secret scanning in CI and in the pull request scan | The scanner flagged a password-shaped string in the CI config; removed before merge. No secret has been committed |
| Arm support | Multi-architecture images, an Arm server, builds for both CPU types | No problem on the server; arm64 builds are slow when web and admin rebuild |
| Single-VM failure | A fast, tested rebuild; recovery tested | A stopped service recovers in 12 s with the right command. The server itself is a single point of failure by design |
| Time lost to waiting and mistakes | A 1-minute DNS TTL, preflight checks, a runbook | **Happened** in trial 1 (about 70 minutes of DNS wait, about 30 minutes of setup mistakes); reduced from trial 2 |
| Cost | Destroy after every run, termination protection, a documented daily cost | About 0.50 USD a day while running. The Terraform budget alert is **not yet configured** (DEV-045) |
| Certificate limit | Count certificates; an HTTP-only fallback | Five identical certificates a week; the limit is now used up until about 2026-12-03, so rebuilds before then use the fallback |
