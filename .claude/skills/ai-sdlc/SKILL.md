---
name: ai-sdlc
description: Drive a multi-PR piece of ChannelOps product work through six stages (Plan, Design, Build, Test, Deploy, Maintain), producing intent.md, spec.md, plan.md and review.md in docs/work/DEV-NNN-slug/. Use when the user wants to start a feature or rewrite ("start work on", "new intent", "write the spec for", "plan this", "what's next for <slug>", "review PR"), when an incident or finding must become work, or when it is unclear which stage a task is in. Skip for a small change that fits one PR.
---

# AI-native SDLC for ChannelOps

The operating procedure for product work that clears the threshold below. Code is no longer the
bottleneck; the human-speed steps around it are. Each stage commits an artifact the next stage reads, and
together they are the audit trail.

```
intent.md -> spec.md (+ ADR) -> plan.md -> diff + tests -> PR + review.md -> incident/drift -> intent.md
```

Governance that never changes:

- Humans make judgment calls: accepting an intent, accepting a spec, approving a plan, merging a PR. The
  owner is the user.
- Controls live in configuration (`CLAUDE.md`, this skill, `REVIEW.md`, CI), not in per-action prompts.
- Deterministic checks stay deterministic: CI gates and lints do not call a model.
- This repo is the source of truth. The backlog issue holds a link to the work folder; the artifacts name
  the issue in `external_refs`.

## Threshold: PR-only, full unit, ADR

- **PR-only (default):** a bug fix, a tweak, one small feature that fits one PR. Use the issue and the PR
  template. Do not create a folder.
- **Full unit:** the work spans more than one PR, or it makes or changes an architectural decision.
- **ADR required:** a new architectural decision, or a change to one an accepted ADR or the locked stack in
  `CLAUDE.md` makes. This is about decisions, not files. The spec's policy table is where the call is recorded.

## PR-only checklist

Work below the threshold has no folder, but it still has steps. Do them in this order and say so in the first message:

1. **State the stage and the call:** "PR-only", and whether an ADR is needed and why not (the spec's policy table
   does this for a unit; here it is one sentence).
2. **Backlog issue:** find it or create it first (`CONTRIBUTING.md` step 1). No issue number, no commit.
3. **Branch** from a pulled `main`, one purpose.
4. **Bug fix:** commit the failing test alone, and show it failing, before the fix. A commit that changes both
   does not count (the `process` workflow checks the order).
5. **Fix or build**, then run the checks for every app touched (`CLAUDE.md` rules 4 to 6).
6. **Commit** with `(#N)` in the subject. The commit hook blocks one without it.
7. **Open the PR** only when the owner says push, with `Refs #N` or `Closes #N` in the body (or `No issue: <reason>`).
8. **Review** with `/code-review`, handle the findings, wait for the checks.
9. **Merge** with `gh pr merge --merge --delete-branch` once every check is green and the review is recorded, unless the PR asks the owner something (ADR 0023). Never apply the `no-test-needed` label: the owner decides that.

Enforced by `.github/workflows/pr-process.yml` (the issue link, test before fix) and `.claude/hooks/guard-git.sh`
(commit reference, merge only when the checks are green, label). On this repository plan a red check cannot block a merge by itself; the hook reads `gh pr checks` before it allows one.

## Layout

```
docs/work/DEV-NNN-<slug>/     one folder per unit; NNN is the backlog issue's DEV id
  intent.md                   Stage 1. Template: templates/intent.md
  spec.md                     Stage 2. Template: templates/spec.md
  plan.md                     Stage 3. Template: templates/plan.md
  review.md                   Stage 5. Template: templates/review.md. Append-only, one section per PR.
  notes/                      research, trial output, test and review output
docs/adr/NNNN-<slug>.md       the ADR, only when the unit makes or changes a decision
```

- Every artifact has YAML frontmatter: `stage`, `status`, `author`, `created`, `branch`.
- Never delete an artifact. Mark it `status: superseded` and point to its replacement.
- An ADR's body is immutable once Accepted; its `Status:` line and `Later changes` section are not.

## One branch per unit

