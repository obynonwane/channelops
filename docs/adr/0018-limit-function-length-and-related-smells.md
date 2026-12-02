# 0018. Function length, nesting, parameters, cognitive complexity and copied code are limited in CI

- Status: Accepted
- Date: 2026-12-02
- Issue: #165

## Context
ADR 0016 holds file size (500 lines) and complexity (10) at a ceiling. Neither limits how long a function is: a 300-line handler with
few branches passes. DEV-076 moved logic out of route handlers and showed how much length hid there. Measured on `main` (d29d153,
non-test files): functions over 80 lines are 9 in the api, 11 in the worker, 181 in web and 23 in admin. web and admin functions
are React components and pages, so one limit does not fit all four apps.

## Decision
Extend 0016's principles, without changing them:

| Principle | Kind | Check |
|---|---|---|
| Functions stay short | goal | `max-lines-per-function`: 80 in api and worker, 200 in web and admin; tests excluded; warning |
| Functions stay flat | strict | `max-depth` 4, error |
| Functions take few arguments | strict | `max-params` 5, error |
| Functions stay readable | goal | `sonarjs/cognitive-complexity` 15, warning |
| Code is not copied | goal | `jscpd` in CI, threshold from a measured count |

Goals are held by each app's `--max-warnings N` as in 0016. N rises once, by the measured count of each new rule, when the rule is
switched on; after that it only falls.

## Consequences
A long function now shows up in review and cannot be added unnoticed. Cost: two dev dependencies (the sonarjs plugin and `jscpd`),
a one-time ceiling rise, and one shared warning count, so a removed complexity warning can offset a new long function.

## Alternatives considered
- One limit of 50 everywhere: honest, but 46 offenders in the api and 241 in web at once; 80 now and 50 later.
- Per-rule ceilings (a script counting warnings by rule): precise, but a second moving part; revisit if the shared count hides regressions.
- Make length strict: blocks unrelated PRs on existing functions; the ceiling gives the same protection against new ones.
- Do nothing: what exists today.
