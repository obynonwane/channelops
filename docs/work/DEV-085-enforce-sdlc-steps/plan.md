---
stage: plan
status: in-progress
spec: ./spec.md
intent: ./intent.md
author: Claude Sonnet 5.5
created: 2026-12-03
branch: chore/dev-085-enforce-sdlc-steps
---

# Plan: Enforce the SDLC steps that can be checked

This adds two pull request checks that go red when a PR has no linked issue, or when a bug fix has no test or commits
its test after the fix. It adds a small guard for the assistant that blocks commits without an issue reference, merges,
and the "no test needed" label, and it adds a short checklist to the skill for work that fits one PR. One thing in the
accepted spec cannot be done: GitHub does not offer branch protection on this private repository on the free plan, so
the new checks show a red mark but cannot block a merge. The plan keeps them and documents that limit instead of the
branch protection setting.

## Execution detail

### Departure from the accepted spec (needs approval with this plan)
Spec requirement 12 and the fifth outcome in the intent assume branch protection. `gh api .../branches/main/protection`
returns 403 "Upgrade to GitHub Pro or make this repository public", and `CONTRIBUTING.md` already says a red check
cannot block a merge on this plan. So:
- Requirement 12 becomes: `CONTRIBUTING.md` states that the new checks are advisory (a red mark, "do not merge a red
  check") until the repository is public or on a paid plan, and lists the settings to apply then
  (`process / issue link`, `process / fix has test first`, plus the existing checks).
- The stated protection against the assistant merging is the hook alone (spec 9b). Nothing server-side backs it.
- Acceptance criterion "a pull request missing the issue link cannot merge" is replaced by "shows a red check".

### Files that change
- `tools/process-checks/test.sh` (new): builds throwaway git repos and asserts each check fails and passes where it should.
- `tools/process-checks/issue-link.sh` (new): the issue link check.
- `tools/process-checks/fix-has-test.sh` (new): the test-with-fix and commit order check.
- `tools/process-checks/test-hook.sh` (new): feeds the hook sample commands and asserts allow or block (the spec lists
  tests for the checks only; the project rule is that every new piece has a test).
- `.github/workflows/pr-process.yml` (new): runs `test.sh`, then the two checks, as jobs `issue link` and `fix has test first`.
- `.claude/hooks/guard-git.sh` (new): the guard for commits, merges and the label.
- `.claude/settings.json` (new): registers the guard as a `PreToolUse` hook on `Bash`.
- `.claude/skills/ai-sdlc/SKILL.md` (modified): the PR-only checklist.
- `CLAUDE.md` (modified): sections 1 and 7 point to the checks and the checklist.
- `CONTRIBUTING.md` (modified): "What CI checks" table, step 6, and the advisory-checks note.
- `.github/pull_request_template.md` (modified): the `No issue:` form and a test-first line.
- `docs/work/DEV-085-enforce-sdlc-steps/plan.md` (this file): status moves approved, in-progress, done.

### Order of work
1. Write `tools/process-checks/test.sh` with all its cases, with no check scripts yet, and commit it alone. Verify:
   `bash tools/process-checks/test.sh` exits non-zero (the scripts do not exist, so every case fails).
2. Write `issue-link.sh` and `fix-has-test.sh` so every case passes. Use only features that work on macOS bash 3.2 and
   on the Ubuntu runner (no `mapfile`, no associative arrays). Verify: `bash tools/process-checks/test.sh` exits 0 and
   prints one line per case; run it again under `/bin/bash` and `bash --posix` for portability.
3. Write `.github/workflows/pr-process.yml`: types per spec 1, permissions per spec 13, the `actions/checkout` SHA
   copied from `ci.yml`, `fetch-depth: 0`, the body, author, head ref and labels passed through `env:`. Verify: parse
   the YAML with `python3 -c "import yaml,sys;yaml.safe_load(open(sys.argv[1]))"`, run `actionlint` if installed, and
   `grep -n '\${{' .github/workflows/pr-process.yml` shows no PR field inside a `run:` line.
4. Write `.claude/hooks/guard-git.sh`, `test-hook.sh` and `.claude/settings.json` in one commit that touches nothing
   else, so the owner can drop it (flagged concern 4). Verify: `bash tools/process-checks/test-hook.sh` exits 0, and
   `python3 -c "import json;json.load(open('.claude/settings.json'))"` parses.
5. Add the checklist to `SKILL.md`, update `CLAUDE.md`, `CONTRIBUTING.md` and the PR template, including the
   advisory-checks note. Verify: `grep -n "process / issue link" CONTRIBUTING.md` and `grep -n "PR-only checklist"
   .claude/skills/ai-sdlc/SKILL.md` each find a line; read the diff once for stale statements.
6. Run the whole set: `bash tools/process-checks/test.sh && bash tools/process-checks/test-hook.sh`, and
   `git diff --stat main...HEAD` lists exactly the files above. No app is touched, so app typecheck and tests are not
   run; say so in the PR.
7. Only when the owner says push: push the branch and open the PR with `Refs #184`. Verify: both jobs appear in the
   PR's checks; `issue link` is green; `fix has test first` is skipped (this is a `chore/` branch).
8. Prove the negative on the real workflow: edit the PR body to remove the link and confirm `issue link` goes red,
   then restore it and confirm green. Record both in the PR.
9. Run `/code-review`, handle the findings, record them in `review.md`, and wait for green. Set this plan to `done` in
   the last commit. The owner merges. Then tick the issue's criteria with the evidence and move it on the board.

### Pull requests
One pull request. It is small, has one purpose, and the workflow cannot be tried before it exists on a branch. The
hook is its own commit so it can be removed without touching the rest.

### Risks and mitigations
- The checks cannot block a merge on this plan -> stated above and in `CONTRIBUTING.md`; the existing rule "do not
  merge a red check" stays the control. Revisit if the repository goes public or the plan changes.
- The PR body is untrusted text and could inject shell -> it only reaches a script through an environment variable,
  and the workflow check in step 3 looks for any interpolation in `run:` lines.
- A shell script that passes on macOS fails on the runner -> step 2 runs under two shells, and `test.sh` also runs in
  the workflow itself on Ubuntu before the checks.
- The commit order check fails a legitimate change (a first commit that fixes a typo in source, then the test) ->
  the `no-test-needed` label skips it, and the failure message says which commits it compared.
- The hook matches on command text and can be slipped past, or can block a harmless command that mentions `git commit`
  -> accepted in the spec as a guard against forgetting; `test-hook.sh` pins the cases that must pass (amend with
  `--no-edit`, `git commit` on `main`, commands that only mention the words).
- `.claude/settings.json` changes how every future session in this repository behaves -> it ships in its own commit,
  and the hook only blocks three named actions.
- A check that did not exist when other PRs were opened could fail them -> there are no open PRs besides the ones
  this session made, and Dependabot is exempt.
- The `gh` calls in `issue-link.sh` hit the API in CI -> only the built-in `GITHUB_TOKEN` with read permissions is used.

### Proof
- Tests: `test.sh` covers spec requirements 2 to 6 (no link, a pull request number, a link inside an HTML comment,
  `No issue:` with and without a reason, Dependabot, `fix/` with no test, test and fix in one commit, test first, test
  after the fix, the label, a docs-only `fix/` change, merge commits ignored). `test-hook.sh` covers requirement 9.
  The PR carries the output of both.
- Manual: the real workflow run on this PR (step 7) and the red then green run after editing the body (step 8).
  Requirement 10 and 11 are checked by reading the diff.
- Not proven: that the test committed first actually failed (spec flagged concern 2), and that the hook stops a
  terminal commit by a person (concern 3).

## Deviations log
- 2026-12-03: spec requirement 12 (branch protection) cannot be applied on a private repository on the free plan.
  Replaced by an advisory note in `CONTRIBUTING.md`; the assistant-merge guard rests on the hook alone. Recorded here at
  plan time; the owner approves it by approving this plan.
- 2026-12-03: spec requirement 4 read literally fails any `fix/` pull request with no test file. A fix that changes no
  source file (docs, workflow or config only) has nothing to test, so `fix-has-test.sh` passes it; the test and order
  checks apply only when a file under `api/src`, `worker/src`, `web/src` or `admin/src` (not a test) changes. The
  `test.sh` case "fix that changes no source file" pins it.
- 2026-12-04: after `/code-review` of the PR: the issue keyword must not be the end of a longer word; a failed GitHub
  lookup is reported as such; `*.spec.ts` counts as a test; file names are read null-delimited; the hook blocks only
  applying the label, sees `git -C` and chained commits, and reads a branch created in the same command. Each has a
  case in `test.sh` or `test-hook.sh`.
