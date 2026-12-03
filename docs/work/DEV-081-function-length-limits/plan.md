---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-02
branch: feat/dev-081-function-length-limits
---

# Plan: Limit function length and related code smells

Fix the 12 functions that nest too deep or take too many arguments, then switch on the function-length, depth and parameter rules, then
cognitive complexity, then copied-code reporting. Each is its own pull request. The ceilings are measured on the day each rule is
switched on, after the DEV-076 pull request has merged, so the numbers are not out of date. No behavior changes.

## Execution detail

### Files that change
- `api/src/routes/connectors/slack.ts`, `api/src/routes/connectors/sms.ts`, `api/src/services/announcement.ts` (modified): remove depth and parameter offenders
- `worker/src/processors/{ack-escalation,announcement,channel-dispatch,correction}.ts`, `worker/src/senders/{discord,email,sms}.ts` (modified): same
- `{api,worker,web,admin}/eslint.config.mjs` (modified): new rules
- `{api,worker,web,admin}/package.json` (modified): `--max-warnings` set to the measured count; sonarjs plugin (PR 3)
- `.github/workflows/ci.yml` (modified): copied-code report step (PR 4)
- `CLAUDE.md`, `CONTRIBUTING.md`, `REVIEW.md`, `.claude/skills/ai-sdlc/SKILL.md` (modified): the new limits
- `docs/adr/README.md` (modified): index line for 0018; `docs/adr/0018-*.md` set to Accepted at merge
- `docs/work/DEV-081-function-length-limits/notes/baseline.md` (modified): re-measured counts

### Order of work
1. Wait for the DEV-076 pull request to merge, then `git rebase origin/main`. Verify: `git log origin/main --oneline | head -3` shows it.
2. Re-measure every rule on the rebased code and record it in `notes/baseline.md`. Verify: counts per app match the commands in that file.
3. PR 1. Remove the 12 depth and parameter offenders (a long argument list becomes an options object; nested branches become early returns or
   small functions). Add a test first where a function has none. Verify: `npm run typecheck`, `npm test`, `npm run lint` in api and worker, and
   `--rule max-depth/max-params` reports zero.
4. PR 1 also sets `max-depth` and `max-params` to errors in all four apps. Verify: adding a 5-deep nest or a sixth parameter on a scratch
   change makes `npm run lint` exit 1; revert it.
5. PR 2. Add `max-lines-per-function` (80 in api and worker, 200 in web and admin, tests excluded). Set each app's `--max-warnings` to the
   re-measured total. Verify: `npm run lint` exits 0; adding one 81-line function exits 1; revert it.
6. PR 3. After the owner approves `eslint-plugin-sonarjs` by name: install it, add `cognitive-complexity` 15 as a warning, measure,
   set `--max-warnings`. Verify: as step 5.
7. PR 4. After the owner approves `jscpd` by name: add a CI step that reports copied code, with a threshold from the measured result. It
   reports only until a count is recorded. Verify: the CI job runs and prints the count.
8. In each PR, update `CLAUDE.md`, `REVIEW.md`, `CONTRIBUTING.md` and the ai-sdlc skill for the rule it adds. In PR 2, add the ADR index line and
   set ADR 0018 to Accepted. Verify: `grep -n 0018 docs/adr/README.md`.
9. Close out: set this plan to `done` in the last PR, tick the issue's criteria with evidence. Verify: the issue checklist.

### Pull requests
- PR 1: steps 3 and 4 (refactor, then the two error rules). Gate: tests green, no behavior change.
- PR 2: step 5 and the ADR. Gate: lint at the measured ceiling.
- PR 3: step 6. Gate: owner approval of the dependency.
- PR 4: step 7. Gate: owner approval of the dependency.

### Risks and mitigations
- DEV-076 changes the api counts -> the baseline is re-measured after it merges (steps 1 and 2) before any ceiling is set.
- A refactor of an offender changes behavior -> a test first where none exists, no test edited, and the full suites run.
- Ceiling rises hide a real regression -> the rise is exactly the measured count of the new rule, recorded in `notes/baseline.md`.
- The shared warning count lets a removed warning offset a new one -> accepted in ADR 0018; per-rule ceilings are the named next step.
- A new dependency is a supply-chain risk -> each needs the owner's named approval and a pinned version.