`feat/dev-NNN-<slug>` (or `fix/`), created from an up-to-date `main` when the intent is first written. The
intent, spec, plan, code, tests, notes and the plan's closing status are commits on that branch. A unit with
several phases ships as several PRs, each named in `plan.md`. Nothing is pushed to `main` directly.

- Stage gates (accept intent, accept spec, approve plan) are recorded by commits on the branch, not by
  separate PRs.
- Process tweaks to this skill, `REVIEW.md`, `CLAUDE.md` or CI that a unit surfaces ride in that unit's PR and
  are called out in its body. A process change big enough to need its own review is its own unit.

## Step 0: locate the stage

1. If the user names a DEV id or slug, `ls docs/work/DEV-NNN-*` and read what is there. The current stage is
   the first artifact that is missing or not yet `accepted` or `approved`.
2. If the user describes new work above the threshold, it is Stage 1. Make sure the backlog issue exists
   (`CONTRIBUTING.md` step 1), create the branch from `main`, then the folder, then start `intent.md`.
3. A bug against existing behavior is Stage 1 with a short intent, and the plan starts with a failing test.
   Below the threshold it is PR-only.
4. Say which stage you are in and what the exit gate is before you start.

## Stage 1: Plan (intent)

**Goal:** a committed `intent.md` in hours.

- Interview the owner briefly. Capture problem, outcome, affected users and systems, constraints, open
  questions, acceptance. Use `templates/intent.md`.
- Do not design. A solution idea goes under open questions, not outcome.
- "Affected systems" names the apps (web, api, worker, admin), tables, routes, env vars, deploy files and the
  `SAAS_PRD.md` sections involved, and which ADRs govern them.
- **Exit gate:** the owner sets `status: accepted`. Commit: `docs: accept intent DEV-NNN-<slug>`.

## Stage 2: Design (spec, and the ADR when there is a decision)

**Goal:** a `spec.md` the owner can accept against `intent.md` without engineering in the room.

- Read the accepted intent, the relevant `SAAS_PRD.md` section, the governing ADRs, and the code that will
  change. Quote route paths, column names, env vars and role names exactly.
- Fill `templates/spec.md`. Requirements are numbered and testable.
- Run the policy table. Any `flag` stops here and goes to the owner before Stage 3. Policies:
  - consistent with the PRD, or the spec says where it departs and why (the PRD is read first, `CLAUDE.md` rule 1);
  - the locked stack and accepted ADRs are not contradicted, or a new ADR supersedes the old one;
  - product rules in `CLAUDE.md` hold: plain language in the UI, `env` gate, `send_at` in UTC, one variant per platform;
  - layering holds: routes handle HTTP, services hold logic, repositories hold queries;
  - every schema change is a migration with a working DOWN that replays on an empty database;
  - tenant isolation: a query cannot return another org's rows;
  - access: a spec that touches who may see or change something carries a role-by-route table. Every route that
    creates, changes or deletes data is a row; the columns are a caller with no membership, the Space roles, and an Org Admin. A row names the role it needs. "The role the feature already asks for" is not an answer;
  - secrets never reach code, logs, images or telemetry, and every new env var is in that app's `.env.example`;
  - an API contract change names the release rule (api and web released together);
  - `CLAUDE.md`, `deploy/` docs and the PRD updated in the same unit when they describe what changed.
- If a decision is made or changed, write the ADR now (`docs/adr/`, status Proposed, template in its README).
- Resolve every open question from the intent or carry it forward explicitly.
- **Exit gate:** the owner sets `status: accepted`. Commit: `docs: accept spec DEV-NNN-<slug>`. The ADR stays
  Proposed at this gate.

## Stage 3: Build (plan, then code)

**Goal:** an approved `plan.md`, then a branch whose diff matches it.

Planning:

- Enter plan mode. Read `CLAUDE.md`, the accepted spec, the ADR if any, and the code that will change.
- Fill `templates/plan.md`: a two-to-four sentence human summary with no file paths, then files, ordered steps
  each with a verify command, the PR breakdown, risks and proof. Every step is one bounded action.
- **Gate:** the owner sets `status: approved`. Commit the plan before any code. In the same commit, flip the
  ADR to Accepted if there is one and add it to the ADR index.

Implementing:

