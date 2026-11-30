---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-11-30
branch: feat/dev-074-enforce-design-principles
adr: none
implements: [0014]
external_refs: ["#119", "DEV-074", "CLAUDE.md Language and style", "CLAUDE.md Why Hono over NestJS (api layering)"]
---

# Intent: Enforce design principles in CI

## Problem
`CLAUDE.md` says the api is layered (routes handle HTTP, services hold logic, repositories hold queries) and calls
that "non-negotiable from commit one". Nothing checks it. Measured on 2026-11-30: 84 of 87 api route files touch the
database directly, and only 20 use a repository. There is no linter or formatter in any app and no lint step in CI.
Two import cycles exist (api and worker, around `db/index.ts` and `db/lib/system-settings.ts`). 17 web files and
`api/src/routes/admin.ts` are over 500 lines, the largest 1,905. The design is described but not protected, so it
drifts, and a new contributor or an AI agent cannot tell which rules are real.

## Proposed outcome
- The design principles and patterns ChannelOps follows are written down in one place, each marked as a strict rule
  or a goal, with the reason.
- The strict rules fail CI when broken: no import cycles in any app, routes do not import the database, one
  formatting style.
- The softer rules (file size, function complexity, routes that still skip the layers) are measured in CI against
  today's numbers and may only get better, not worse.
- The two existing import cycles are gone.

## Affected users and systems
- Users: the owner and any contributor or AI agent writing code; operators are not affected (no behavior change).
- Systems: `.github/workflows/ci.yml`, a lint and format config in each app (web, api, worker, admin),
  `package.json` scripts and dev dependencies, `CLAUDE.md`, `REVIEW.md`, `CONTRIBUTING.md`, a new ADR in `docs/adr/`.
  No tables, routes, env vars or deploy files change.
- Governing ADRs: 0014 (ADRs and review policy), 0015 (ai-sdlc). The locked stack in `CLAUDE.md` is not changed.

## Constraints
- No behavior change for users; refactors must keep tests green.
- Do not fail CI on hundreds of old violations at once: new rules start as a ceiling at today's count.
- New dev dependencies must be well maintained and pinned by the lockfile.
- Each app stays self-contained (own `package.json`, own config), per the locked repo structure.
- One purpose per PR; formatting the whole code base is its own PR so reviews stay readable.

## Open questions
- [ ] Which tools: ESLint (with typescript-eslint and the import plugin) plus Prettier, or Biome for both? Recommended default: ESLint plus Prettier, the most common and the best fit for the Next.js apps. Owner: owner.
- [ ] Format the whole repo in one PR, or format only changed files going forward? Recommended default: one dedicated formatting PR, then enforce. Owner: owner.
- [ ] Which size and complexity limits? Recommended default: a file ceiling of 500 lines and a complexity ceiling, both with today's offenders recorded so only new ones fail. Owner: owner.
- [ ] Is moving route queries into repositories in scope here, or only the check and a start? Recommended default: the check plus a ceiling now; the migration of the 84 routes is follow-up units, a few routes at a time. Owner: owner.

## Acceptance
- A pull request that adds an import cycle, or has a route import the database, fails CI.
- The principles are in one ADR and `CLAUDE.md` points to it.
- The baseline counts are recorded in the repo, and a change that raises them fails CI.
