---
stage: spec
status: accepted
intent: ./intent.md
author: Claude Sonnet 5.5
created: 2026-12-03
---

# Spec: Enforce the SDLC steps that can be checked

Two new pull request checks run in their own workflow: one fails a pull request that links no backlog issue, the other
fails a `fix/` pull request that has no test or commits the test after the fix. A small hook in the repo's Claude
settings blocks the assistant from committing without an issue reference, from merging, and from applying the
`no-test-needed` label. The `ai-sdlc` skill gains a checklist for work below the unit threshold. Branch protection is
documented for the owner to switch on. No app code changes.

## Requirements
1. A new workflow `.github/workflows/pr-process.yml` runs on `pull_request` with types `opened`, `edited`,
   `synchronize`, `reopened`, `labeled` and `unlabeled`. It is a separate file so editing a pull request body or label
   does not re-run the app checks in `ci.yml`.
2. Job `issue link` fails unless the pull request body, after HTML comments are removed, contains
   `Closes #N`, `Fixes #N`, `Resolves #N` or `Refs #N` (any case), or a line that starts `No issue:` followed by a
   reason. `N` must be a real issue of this repository, not a pull request. A bare `DEV-NNN` does not satisfy it.
3. Job `issue link` skips pull requests opened by `dependabot[bot]`.
4. Job `fix has test first` runs only when the head branch starts with `fix/`. It fails when no file in the
   pull request is a test file, unless the label `no-test-needed` is on the pull request.
5. Job `fix has test first` also fails when the first commit that changes a test file is not strictly before the first
   commit that changes a non-test source file. A commit that changes both counts as the same commit and fails. Merge
   commits are ignored. The `no-test-needed` label skips this too.
6. A test file is any path containing `/__tests__/` or ending in `.test.ts` or `.test.tsx`. A source file is any other
   path under `api/src/`, `worker/src/`, `web/src/` or `admin/src/`. Other paths (docs, workflows, config) are neither.
7. The check logic lives in `tools/process-checks/` as shell scripts that take their input from environment variables
   and git, so they run the same locally and in CI. The pull request body, title and branch name reach a script only
   through environment variables, never by interpolation into a `run:` line.
8. `tools/process-checks/test.sh` builds throwaway git repositories and asserts each check fails on a case that should
   fail and passes on one that should pass: no link, link to a pull request number, link in an HTML comment, `No issue:`
   with a reason, `fix/` with no test, test and fix in one commit, test committed first, test after fix, label present,
   docs-only `fix/` change. The `process` workflow runs `test.sh` before the checks.
9. `.claude/settings.json` (new, checked in) registers a `PreToolUse` hook on `Bash` that runs
   `.claude/hooks/guard-git.sh`. The hook exits 2 with a plain message when the command:
   a. runs `git commit` on a `feat/`, `fix/`, `refactor/`, `chore/` or `docs/` branch and contains no `(#N)`;
   b. runs `gh pr merge`;
   c. adds the label `no-test-needed` (`gh pr edit ... --add-label`, or `gh api` to the labels endpoint).
   Any other command passes untouched, including `git commit` on `main` (which `CLAUDE.md` already forbids) and
   commit amends that keep the original message.
10. `.claude/skills/ai-sdlc/SKILL.md` gets a "PR-only checklist" section: state the stage and "PR-only"; state the ADR
    decision (needed or not, and why); confirm the backlog issue or create it; branch from a pulled `main`; for a bug
    fix commit the failing test first and show it failing; fix; run the checks; open the pull request with the issue
    link; run `/code-review`; never merge or apply `no-test-needed`.
11. `CLAUDE.md` (sections 1 and 7), `CONTRIBUTING.md` ("What CI checks" and step 6) and
    `.github/pull_request_template.md` describe the new checks and the `No issue:` form. The template gains a line
    for the test-first commit.
12. `CONTRIBUTING.md` documents the branch protection settings the owner applies: require the two new checks and the
    existing ones; the section states what the settings can and cannot prevent (see Flagged concerns).
13. The workflow has `permissions: contents: read, pull-requests: read, issues: read` and uses the same pinned
    `actions/checkout` SHA as `ci.yml`. It adds no other third-party action.

## Design
```
pull_request event ──> pr-process.yml
                         ├─ test.sh                      (the checks pass their own tests)
                         ├─ issue-link.sh   <- PR_BODY, PR_AUTHOR, GH_TOKEN   -> issue exists?
                         └─ fix-has-test.sh <- HEAD_REF, LABELS, git history  -> files + commit order
assistant runs a Bash command ──> .claude/hooks/guard-git.sh ──> exit 2 blocks, otherwise passes
```

`issue-link.sh` strips `<!-- ... -->`, matches the keyword form, then calls `gh issue view N --json number` and
rejects a number that is a pull request (`gh api repos/{repo}/issues/N` returns a `pull_request` key for one).

`fix-has-test.sh` reads `git log --reverse --no-merges --name-only --format=%H <base>..<head>` and finds the index of
the first commit that touches a test file and the first that touches a source file. The checkout uses `fetch-depth: 0`
so the base is available.

The hook reads the tool input as JSON on stdin and takes `tool_input.command`. It matches on the command text, so a
message built in a variable can slip past it. It is a guard against the assistant forgetting, not a security boundary.