### Proof
- Tests: existing api and worker suites pass unchanged (requirement 8); new tests only for offenders that had none.
- Manual: for each rule, add one offender, `npm run lint` exits 1; remove it, exit 0 (requirement 7).

## Deviations log
- 2026-12-02 (PR 1): the plan said no existing test is edited. Changing `sendEmailMessage`, `sendSmsMessage` to an options object changes
  their call shape, so the 13 call sites in `email-sender.test.ts` and 9 in `sms-sender.test.ts` were rewritten to the new shape. The
  assertions are unchanged; no test was skipped or loosened. All suites pass (api 1,982, worker 187).
- 2026-12-02 (PR 1): the depth and parameter offenders on the rebased `main` were 1 and 2 in the api (not 2 and 1) and 6 and 3 in the
  worker, 12 in all, listed in `notes/baseline.md`. No `max-lines-per-function` rule or ceiling change is in PR 1.
- 2026-12-02 (PR 1): the offender counts in the spec (requirement 4) and ADR 0018 (functions over 80 lines: api 9) are the snapshot taken
  before DEV-076 merged. `notes/baseline.md` holds the current counts (api 1 depth, 2 params and 7 over 80 lines). The spec and ADR are
  not edited; this entry is the correction.
- 2026-12-02 (PR 1, review): the helpers extracted in this PR had no tests of their own. Added `ack-escalation-linear.test.ts`,
  `whatsapp-dispatch-helpers.test.ts` and attachment cases in `discord-sender.test.ts` (the three helpers are exported for this).
  `ingestSlackMessageEvent` is covered through the route in `slack-events.test.ts`.
- 2026-12-02 (PR 2): the flat-config block that excludes tests must carry `files: ['src/**/*.{ts,tsx}']`; an `ignores`-only block is a global
  ignore and would have silenced every rule for tests, and a `**/*.ts` pattern would have matched `next.config.ts`, which has no TypeScript parser.
- 2026-12-02 (PR 2, review): PR 2 raises the four lint ceilings (api 84 to 91, worker 42 to 52, web 121 to 210, admin 19 to 32) to the measured
  count of the new rule, the one-time adoption step the spec allows. `CLAUDE.md` did not name that exception; it now does.
- 2026-12-02 (PR 3, review): PR 3 raises the ceilings again (api 91 to 109, worker 52 to 66, web 210 to 231, admin 32 to 36) for the same
  adoption reason. `eslint-plugin-sonarjs` is licensed LGPL-3.0-only (as is its dependency `@sonarsource/analyzer-commons-configurations`);
  it is a devDependency and is not shipped. The owner approved the plugin by name and accepted the licence on 2026-12-02.
- 2026-12-02 (PR 3): `eslint-plugin-sonarjs` is pinned at 4.2.2, not the latest 4.2.3, because 4.2.3 was a week old.
- 2026-12-02 (PR 4): jscpd is not an app dependency. It is pinned in each app's `duplicates` script (`npx --yes jscpd@5.4.3`) with the
  threshold in `.jscpd.json`, and CI runs it as a new `duplicates` job per app. The thresholds are the measured shares, so the check is a
  gate from the start, not report-only.
- 2026-12-02 (PR 4, review): `npx jscpd@5.4.3` pinned only the top-level package, so its dependencies could change between runs. jscpd now
  lives in `tools/jscpd/` with a lockfile; each app's `duplicates` script runs `../tools/jscpd/node_modules/.bin/jscpd` and the CI job runs
  `npm ci --ignore-scripts --prefix ../tools/jscpd` first. The earlier entry above describes the `npx` form this replaced.
- 2026-12-02 (PR 4, review): the threshold is a share of all lines, so adding uncopied code leaves room for later copies (the web threshold
  is 8.2%). Accepted: it is the measured starting point and the docs now say "raises the share" instead of "copies more code". Lowering the
  thresholds as code is cleaned up is the ratchet. Code copied between apps (`safe-fetch.ts`, inlined `db/` and `types/`) is out of scope
  because the check runs per app. The `migrations` ignore was removed from the four `.jscpd.json` files: migrations are outside `src`.
- 2026-12-03 (final PR): #169, #170, #171 and #173 were merged into their stack branches, not `main`; one pull request brings them in. The
  Linear ticket fix (#173: GraphQL variables, tolerant JSON parse, with tests) is outside the lint scope and rides in it. The ceiling
  exception in `CLAUDE.md` now says it covers each rule's adoption even when several land together.
