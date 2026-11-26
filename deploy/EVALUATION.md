# Evaluation log

This file holds the process data for learning goal 5 (learn from process data: measure deployment time and
failures, then reflect). It also indexes the evidence for the other four goals. All times are UTC.

The lecturer approved the deck's mapping of the project to the five learning goals **and the move from
Oracle Always Free to AWS** (reported by the team on 2026-11-27). **Add the date and form of that confirmation
here** (email or message): `TODO`.

Backlog items this file serves: DEV-008 (method and protocol), DEV-028 (manual baseline),
DEV-037 (failure and recovery), DEV-040 (clean rebuild), DEV-041 (comparison), DEV-043 (report and reflection).

**Contents:** [What we measure](#what-we-measure) · [Trial plan](#trial-plan-and-safe-failure-scenarios) · [Limitations](#limitations) · [Manual deployments](#results-manual-deployments) · [Pipeline data](#results-image-build-pipeline) · [Failure log](#failure-and-incident-log) · [Retrospective](#retrospective) · [Evidence index](#evidence-index)

The definitions and trial counts below are **proposed**. Agree them before the baseline run, then change
the word "proposed" to "agreed" with a date.

---

## What we measure

### Manual deployment (the baseline)

One trial is a full cycle: create the server, deploy the release, verify it. Record a timestamp at each point
(`date -u +%H:%M:%S` in the terminal is enough).

| Point | Event                                                |
| ----- | ---------------------------------------------------- |
| T0    | You type `yes` to `terraform apply`                  |
| T1    | `terraform apply` prints `Apply complete`            |
| T2    | `dig` shows the new IP for app, admin and api        |
| T3    | `ansible-playbook` starts (after the vault password) |
| T4    | Ansible prints the `PLAY RECAP`                      |
| T5    | The outside smoke script prints `SMOKE PASSED`       |

| Duration       | Calculation | What it shows                                      |
| -------------- | ----------- | -------------------------------------------------- |
| Infrastructure | T1 - T0     | Terraform speed                                    |
| DNS wait       | T2 - T1     | Human copy step plus propagation, the biggest wait |
| Configuration  | T4 - T3     | Ansible speed                                      |
| Verification   | T5 - T4     | Time to prove it works from outside                |
| **Total**      | T5 - T0     | The headline number                                |

Also record the **manual steps** needed in each trial. Today they are: copy the IP into Namecheap, edit
`inventory/hosts.ini`, and type the vault password.

### Automated deployment (later, DEV-029)

Start: the workflow is triggered. End: the workflow's smoke check passes. Compare against the manual total.

### Recovery

Start: a failure is injected or detected. End: the outside smoke script passes on the restored release.

---

## Trial plan and safe failure scenarios

**Trials (proposed): 3 manual trials**, with the last one being the recorded demo.
Let's Encrypt allows 5 certificates a week per hostname. The first deploy (2026-11-26) used one, and each cycle
uses one more, so 3 trials leave a margin of 1 until the week rolls over on 2026-12-03. Do not add extra
rehearsals without checking this.

**Safe failure scenarios (proposed), none of which touch the database:**

1. Stop one container (`docker compose stop api`), then recover with `docker compose up -d` and verify.
2. Deploy an image tag that does not exist. The deploy should fail before replacing anything, and the
   previous release should keep running.
3. Deploy a release that fails the smoke check, then roll back to the previous tag (needs DEV-031).

Record for each: what was done, what detected it, time to recover, and what a human had to do.

---

## Limitations

State these in the report. Do not generalise from a few trials.

- Very few trials, one region (`ap-south-1`), one person, one network.
- DNS propagation and the human copy step dominate the total, and they vary a lot.
- Image build times vary with the layer cache. A cached build can take under a minute, while the slowest web build took about 20 minutes.
- Durations in the pipeline table are wall-clock from run creation to last update. They include queueing and
  any re-runs, so they are approximate.
- The first deploy was done while troubleshooting and its timings were not recorded, so it is not a baseline.

---

## Results: manual deployments

| Trial          | Date       | Release | Infra | DNS wait | Config | Verify | Total | Outcome | Manual steps |
| -------------- | ---------- | ------- | ----- | -------- | ------ | ------ | ----- | ------- | ------------ |
| 0 (not a base) | 2026-11-26 | v0.1.0  | n/r   | n/r      | n/r    | n/r    | n/r   | Success | 3            |
| 1              |            |         |       |          |        |        |       |         |              |
| 2              |            |         |       |          |        |        |       |         |              |
| 3 (demo)       |            |         |       |          |        |        |       |         |              |

`n/r` means not recorded. Trial 0 facts: `terraform apply` created 13 resources (the instance took 17 s, the
Elastic IP 3 s), cloud-init finished at 14:15:25, Ansible ended with `ok=43 changed=27 failed=0`, and the
outside smoke check passed at about 15:45. The gap includes troubleshooting an intermittent SSH timeout, so it
says nothing about normal speed.

Notes per trial (what went wrong, what a human had to fix):

- Trial 1: `TODO`
- Trial 2: `TODO`
- Trial 3: `TODO`

---

## Results: image build pipeline

Source: GitHub Actions, workflow `docker` (`gh run list --workflow docker`). Four images, amd64 and arm64 each.

| Run         | Started (UTC)    | Trigger           | Branch or tag     | Result  | Wall time | Note                                                 |
| ----------- | ---------------- | ----------------- | ----------------- | ------- | --------- | ---------------------------------------------------- |
| 45194648939 | 2026-11-23 14:28 | push              | main              | failure | 5m12s     | First publish workflow. Cause not recorded           |
| 45196458513 | 2026-11-23 14:38 | push              | main              | success | 8m09s     | After the web build hang fix                         |
| 45203116694 | 2026-11-23 15:15 | push              | main              | success | 2m26s     | Warm cache                                           |
| 45223619672 | 2026-11-23 17:04 | push              | main              | success | 2m14s     | Warm cache                                           |
| 45225632712 | 2026-11-23 17:15 | workflow_dispatch | main              | success | 3m03s     | Manual run                                           |
| 45828811603 | 2026-11-26 13:24 | push              | main              | failure | 14m51s    | Web: Google Fonts timeout, then unparseable response |
| 45832497541 | 2026-11-26 13:47 | push              | main              | success | 20m38s    | First full multi-arch build after the font fix       |
| 45836387719 | 2026-11-26 14:10 | push              | v0.1.0            | success | 0m49s     | Release tag. Reused the cached layers                |
| 45894795647 | 2026-11-26 20:58 | push              | main              | success | 0m53s     | Deployment code only                                 |
| 45898043755 | 2026-11-26 21:25 | pull_request      | fix/failing-tests | success | 14m21s    | Web changed, so web rebuilt                          |
| 45899682249 | 2026-11-26 21:39 | pull_request      | fix/failing-tests | success | 12m16s    | Second commit on the PR                              |
| 45903402670 | 2026-11-26 22:13 | push              | main              | success | 0m48s     | PR 2 merged (docs only)                              |
| 45903436651 | 2026-11-26 22:13 | push              | main              | success | 10m46s    | PR 1 merged                                          |

What this shows so far: 2 of 13 runs failed (15%). The 2026-11-26 failure was the font download in the web build; the
cause of the 2026-11-23 failure was not recorded. Build time swings from under a minute to about 20 minutes depending on the cache. The PR check builds
images but runs no tests (DEV-024), so none of these runs could have blocked a failing test.

---

## Failure and incident log

One entry per incident, newest last. Add new ones as they happen, with the real time lost if you know it.
"Dates" are the day it happened. Exact times were not recorded.

1. **Pre-deployment QA found 6 bugs in the deployment code** (date not recorded)
   - Found by: static checks, nginx tested in Docker, a rollback simulation.
   - Causes: Ansible `validate` without `%s`; `smoke.sh` printed `000000`; `.env.previous` recorded the new
     release instead of the old; `no_log` hid smoke failures; the README referred to a missing section; the
     database pooler stalled with prepared statements.
   - Fix: each fixed before the first deploy (`prepare: false` in the api and worker clients).
   - Lesson: test the deployment code before paying for a server.
2. **Terraform state bucket name was wrong** (date not recorded)
   - Found by: the check returned 404 for `channelops-bi`.
   - Cause: a typo in the name, and an earlier "exists" echo was misleading.
   - Fix: corrected to `channelops-bucket-obi` and re-verified.
   - Lesson: check the thing itself, not an echo.
3. **Web image build failed in CI** (2026-11-26, run 45828811603)
   - Found by: the GitHub Actions run failed.
   - Cause: `next/font/google` timed out downloading fonts.
   - Fix: re-ran the job.
4. **Web image build failed again on the re-run** (2026-11-26, same run)
   - Cause: Google returned a response the font loader could not parse.
   - Fix: self-hosted the fonts (commit e1d0fb2). The next build passed.
   - Lesson: fix the cause after the second failure, not a third re-run. Builds should not depend on an
     outside service.
5. **`ansible-playbook` failed with `UNREACHABLE ... Operation timed out`** (2026-11-26)
   - Found by: the Ansible output, before any task ran.
   - Cause: intermittent SSH timeouts from the admin network. Suspected (a changing exit address), not proven.
   - Fix: retried, and it connected.
   - Lesson: one allowed IP is fragile on a shared network.
6. **A second `terraform apply` would have replaced the server** (2026-11-26)
   - Found by: `terraform plan` showed 1 to add, 1 to change, 1 to destroy.
   - Cause: `associate_public_ip_address` drift once the Elastic IP was attached.
   - Fix: `ignore_changes` in `main.tf`. The plan now reports no changes.
   - Lesson: always read the plan before applying, even for a "no-op" apply.
7. **Branding settings call returned the wrong response shape** (2026-11-26)
   - Found by: failing tests.
   - Cause: a public handler on the same path ran first and shadowed the organisation route.
   - Fix: moved the public route to `/api/public/branding` (PR 1), with a test on the route table.
   - Lesson: a mounting bug needs a test on the route table, not just on the handler.
8. **Local Docker went read-only mid-test** (2026-11-26)
   - Found by: Docker errors and a container that could not be removed.
   - Cause: a Docker Desktop filesystem fault on the machine.
   - Fix: restart Docker Desktop and remove the container.
   - Lesson: keep verification steps independent of a single local tool.
9. **A follow-up commit missed its pull request** (2026-11-27)
   - Found by: a warning when deleting the merged branch.
   - Cause: the commit was pushed after the PR had already merged, and the PR status was misread as having two
     commits.
   - Fix: cherry-picked into a new PR (PR 3).
   - Lesson: check the PR's commit list after every push.

Process data to keep adding: how long each incident took to notice and to fix, and whether a test would
have caught it.

---

## Retrospective

Complete after the recorded demo. Keep it short and specific.

- **What went well:** `TODO`
- **What cost the most time, and why:** `TODO`
- **What we would change in the process or the tooling:** `TODO`
- **What the numbers say, and what they cannot say (see Limitations):** `TODO`

---

## Evidence index

| Learning goal                       | Evidence in this repo and backlog                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| LG1 Software engineering discipline | Decision records (DEV-044), `CLAUDE.md` rules, tests, PR reviews (PR 1 review comment)                         |
| LG2 Planning and running projects   | The project board, `DEV-007` risks, cost in `deploy/REFERENCE.md`, budget alert (DEV-045)                      |
| LG3 Connected SDLC phases           | Issue to branch to PR to CI to tag to deploy to smoke test; `CONTRIBUTING.md`, PR template, `deploy/README.md` |
| LG4 Methods and quality standards   | Acceptance criteria on each issue, `/code-review` on PRs, CI checks (DEV-024, DEV-025), definition of done     |
| LG5 Learning from process data      | This file: trial timings, pipeline table, failure log, retrospective                                           |
