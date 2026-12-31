# Contributing

How a change gets from an idea to `main` to a running server. Product and code rules (stack,
naming, migrations, definition of done) are in `CLAUDE.md`. This file is the workflow.

## The rule

**Nothing goes straight to `main`.** Every change is a branch, then a pull request (PR), then a merge.
Images are published only when a `v*` tag is pushed (ADR 0026), so a push to `main` publishes nothing, but it still skips review and checks.

GitHub can enforce this with branch protection, but this is a private repository on the free plan,
where that feature is not available. So it works by agreement. Follow it anyway.

## Step by step

1. **Find the issue, or create it first.** Backlog issues live in this repository's Issues tab (moved here on 2026-11-28 from the separate
   backlog repository `devops-cloud-project`) and on the project board "Cloud Infrastructure and CI/CD". The `DEV-NN` ID is in
   the title and is not the issue number. For the migrated items, DEV-001 to DEV-062 are issues #28 to #89 (DEV number plus
   27); **that offset applies only to those**. For DEV-063 onwards, look the number up in the Issues tab (pull requests and issues
   share one number sequence). If the work has no issue (a bug,
   an incident, a follow-up), create one **before** you branch: next `DEV-NN` ID in the title, the `epic:`,
   `priority:` and `scope:` labels, a milestone, and Todo on the board. Use the **Backlog item** issue form, or copy the body headings from an existing
   issue such as DEV-056 (#83): **Goal**, **Planning** (ID, epic, priority, size, milestone), **Acceptance criteria**
   (a checklist; the issue is Done only when every box is ticked) and **Completion evidence**. Every PR links an
   issue, or says in the PR why none is needed.
2. **Branch from an up-to-date `main`.** Always pull first, so you never start from a stale copy.
   ```bash
   git checkout main && git pull
   git checkout -b fix/short-description
   ```
   Prefixes: `feat/`, `fix/`, `docs/`, `chore/`, `refactor/`, `test/`. See "Keep branches independent" below.
3. **Make the change.** If it spans more than one PR, follow the `ai-sdlc` skill (`.claude/skills/ai-sdlc/SKILL.md`) and keep its documents in `docs/work/DEV-NNN-<slug>/`. If it makes or changes an architectural decision, add an ADR in `docs/adr/` (see its README) and its index line in the same PR. Keep one purpose per branch. Follow `CLAUDE.md`: no `any`, Zod on external
   input, routes handle HTTP and services hold logic, and every new route, service or sender gets a test.
4. **Run the checks** for every app you touched (see below). They must pass before you open the PR.
5. **Commit** with the format in `CLAUDE.md`: `type: short summary`, then bullets that name the test files.
6. **Push the branch and open a PR into `main`.** Fill in the PR template. Link the issue by its number, for
   example `Refs #73` (`Closes #73` closes it when the PR merges), or a line `No issue: <reason>` when there is none. The `process` workflow checks this. Older PRs link to the previous repository; the issues were moved with `gh issue transfer`, so those links redirect to the new issue (checked for DEV-046, old #46, now #73).
7. **Review.** Run `/code-review` on the PR in Claude Code. It applies `REVIEW.md` (passes and Important/Nit severities). Read the findings. Fix what is real, and say
   in the PR what you accepted or declined and why.
   The `review recorded` check fails the PR until the review is on record. In this order: post the dispositions as a PR
   comment whose first line starts with `## /code-review`, then edit the PR body to tick the "I ran `/code-review`" box
   (editing the body is what re-runs the check; a new comment does not). The check shows that a review was recorded, not
   that it covers the latest commit: push after the review and the check stays green, so re-run `/code-review` then. A change with nothing to review adds a line
   `No review: <reason>` instead. Like every check here it is red, not a block: do not merge a red PR. Wait for the PR checks (`ci`: api, worker, web, admin and Trivy; the image builds; the secret scan).
8. **Merge** once every check is green and the review is handled. The assistant merges its own pull request in that case (ADR 0023), unless the PR asks the owner something or needs an owner step first; the owner can always merge. Delete the branch after.
9. **Update the backlog issue.** Move it on the board and add the PR link as evidence.

## Keeping the board honest

The project board ("Cloud Infrastructure and CI/CD") has three statuses: **Todo**, **In Progress** and **Done**.
(The original plan listed Backlog, Ready, In progress, In review and Done. With one developer, the PR is the review
step, so they were merged into three.)

- **Ready** is a condition of a Todo issue, not a column: it has a goal, acceptance criteria, labels and a milestone.
  Todo holds both ready and not-ready issues. Do not move an issue to In Progress until it is ready.
- **Done** means **every acceptance criterion is ticked, with evidence** (a PR, a measurement or a log). Partly done
  stays open. Tick each criterion in the issue as it is met, and add the evidence in a comment.
- **Work-in-progress limit: 5.** At most five issues are In Progress at once. To start a sixth, finish one or move
  one back to Todo with a comment saying what is done and what remains. An issue waiting on something (for example
  the recorded demo run) counts while it is In Progress.
- Review the board at the end of each working session: anything In Progress that nobody touched goes back to Todo.

## Keep branches independent

- **One purpose per branch**, each branched from the latest `main`, so every PR can be reviewed and merged on its own.
- **Do not stack branches.** Do not branch off another unmerged branch unless your change truly depends on it.
  If it does, say so in the PR description and merge them in order.
- **If `main` moves on while your PR is open**, bring your branch up to date. Merging is the simple way and needs
  no force push:
  ```bash
  git fetch origin && git merge origin/main
  ```
  Rebasing (`git rebase origin/main`) gives a cleaner history but needs `git push --force-with-lease`.
  After any merge or rebase, re-run the checks.
- **After your PR merges**, switch back to `main`, pull, and delete the branch locally:
  `git checkout main && git pull && git branch -d <branch>`.

## Checks before a PR

```bash
cd api    && npm run typecheck && npm run lint && npm run format:check && npm run duplicates && npm test
cd worker && npm run typecheck && npm run lint && npm run format:check && npm run duplicates && npm test
cd web    && npm run typecheck && npm run lint && npm run format:check && npm run duplicates && npm test
cd admin  && npm run typecheck && npm test && npm run lint && npm run format:check && npm run duplicates
python3 tools/ci/check-env-example.py api worker web admin   # every variable the code reads is in .env.example
```

`npm run duplicates` needs the locked tool installed once: `cd tools/jscpd && npm ci --ignore-scripts`.

- **Never run the API tests against a hosted or production database.** They create and delete real
  users and organisations in whatever `DATABASE_URL` points to. Use a throwaway local Postgres.
  CI does this safely: the `api` job runs the tests against a throwaway Postgres container that exists only for
  that job (see `.github/workflows/ci.yml`).
- If you changed a page, run it and check the golden path in a browser, in light and dark mode.
- If you added a migration, it needs a working DOWN, and it must replay on an empty database.

## What CI checks

The `ci` workflow (`.github/workflows/ci.yml`) runs on every pull request. It also runs before anything is published:

+-------------+--------------------------------------------------------------------------------------------------------+
| Job         | What it does                                                                                           |
+=============+========================================================================================================+
| api         | typecheck, apply all migrations to an empty Postgres, roll them all back (nothing left behind), apply  |
|             | again, run the tests                                                                                   |
+-------------+--------------------------------------------------------------------------------------------------------+
| worker      | typecheck, tests                                                                                       |
+-------------+--------------------------------------------------------------------------------------------------------+
| web         | typecheck, tests                                                                                       |
+-------------+--------------------------------------------------------------------------------------------------------+
| admin       | typecheck, tests                                                                                       |
+-------------+--------------------------------------------------------------------------------------------------------+
| lint        | ESLint in each app (no import cycles, no `any`, no cross-app imports, depth and parameter limits,      |
|             | ceilings) and the Prettier format check                                                                |
+-------------+--------------------------------------------------------------------------------------------------------+
| env-example | `tools/ci/check-env-example.py`: every variable the code reads is listed in that app's `.env.example`  |
+-------------+--------------------------------------------------------------------------------------------------------+
| duplicates  | jscpd (locked in `tools/jscpd`) copied-code threshold in each app (ADR 0018)                           |
+-------------+--------------------------------------------------------------------------------------------------------+
| trivy       | scan dependencies, secrets and configuration (policy below)                                            |
+-------------+--------------------------------------------------------------------------------------------------------+

A second workflow, `process` (`.github/workflows/pr-process.yml`), runs on pull requests only and checks the process, not the code:

+----------------+-----------------------------------------------------------------------------------------------------+
| Job            | Fails when                                                                                          |
+================+=====================================================================================================+
| issue link     | the PR body has no `Refs #N` / `Closes #N` / `Fixes #N` / `Resolves #N` for a real issue (not a     |
|                | PR), and no `No issue: <reason>` line. Dependabot is skipped                                        |
+----------------+-----------------------------------------------------------------------------------------------------+
| fix has test   | on a `fix/` branch that changes source (`api`, `worker`, `web`, `admin` `src/`): no test file       |
| first          | changed, or the first commit that changes a test is not before the first commit that changes        |
|                | source. The owner can skip it with the `no-test-needed` label                                       |
+----------------+-----------------------------------------------------------------------------------------------------+

The logic is in `tools/process-checks/`; run `bash tools/process-checks/test.sh` and `bash tools/process-checks/test-hook.sh`
locally. The checks prove the order of commits, not that the test failed before the fix: show that run in the PR.
`.claude/hooks/guard-git.sh` also stops the assistant from committing without `(#N)`, merging, or applying the label.

A third workflow, `secret-scan` (`.github/workflows/secret-scan.yml`), runs gitleaks over the commits a pull request adds.
Trivy scans only the files at the tip, so a secret that was committed and then deleted passes Trivy and fails here. The
rules, and the fake test values they allow, are in `.gitleaks.toml`. Run it over the full history from the Actions tab
(`workflow_dispatch`), or locally with `gitleaks git . --redact`.

Branch protection is not available on this private repository on the free plan, so these checks are advisory like the rest:
a red mark does not block the merge button. If the repository goes public or moves to a paid plan, require `ci`'s jobs and
`process / issue link` and `process / fix has test first` on `main`. The assistant and the owner use one GitHub login, so a
required review would not separate them; the hook is what keeps the assistant from merging.

Publishing waits for it: a `v*` tag runs these same checks while the images build (a push to `main` or a manual run
of the `docker` workflow publishes nothing). The build pushes only a temporary `pending-<commit>` tag; the `publish` job
adds the real tags (`sha-<commit>` and the release tag) once the checks and the build have both passed. If they fail,
no real tag exists; fix the cause and re-run the failed jobs. There is no switch to skip them. Nothing deploys from a
`pending-` tag; if the checks fail, a `discard` job deletes it (ADR 0019).

The checks run on every pull request and again on a release tag, in the jobs named `checks / api ...` under
**Actions, then `docker`**. A merge to `main` runs no workflow of its own.

A failing job shows as a red check on the PR. GitHub cannot block the merge on a private repository on the free
plan, so the rule is: **do not merge a PR with a red check** unless you have understood why and said so in the PR.

Workflow permissions are read-only in `ci.yml`, and every action in both workflows is pinned to a commit SHA (the
comment on each line names the release). The publish workflow matters most, because it can push images. The Trivy program is pinned to a release too, while its vulnerability database is fetched fresh on
every run on purpose. Update a pin deliberately, in its own PR.

## Security scanning policy

Trivy scans the repository for known vulnerabilities in dependencies, committed secrets and risky
infrastructure or Docker configuration.

- **Blocks the check:** any CRITICAL or HIGH vulnerability that has a fix available, any secret, and any
  CRITICAL or HIGH misconfiguration.
- **Does not block:** MEDIUM and LOW findings, and vulnerabilities with no fix yet. Review those when you
  touch the dependency, but they do not stop a merge.
- **Fix first.** If a fix exists, upgrade the dependency. Do not ignore a finding to turn the check green.
- **Exceptions** go in `.trivyignore.yaml`, one entry each, with a `statement` (why it is acceptable), an owner
  and an `expired_at` date. An expired entry stops being ignored, so the check fails again and the decision gets
  revisited. Current exceptions: AWS-0104 (the server's outbound traffic is open on purpose, because it must
  reach services with no fixed addresses; the reason and expiry are in `.trivyignore.yaml`).
- **Owner of exceptions:** the repository owner reviews them when they expire, and at least before each release.

### An urgent release blocked by a new advisory

A newly published CVE can fail Trivy and stop a release. There is no switch to skip the checks. Instead:

1. **Preferred:** upgrade the dependency and merge that PR. The checks then pass.
2. **If no fix can ship in time:** open a PR that adds a time-boxed exception to `.trivyignore.yaml` (reason,
   owner, a short `expired_at`). The PR passes Trivy, it is merged, and then the owner tags. The exception is a reviewed,
   dated entry in the history, which is the audit trail. Remove it as soon as the fix lands.

## Releasing

Images exist only for a version tag: pushing `v*` runs the `ci` checks and, once they pass, publishes the four images
(ADR 0026). A merge to `main` publishes nothing.

1. Make sure everything you want is merged and the checks on those pull requests were green. Nothing re-checks `main` after a merge: run `ci` by hand (Actions, `ci`, Run workflow) first if you want that signal before tagging.
2. Tag and push: `git tag v0.2.0 && git push origin v0.2.0`. Wait for that build to finish.
3. If the API contract changed, release api and web **together** (same tag), or old web images
   will call endpoints that moved.
4. Set `channelops_release.tag` in `deploy/ansible/group_vars/all/main.yml` and run the deploy.
   Steps are in `deploy/README.md` ("Deploy a new release", "Redeploy").

Rolling back the code means deploying the previous tag. The database does not roll back; see
`deploy/REFERENCE.md#migrations-and-rollback`.

## Secrets and files that never get committed

Real `.env` files, `terraform.tfvars`, `backend.hcl`, `hosts.ini`, the Ansible vault, Terraform state,
private keys and tokens. Each has a committed `.example`. If a secret is ever committed, treat it as
leaked: rotate it first, then clean the history.
