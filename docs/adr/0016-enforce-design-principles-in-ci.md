# 0016. Design principles are enforced in CI, strict where the code already complies and as a ceiling where it does not

- Status: Accepted
- Date: 2026-11-30
- Issue: #119

## Context
`CLAUDE.md` describes a layered api (routes, services, repositories) and calls it non-negotiable, but nothing checks
it: 84 of 87 route files touch the database directly. There is no linter or formatter in any app. Two import cycles
exist (api and worker). Several files are over 500 lines. A rule that is not checked is a wish, and a new contributor
or an AI agent cannot tell which rules are real. Switching every check on at once would fail on hundreds of
existing violations and stall all other work.

## Decision
Seven principles are written down. A principle is either **strict** (CI fails when it is broken) or a **goal**
(measured against today's count; CI fails only if the count goes up).

| Principle | Kind | Check |
|---|---|---|
| No import cycles | strict | ESLint `import/no-cycle`, error, in all four apps |
| One formatting style | strict | Prettier, `format:check` in CI |
| Dependencies point one way: routes call services, services call repositories, repositories call the database | goal | ESLint `no-restricted-imports` in `api/src/routes`, warning |
| One module, one job: files stay under 500 lines | goal | ESLint `max-lines`, warning |
| Functions stay simple | goal | ESLint `complexity`, warning |
| No `any`, strict types | strict, already met | `strict` TypeScript plus typescript-eslint `no-explicit-any` |
| Each app is self-contained | strict, already met | no import across app folders (`no-restricted-imports`) |

Goals are held by a ceiling: each app's lint script runs `eslint --max-warnings <N>`, where N is the measured count
recorded in the repository. A change that adds a warning fails; a change that removes warnings lowers N in the same
pull request. Tools are ESLint (typescript-eslint and the import plugin) and Prettier.

## Consequences
The design is protected from the first day without blocking the work already in flight, and every cleanup is
visible as a falling number. Cost: two dev dependencies per app, a one-time repository-wide formatting commit that
makes `git blame` noisy (mitigated with `.git-blame-ignore-revs`), and a ceiling that treats all warning types as
one count. Moving the 84 routes into repositories is not done here; it becomes follow-up work, a few routes at a time.

## Alternatives considered
- Biome for linting and formatting: one tool, faster, but fewer rules (no mature cycle or restricted-import
  equivalent for this layout) and less familiar to contributors.
- dependency-cruiser for layering and cycles: stronger architecture rules, but a second config language and a second
  CI step; ESLint already gives cycles and restricted imports with the same tool that enforces the rest.
- Make every rule strict now: honest, but fails on 84 routes and 17 large files at once, so nothing else could merge.
- Do nothing and rely on review: what exists today, and the reason this unit exists.

## Later changes
- 2026-11-30 (ADR 0017): the route layering check no longer flags `database.js`. A route may call `getDb()` and pass the handle to a
  repository; the rule still flags `drizzle-orm` and `db/*`. The api ceiling went from 347 to 264 because the 83 `database.js`
  import warnings (one per route file) no longer count.
