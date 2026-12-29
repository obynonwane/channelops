---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-02
---

# Spec: Limit function length and related code smells

Add five checks beside the existing file-size and complexity checks: function length, nesting depth, parameter count, cognitive
complexity and copied code. Length, cognitive complexity and copied code are held at a ceiling like today's goals; depth and
parameters are fixed first (12 functions in all) and then become errors. The limits and the ceiling policy are recorded in ADR 0018,
which extends 0016. Nothing a user sees changes.

## Requirements
1. ADR 0018 states each new limit, whether it is strict or a ceiling goal, and why web and admin have a different length limit.
2. api and worker warn on a function over 80 lines (blank lines and comments skipped). web and admin warn over 200 lines, because their
   functions are React components. Test files are excluded from the length rule.
3. All four apps warn on cognitive complexity over 15, using `eslint-plugin-sonarjs` (a dev dependency; needs the owner's approval).
4. `max-depth` (4) and `max-params` (5) are errors. The 12 existing offenders (api 2 and 1, worker 6 and 3) are fixed first, with
   no behavior change.
5. CI reports copied code with `jscpd` (a dev dependency or pinned CI step; needs the owner's approval), with the threshold set from
   a measured count. Until measured it is report-only.
6. Each app's `--max-warnings N` becomes the measured total on the day the rules are switched on. This raises N once, by exactly the
   new rules' counts, which is the same adoption step DEV-074 took. Every later change may only lower it. The counts are recorded
   in `notes/baseline.md` and the plan.
7. Adding one offender to any new rule makes `npm run lint` fail (shown once on the branch, then reverted).
8. No behavior change: typecheck, all existing tests and the image builds pass unchanged; no test is edited to fit.
9. `CLAUDE.md` (Design principles and how they are enforced), `CONTRIBUTING.md` where it mentions lint, `REVIEW.md` and the ai-sdlc skill
   state the new limits and the ceiling rule.

## Design
- **Config:** each app's `eslint.config.mjs` gains the rules. api and worker: `max-lines-per-function` 80. web and admin: 200 on source
  files, off for `*.test.*` and `__tests__`. `max-depth`, `max-params` are errors; `sonarjs/cognitive-complexity` 15 is a warning.
- **One shared count:** `--max-warnings` counts all warnings together, so a removed complexity warning could hide a new long function.
  Accepted for now, as in 0016; per-rule ceilings (a script that counts by rule) are listed as an alternative in the ADR.
- **Order:** (1) fix the 12 depth and parameter offenders; (2) add the length rule and set the ceilings; (3) add cognitive complexity;
  (4) add duplicate-code reporting. Each is its own PR so no PR mixes a rule change with a large refactor.
- **Re-measure first:** the baseline is from `main` at d29d153. DEV-076 changes the api counts, so the plan re-measures after it merges.

### Data
None.

### Interfaces
No routes, UI, env vars or queue jobs change. New dev dependencies (the sonarjs plugin, `jscpd`) and rule entries in four ESLint configs.
No API contract change.

## Policy check
+---------------------------------------------------------------------+--------+---------------------------------------+
| Policy                                                              | Result | Note                                  |
+=====================================================================+========+=======================================+
| Consistent with SAAS_PRD.md (or the departure is stated)            | pass   | No product behavior.                  |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR       | pass   | Extends 0016 with ADR 0018; 0016 is   |
|                                                                     |        | not changed.                          |
+---------------------------------------------------------------------+--------+---------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one    | pass   | Not touched.                          |
| variant per platform)                                               |        |                                       |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Layering: routes HTTP only, services logic, repositories queries    | pass   | Long route handlers are one of the    |
|                                                                     |        | things this surfaces.                 |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Migrations have a working DOWN and replay on an empty database      | n/a    | No schema change.                     |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Tenant isolation: no query can return another org's rows            | n/a    |                                       |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in  | pass   | No env vars.                          |
| .env.example                                                        |        |                                       |
+---------------------------------------------------------------------+--------+---------------------------------------+
| API contract change: api and web released together                  | n/a    |                                       |
+---------------------------------------------------------------------+--------+---------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit             | pass   | `CLAUDE.md`, `REVIEW.md`, ai-sdlc     |
|                                                                     |        | skill (requirement 9).                |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Decision made or changed (write the ADR now)                        | yes    | ADR 0018, Proposed.                   |
+---------------------------------------------------------------------+--------+---------------------------------------+

## Flagged concerns
These need the owner's answer before Stage 3:
1. **New dependencies.** The sonarjs plugin and `jscpd` are third-party packages. Approve each by name, or drop it. Requirements 3 and
   5 stand or fall on this.
2. **One-time ceiling rise.** Switching on length (and later cognitive complexity) adds warnings, so each app's N goes up once. That is
   against "never raise N" unless the owner accepts it as the adoption step, as in DEV-074. web would rise by about 88 and admin by 13
   at the proposed limits, api by 9, worker by 11. Alternative: set the web and admin limit at 300 (33 and 5).
3. **Depth and parameters as errors** after fixing 12 functions, rather than ceilinged warnings. Small, so proposed.

## Open questions resolved
- One limit for web and admin, or higher for `.tsx`? -> Proposed: 200 for web and admin, 80 for api and worker.
- Which plugin and tool? -> Proposed: `eslint-plugin-sonarjs` and `jscpd`; needs approval (flagged concern 1).
- Start at 80 or 50? -> Proposed: 80 now. 50 is a later tightening, one ADR line, when the count is low enough.

## Out of scope
- Refactoring the existing long functions, beyond the 12 depth and parameter offenders. The ceiling plus later PRs lower the count.
- Per-rule ceilings.
- Limits for test files.
