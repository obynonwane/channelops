# REVIEW.md

The standard `/code-review` applies to a pull request in this repository (see `CONTRIBUTING.md` step 7). The
reviewer reports findings against these passes. The assistant fixes what holds up and merges once the checks pass (ADR 0023); the owner decides the rest and can merge
any pull request.

## Passes

1. **Issue and scope.** Does the PR link a backlog issue (or say why none is needed)? Does the diff do what the
   issue's acceptance criteria say, with one purpose and nothing unrelated?
2. **Decisions.** Does the diff contradict an accepted ADR in `docs/adr/` or the locked stack in `CLAUDE.md`? A
   change to a settled decision needs its own ADR. A silent contradiction is Important. Does a new ADR appear in
   the index?
3. **Contract stability.** Is the API contract between api and web unchanged, or is the PR marked as needing
   api and web released together? Are environment variable names and ports unchanged, or renamed everywhere
   (`.env.example`, Compose, Ansible)? Does every migration have a working DOWN, avoid editing an applied
   migration, and replay on an empty database?
4. **Correctness.** Does the code do what its tests and comments claim? Check the product rules in
   `CLAUDE.md`: routes handle HTTP only, services hold logic, repositories hold queries (a new route that imports the database, or a raised
   `--max-warnings` ceiling, is Important); `send_at` in UTC; the
   `env` gate between test and production targets; Zod on every external input; no `any`. Does a comment
   contradict the code, restate it, or narrate the change (the comment rules in `CLAUDE.md`)? A comment that
   contradicts the code is Important; the others are Nits. Does a function exceed the length, nesting,
   parameter or cognitive-complexity limit, or hide it behind an `eslint-disable` with no reason? Does the diff
   raise the share of duplicated lines (`npm run duplicates`), or write a Claude model ID or `max_tokens` at a
   call site instead of using `lib/ai-models.ts`? A new offender that a raised ceiling or a disable comment
   hides is Important.
5. **Safety.** Can this put a secret into code, a log, an image or telemetry? Does it open a port, widen the
   security group, or bind a service to something other than `127.0.0.1`? Does it weaken a Trivy rule or add an
   exception without a reason, an owner and an expiry date? Does it make tenants able to see each other's data?
   Does a new route that takes the id of a Space's row skip the Space check (ADR 0028), or answer 403 where an id
   in an unseen Space should answer 404? A route like that is Important.
6. **Tests.** Does every new route, service or sender have a test that would fail if the behavior broke? Was a
   test, type or validator loosened to make a run pass? Was the bug fixed with a test that fails without the fix?
7. **Docs currency.** Do `CLAUDE.md`, `CONTRIBUTING.md`, the `deploy/` docs and each app's `.env.example` still
   describe what the code does? Is a measured number in a doc still true?

A pull request that only reformats (the output of `npm run format`) is reviewed by running `npm run format:check`,
`npm run typecheck` and the tests, not by reading the diff; a logic change hidden in one is Important. Its commit is listed in
`.git-blame-ignore-revs`.

## Severity

- **Important:** a contradicted ADR, a secret leak path, a tenant data leak, a port or firewall opened without a
  stated reason, a migration without a DOWN or one that edits an applied migration, an API contract change
  without a joint release note, a new route or service with no test, a loosened check (including a raised lint ceiling), a missing issue link, a comment that
  contradicts the code.
- **Nit:** naming, comment wording, minor duplication, style. Report at most five nits per review.

Report Important findings first. For each, name the pass it breaks and say what to change.

## Recording the outcome

In the PR, list each finding with a disposition: fixed, accepted (with the reason) or later (with the issue
number). This is the review record that `deploy/EVALUATION.md` summarizes.

## Exclusions

- Generated files: `SAAS_PRD.html` (built from `SAAS_PRD.md`), lockfiles, and Terraform state or plan output.
- `docs/adr/` accepted ADRs: review a new or superseding ADR, not the old text.