- Follow the steps in order and run each step's verify command before the next.
- A deviation is appended to the plan's Deviations log and committed in the same commit as the code. A diff
  that does not match its plan is a review failure.
- **Exit:** all verify steps pass locally; plan status goes `in-progress` then `done` when the last step lands.

## Stage 4: Test

**Goal:** the session proves its own work before a human sees it.

- For every app touched: `npm run typecheck` and `npm test` (admin has typecheck only). Paste the real
  output into the PR, not a claim.
- Never run api tests against a hosted or production database; use a throwaway local Postgres.
- A page changed: run it and check the golden path in a browser, light and dark mode.
- Access touched: write the spec's role-by-route table as a test that calls each route as each role, and run it
  before the first PR is opened, and prove both sides of each row: refused below the needed role, and succeeding at it
  (a 400 from validation proves neither). Walk the pages in a browser as each role (not only the owner) before the first PR
  too, not after merge. A bug in one route sends you to every other route that reaches the same data.
- Three or more follow-up fixes to one unit mean its spec was incomplete: reopen the spec and add what it missed
  instead of opening another PR-only fix.
- A migration added: apply it up, down and up again on an empty database.
- For every app touched: `npm run lint` (its `--max-warnings` ceiling must not rise; a change that removes warnings lowers it) and, in
  api, worker, web and admin, `npm run duplicates`. Nesting over 4 and more than 5 parameters are errors; function length, cognitive
  complexity (15) and copied code are held at a ceiling. The limits are in `CLAUDE.md`.
- **Bug fixes:** write a test that fails on `main` first and commit it, then fix. Do not edit existing tests
  during the fix; a test change is its own commit with its own justification in the PR.
- Never skip tests, widen types, or loosen a check to make a run pass.
- **Exit:** CI green. Record the result in the PR body.

## Stage 5: Deploy (review and merge)

**Goal:** an independent gate before `main`. `/code-review` applies `REVIEW.md`; CI is the independent check; the assistant merges when it passes (ADR 0023).

- Open the PR with a link to the work folder, the plan's human summary, test output, the Deviations log if
  non-empty, and any process tweaks.
- Report Important findings first and cap nits, as `REVIEW.md` says.
- Record the review in `review.md`: one H2 per PR with the range, a findings table, and a disposition per
  finding (fix, accept, later). Address findings on the same branch and re-run Stage 4.
- Merge your own PR only when every check is green, the review is recorded and the PR asks the owner nothing; otherwise the owner decides. Never use `--admin`.
- A release tag or a fleet rollout needs explicit owner approval recorded in the PR or the plan.
- Set plan `status: done` in the final commit, so the merge makes it true.
- **Exit:** merged to `main`. Tick the issue's criteria with evidence and move it on the board.

## Stage 6: Maintain

**Goal:** close the loop. Findings re-enter at Stage 1 as a new unit's `intent.md`, prior notes moved into
its `notes/`.

- **Incidents and monitoring findings:** a postmortem that names a product or deploy gap becomes an intent. A
  bounded fix takes a short intent and Stages 3 to 5; an architectural issue takes a full intent and usually an ADR.
- **ADR drift:** an ADR whose work folder says `done` while the ADR reads Proposed, or the reverse, is a defect
  in the record. Fix it in the next unit that touches the area.
- **Dependency and platform drift:** a Trivy advisory, an expiring exception, an upstream API change.

## Rules that apply in every stage

- Read `CLAUDE.md` at session start. When a mistake happens twice, the correction goes into its rules in the
  same PR.
- Knowledge that is enforced inconsistently becomes a skill, a lint or a CI gate, not a chat reminder.
- A new function stays within the limits in `CLAUDE.md`. Split it rather than raise a ceiling, and write a Claude model ID or
  `max_tokens` only in `lib/ai-models.ts`.
- Plain English for humans: short sentences, bullets, no preamble. Technical depth goes below the summary.
- Prefer the smallest change that satisfies the spec. No speculative abstractions.
- The locked stack is settled. A unit implements it; it changes it only through a new ADR.

## Evolving this process

Changes to this skill, `REVIEW.md`, `CLAUDE.md` or CI gates go through the same stages with a short intent.
When a hand-written prompt has been used three times, codify it here.
