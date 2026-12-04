---
stage: intent
status: accepted
author: Claude Sonnet 5.5
created: 2026-12-03
branch: chore/dev-085-enforce-sdlc-steps
adr: none
implements: []
external_refs: ["#184", "DEV-085", "#179", "#183"]
---

# Intent: Enforce the SDLC steps that can be checked

## Problem
The steps in `CLAUDE.md` and the `ai-sdlc` skill are written advice. Nothing stops a commit, push or pull request that
skips them. Working on #179 and #183 the assistant opened a change with no backlog issue, committed a bug fix together
with its test instead of the failing test first, and never said which stage it was in or whether an ADR was needed.
The skill already says a rule enforced inconsistently should become a skill, a lint or a CI gate. The owner has to
notice each slip by hand. For work below the unit threshold the skill gives one line of guidance, so there is no
checklist to follow.

## Proposed outcome
- A pull request that links no backlog issue fails a check.
- A `fix/` pull request with no test, or with the test committed after the fix, fails a check unless the owner has
  labelled it as not needing one.
- A commit on a `feat/` or `fix/` branch without an issue reference in its subject is blocked before it is made.
- Work below the unit threshold has an explicit checklist in the skill, including stating the stage and the ADR decision.
- `main` requires the new checks and an owner review, so the assistant cannot merge its own pull request.

## Affected users and systems
- Users: the owner, who stops catching these by hand; the assistant, which is stopped when it slips.
- Systems: `.github/workflows/ci.yml` (new checks), `.github/pull_request_template.md`, `.claude/settings.json` (a
  commit hook; the file does not exist yet, only `settings.local.json`), `.claude/skills/ai-sdlc/SKILL.md`,
  `CLAUDE.md` (section 1 and 7), `CONTRIBUTING.md`, GitHub branch protection (a repository setting, not in the repo).
  No app code, tables, routes or env vars. No `SAAS_PRD.md` section.
- Governing ADRs: none. `0016-enforce-design-principles-in-ci.md` is the precedent for gates that fail CI.

## Constraints
- Checks must be deterministic: no model call in CI or in a hook (the skill's governance rule).
- A change to the skill, `CLAUDE.md` or CI goes through the stages with a short intent, which this is.
- Branch protection is set in GitHub by the owner. The unit can document the setting but not apply it.
- The commit hook lives in the repo's Claude settings, so it binds the assistant, not a person committing from a terminal.
- Existing open pull requests must not be broken by a check that did not exist when they were opened.
- The test-order check is a heuristic on commit order. It needs the `no-test-needed` label as an escape hatch.

## Open questions
- [ ] Is the commit hook wanted in the first pull request, or after the CI checks have been tried? Owner: the owner.
- [ ] Should the issue-link check also accept a bare `DEV-NNN`, or only the issue number the template asks for? Owner: the owner.
- [ ] Which branch prefixes does the test check cover: `fix/` only, or also `refactor/`? Owner: the owner.
- [ ] Does the `no-test-needed` label need a rule that only the owner can apply it? Owner: the owner.

## Acceptance
- Each check is shown failing on a case that should fail and passing on one that should pass, with the output recorded.
- The skill's checklist names the stage and the ADR decision as steps.
- The owner has applied the branch protection setting, and a pull request missing the issue link cannot merge.
