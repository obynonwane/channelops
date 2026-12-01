---
stage: plan
status: in-progress
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-11-30
branch: feat/dev-076-routes-through-repositories
---

# Plan: Route queries move into repositories

Nineteen pull requests, smallest and best-tested first. The first carries the documents and the ADR; then 17 files of one to
three queries; then the middle files by domain; then the large files one at a time, `admin.ts` last; then the lint rule flips to
an error. Each pull request changes no behavior and lowers the api lint ceiling.

## Execution detail

### Files that change
- `api/src/repositories/*.ts` (new and modified) and `api/src/repositories/admin/*.ts` (new): the moved queries.
- `api/src/routes/**` (modified, 83 files): queries replaced by repository calls.
- `api/src/__tests__/*.test.ts` (new): a test for each untested route before its queries move (requirement 7).
- `api/package.json` (modified each PR): `--max-warnings` lowered; `api/eslint.config.mjs` (modified in the last PR).
- `docs/adr/0017-repositories-own-queries-and-tenant-scope.md` and `docs/adr/README.md`: Proposed to Accepted in PR 1.
- `CLAUDE.md`, `REVIEW.md` (modified in PR 1 and the last PR).
- `docs/work/DEV-076-routes-through-repositories/notes/baseline.md` and `review.md` (new, updated each PR).

### Order of work
1. PR 1: documents, ADR 0017 Accepted, `CLAUDE.md` pointer. Verify: `prd-html` and docs checks green; no code change.
2. PR 2: batch A (17 files, 0 to 3 queries). Verify: `cd api && npm run typecheck && npm run lint` and the CI api job; the ceiling is lowered by the removed route-import warnings.
3. PRs 3 to 6: batch B in four pull requests by domain. Verify as above; the untested routes in B (approval-availability, archive, branded-reach, monitor-partner-mappings, presence, resend-webhook, saml, whatsapp-templates) get their tests first.
4. PRs 7 to 10: batch C in four pull requests by domain. Untested in C: agent-triggers, ask, crm, mcp, monitor-rules, sms-registration, whatsapp-credits get tests first.
5. PRs 11 to 15: partners, spaces, endpoint-monitors, sms-credits, personalization, one each.
6. PRs 16 to 18: `admin.ts` in three pull requests by section, with `repositories/admin/`.
7. PR 19: the route rule becomes an error; `CLAUDE.md` and `REVIEW.md` updated. Verify: adding a database import to a route fails `lint (api)` (shown once, reverted).

### Pull requests
- Each PR: `ci` green (api tests against the CI Postgres), `/code-review` applying `REVIEW.md` with the tenant-isolation check on every moved query, then merge. PR 1 branched from `main`; every later PR branched from `main` after the previous merge.
- Gate on the order: a PR is not started until the previous one is merged, so the ceiling only falls and conflicts stay small.

### Risks and mitigations
- A moved query loses or loosens its `orgId` condition (tenant leak) -> `orgId` is a required argument, the condition is copied unchanged, each review checks each query, and untested routes get a test first.
- A mock in an existing test no longer matches after a move (as happened with the cycle fix in DEV-074) -> only mock setup may change, named in the PR, never an assertion.
- Merge conflicts with feature work in the same route files -> small batches, merged one after another.
- CI minutes -> the api job and the emulated api image build run on each PR (about 10 minutes); the path filter limits builds to the api image.
- The api tests cannot run locally without Postgres -> CI is the gate; no PR is merged on typecheck alone.

### Proof
- Tests: the existing api suite passes unchanged after every PR; each previously untested route has a test that fails if its query is removed.
- Manual: per PR, the ceiling before and after in `notes/baseline.md`; in PR 19, a route importing the database fails lint.

## Deviations log
- 2026-11-30: PR 1 also narrows the route lint rule (routes may import `database.js` to obtain the handle) and lowers the api ceiling from 347 to 264, because the 83 `database.js` imports are not queries. Recorded in the spec's corrections, ADR 0017 and ADR 0016's later changes. Not a real improvement: nothing was moved.
- 2026-11-30: PR 1 shipped inside a combined pull request with three small, unrelated fixes (the migration round trip, the home-page fix and the test-database guard), at the owner's request, so one CI run covers all of them while Actions minutes were short. This departs from "one purpose per branch" (CONTRIBUTING.md); the commits stay separate and each is individually revertible.
- 2026-12-01: The first CI run of the migration round trip failed twice, so two applied migrations' DOWN sections were edited (`0055_restore_email_monthly_cap`, `0054_legacy_max_email_contacts_cleanup`). Both DOWNs were no-ops that left the rollback chain inconsistent. Their UP sections are unchanged and a DOWN only runs on a manual rollback, so no applied behaviour changes; this departs from "never edit an applied migration" and is the only way to make a rollback path work. The round trip now passes in CI.

