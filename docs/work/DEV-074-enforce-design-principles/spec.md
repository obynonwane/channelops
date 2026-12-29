---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-11-30
---

# Spec: Enforce design principles in CI

Add ESLint and Prettier to web, api, worker and admin, and run them in CI on every pull request. Import cycles and
formatting are strict from the start; layering, file size and complexity are held by a ceiling set to today's
count, so they can only improve. The two existing cycles are fixed. The principles and the strict/goal split are
recorded in ADR 0016. Nothing a user sees changes.

## Requirements
1. ADR 0016 states each principle as strict or goal, and `CLAUDE.md` points to it. (Done in this spec's commit for
   the ADR; the `CLAUDE.md` pointer lands with the first code PR.)
2. Each of the four apps has `npm run lint` (ESLint) and `npm run format:check` (Prettier), configured inside that
   app; no config is shared across app folders.
3. A CI job `lint` runs both scripts for all four apps on every pull request, and therefore also before an image is
   published (`docker.yml` calls `ci.yml`).
4. `import/no-cycle` is an error in all four apps. The two cycles found today (api and worker: `db/index.ts` and
   `db/lib/system-settings.ts`, plus `database.ts` in the api) are removed with no behavior change. Adding a cycle
   fails the job (demonstrated once on the branch, then reverted).
5. In `api/src/routes`, an import of `drizzle-orm`, `db/*` or `database.js` is reported as a warning.
6. A file over 500 lines, and a function over the complexity limit, are reported as warnings in all apps. The
   complexity limit is chosen from the measured distribution in the plan, not guessed here.
7. Each app's lint script is `eslint --max-warnings <N>` with N equal to the count measured on `main` when the rule
   is switched on. The counts are recorded in `notes/baseline.md`. A change that raises N fails review; a change
   that removes warnings lowers N in the same PR.
8. All source files are formatted by Prettier in a dedicated pull request that changes whitespace and layout only.
   Its commit is listed in `.git-blame-ignore-revs`. `format:check` becomes a CI failure after it merges.
9. Cross-app imports (for example `web` importing from `../api`) are an error.
10. No behavior change: typecheck, all existing tests and the image builds pass unchanged; no test is edited to fit.
11. `CLAUDE.md` (Language and style, Definition of Done steps 4 and 5), `CONTRIBUTING.md` and `REVIEW.md` say to run
    lint and the format check, how the ceiling works, and that a formatting-only PR is reviewed by running the
    format check and the tests, not by reading the diff.

## Design
- **Tools:** ESLint 9 flat config (`eslint.config.mjs` in each app) with typescript-eslint and `eslint-plugin-import-x`
  using the TypeScript resolver, so `.js`-suffixed relative imports in the api and worker resolve. Prettier with one
  config per app (same values in each, since apps stay self-contained). Dev dependencies only; no runtime change.
- **Rules by app:** all four get `no-cycle`, `max-lines` (500, ignoring blank lines and comments), `complexity`,
  `@typescript-eslint/no-explicit-any` as error (already met), and a `no-restricted-imports` pattern for sibling app
  folders. Only the api adds the restricted-import warning for routes.
- **Ceiling:** warnings, not errors, for the goals; `--max-warnings N` turns the count into the gate. N is a literal
  in `package.json`, so a raised N is a visible line in the diff that review catches.
- **Order:** measure first (no gating), then switch the strict rules on, then format, then enforce formatting, so no
  PR mixes a rule change with a mass reformat.
- **Cycle fix:** `system-settings.ts` imports the `systemSettings` table from `../index.js`; it should import it from
  the schema file instead, which breaks the loop. The api also imports `database.ts` from there; the plan checks
  whether that edge is part of the loop after the first fix.

### Data
None. No tables, migrations or enums.

### Interfaces
No routes, UI, env vars or queue jobs change. New npm scripts (`lint`, `format`, `format:check`) in each app and one
new CI job. No API contract change.

## Policy check
+--------------------------------------------------------------+--------+----------------------------------------------+
| Policy                                                       | Result | Note                                         |
+==============================================================+========+==============================================+
| Consistent with SAAS_PRD.md (or the departure is stated)     | pass   | Not a product change; PRD unaffected         |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new    | pass   | Adds dev tooling only; ADR 0016 written      |
| ADR                                                          |        | (Proposed)                                   |
+--------------------------------------------------------------+--------+----------------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, | pass   | No behavior change                           |
| one variant per platform)                                    |        |                                              |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Layering: routes HTTP only, services logic, repositories     | pass   | The unit enforces it as a ceiling; fixing    |
| queries                                                      |        | the 84 routes is out of scope                |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Migrations have a working DOWN and replay on an empty        | n/a    | No schema change                             |
| database                                                     |        |                                              |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Tenant isolation: no query can return another org's rows     | n/a    | No query changes except the cycle fix, an    |
|                                                              |        | import path only                             |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env   | pass   | No new env vars                              |
| vars in .env.example                                         |        |                                              |
+--------------------------------------------------------------+--------+----------------------------------------------+
| API contract change: api and web released together           | n/a    | None                                         |
+--------------------------------------------------------------+--------+----------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit      | pass   | CLAUDE.md, CONTRIBUTING.md, REVIEW.md in     |
|                                                              |        | requirement 11                               |
+--------------------------------------------------------------+--------+----------------------------------------------+
| Decision made or changed (write the ADR now)                 | yes    | ADR 0016, status Proposed                    |
+--------------------------------------------------------------+--------+----------------------------------------------+

## Flagged concerns
None that block. Two for the owner to know:
- The ceiling counts all warning types together, so a fix in one rule can mask a new warning of another. Accepted for
  simplicity; a per-rule count can be added later if it proves necessary.
- Formatting the whole repository is a large diff (several hundred files). It is mechanical and reviewed by command,
  not by reading, and it comes after the rules are measured so the baseline is not distorted.

## Open questions resolved
- Which tools -> ESLint plus Prettier (the intent's recommended default).
- Format the whole repo or only changed files -> one dedicated formatting PR, then enforce.
- Which limits -> 500-line file ceiling and a complexity ceiling, with today's offenders recorded; the complexity
  number is picked from measured data in the plan.
- Is moving route queries in scope -> no: the check and a ceiling now, the migration of routes as follow-up units.

## Out of scope
- Moving the 84 routes' queries into repositories, and splitting the large files (follow-up units).
- Linting the Next.js apps with `eslint-config-next` rules, accessibility lint and React rules.
- Pre-commit hooks, editor settings, and a per-rule ceiling.
- Any behavior change.