### Data
None. No tables, migrations, or env vars in any app.

### Interfaces
- New files: `.github/workflows/pr-process.yml`, `tools/process-checks/{issue-link.sh,fix-has-test.sh,test.sh}`,
  `.claude/settings.json`, `.claude/hooks/guard-git.sh`.
- Changed files: `.claude/skills/ai-sdlc/SKILL.md`, `CLAUDE.md`, `CONTRIBUTING.md`,
  `.github/pull_request_template.md`.
- Check names that branch protection will require: `process / issue link` and `process / fix has test first`.

## Policy check
+-------------------------------+--------+-----------------------------------------------------------------------------+
| Policy                        | Result | Note                                                                        |
+===============================+========+=============================================================================+
| Consistent with SAAS_PRD.md   | pass   | No product behavior changes.                                                |
| (or the departure is stated)  |        |                                                                             |
+-------------------------------+--------+-----------------------------------------------------------------------------+
| Locked stack and accepted     | pass   | Extends ADR 0016's idea (gates in CI); contradicts nothing.                 |
| ADRs not contradicted, or a   |        |                                                                             |
| new ADR                       |        |                                                                             |
+-------------------------------+--------+-----------------------------------------------------------------------------+
| CLAUDE.md product rules hold  | pass   | No UI or product change.                                                    |
| (plain language, env gate,    |        |                                                                             |
| UTC, one variant per          |        |                                                                             |
| platform)                     |        |                                                                             |
+-------------------------------+--------+-----------------------------------------------------------------------------+
| Layering: routes HTTP only,   | n/a    | No app code.                                                                |
| services logic, repositories  |        |                                                                             |
| queries                       |        |                                                                             |
+-------------------------------+--------+-----------------------------------------------------------------------------+
| Migrations have a working     | n/a    | None.                                                                       |
| DOWN and replay on an empty   |        |                                                                             |
| database                      |        |                                                                             |
+-------------------------------+--------+-----------------------------------------------------------------------------+
| Tenant isolation: no query    | n/a    | None.                                                                       |
| can return another org's rows |        |                                                                             |
+-------------------------------+--------+-----------------------------------------------------------------------------+
| Secrets stay out of code,     | pass   | The workflow uses only the built-in `GITHUB_TOKEN`; the PR body is passed   |
| logs, images, telemetry; new  |        | through an env var, not interpolated. No new app env vars.                  |
| env vars in .env.example      |        |                                                                             |
+-------------------------------+--------+-----------------------------------------------------------------------------+
| API contract change: api and  | n/a    | None.                                                                       |
| web released together         |        |                                                                             |
+-------------------------------+--------+-----------------------------------------------------------------------------+
| CLAUDE.md, deploy docs and    | pass   | Requirement 11 and 12. No PRD section.                                      |
| the PRD updated in this unit  |        |                                                                             |
+-------------------------------+--------+-----------------------------------------------------------------------------+
| Decision made or changed      | no     | No architectural decision. A CI gate and a checklist. Owner may overrule.   |
| (write the ADR now)           |        |                                                                             |
+-------------------------------+--------+-----------------------------------------------------------------------------+

## Flagged concerns
1. **The assistant and the owner share one GitHub identity.** The assistant runs `gh` with the owner's login. So a
   "require owner review" rule cannot separate them: in a one-person repository the owner cannot approve their own
   pull request, so the rule either blocks every merge or is bypassed by the same login. A rule that only the owner may
   apply `no-test-needed` cannot be enforced by GitHub for the same reason. In this spec the guarantee that the
   assistant does not merge or apply that label comes from the hook (requirement 9b, 9c), not from branch protection.
   The earlier statement that branch protection would make it "impossible" for the assistant to merge was too strong.
   Decision for the owner: require status checks only (recommended), or also require a review and accept the bypass.
2. **The test-order check proves order, not that the test failed.** It cannot run the suite against the shared test
   database in CI. A test committed first that passes on `main` still satisfies it. The assistant still has to show
   the failing run in the pull request.
3. **The hook binds the assistant only.** A person committing from a terminal is not stopped by it. CI is the control
   that covers everyone.
4. **First-pull-request scope.** The intent asks whether the hook is in the first pull request. This spec includes it
   (requirement 9) because flagged concern 1 depends on it. The owner may drop it, in which case 9b and 9c have no
   enforcement.

## Open questions resolved
- Hook in the first pull request, or after the CI checks? -> Included, as its own commit so the owner can remove it
  (flagged concern 4).
- Accept a bare `DEV-NNN`? -> No. The template asks for the issue number, and `N` is verified against the repository
  (requirement 2).
- Which branches does the test check cover? -> `fix/` only, the most conservative reading. `refactor/` changes
  behavior-neutral code that already has tests, and `feat/` branches are covered by the review checklist.
- Only the owner may apply `no-test-needed`? -> Cannot be enforced by GitHub (flagged concern 1). The hook blocks the
  assistant from applying it.

## Out of scope
- Running the new test against the test database in CI to prove it fails on `main`.
- A `commit-msg` git hook installed through `core.hooksPath` for people committing by hand.
- Checking that an ADR exists when a decision was made (a judgment call, not a deterministic check).
- Checking that `/code-review` was run, or that the board was updated.
- Applying the branch protection settings (the owner does this in GitHub).
