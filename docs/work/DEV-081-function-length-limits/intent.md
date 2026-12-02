---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-02
branch: feat/dev-081-function-length-limits
adr: none
implements: [0016]
external_refs: ["#165", "DEV-081", "DEV-074", "CLAUDE.md Design principles and how they are enforced"]
---

# Intent: Limit function length and related code smells

## Problem
ADR 0016 holds file size (500 lines) and complexity (10) at a ceiling, but nothing limits how long one function is, how deeply it
nests, how many parameters it takes, or how much code is copied. A 300-line handler with few branches passes lint. DEV-076 showed the
effect: logic that sat inside route handlers was long and hard to review. The owner wants no huge functions.

## Proposed outcome
- Each app's lint warns on a function longer than a set number of lines, on nesting deeper than 4, on more than 5 parameters, on high
  cognitive complexity, and (in CI) on copied blocks of code.
- Each of these is held at its measured count with `--max-warnings`, like the existing rules: a change cannot add a warning, and a change
  that removes one lowers the ceiling.
- The limits are written in an ADR that extends 0016, and in `CLAUDE.md`.

## Affected users and systems
- Users: the owner and any contributor or agent writing code.
- Systems: `eslint.config.mjs` and the `lint` script in api, worker, web and admin; the CI workflow; `CLAUDE.md`; the ai-sdlc skill.
  No product code changes in this unit except where a ceiling is lowered by a fix that rides along.
- Governing ADRs: 0016 (design principles in CI), 0017 (routes handle HTTP only, which keeps handlers short).

## Constraints
- Never raise a ceiling to make a build pass (`CLAUDE.md`). New rules start at their measured count.
- No new dependency is added without the owner approving it by name (cognitive complexity needs a plugin, duplicate code needs a tool).
- Tests are measured separately: a `describe` block is one long function by design, so test files are excluded from function length.
- Deterministic checks only: CI gates do not call a model.

## Open questions
- [ ] Web and admin components are functions too: 149 of web's 241 functions over 50 lines are over 120. Use one limit, or a higher one
  for `.tsx`? Owner: owner.
- [ ] Which plugin for cognitive complexity (`eslint-plugin-sonarjs` is the usual one) and which tool for duplicate code (`jscpd`)? Neither is
  installed, so neither is measured yet. Owner: owner.
- [ ] Start at 80 lines for api and worker, or go straight to 50? Owner: owner.

## Acceptance
- The ADR and the `CLAUDE.md` section name each limit and its ceiling policy.
- `npm run lint` in each app runs the new rules and passes at the measured ceiling; adding one more offender makes it fail.
- No existing ceiling is raised.
