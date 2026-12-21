## What and why

<!-- One or two sentences. What changed, and what problem it solves. -->

## Backlog

<!-- Refs #NN   (the issue NUMBER, not the DEV number; use "Closes" only when every acceptance criterion is met).
     Every PR links an issue. No issue yet? Create it first (see CONTRIBUTING.md step 1), or write a line
     "No issue: <reason>". The process check fails a body with neither. -->

Refs #

## Checks run

- [ ] Branched from an up-to-date `main` (pulled first), one purpose in this PR
- [ ] `npm run typecheck` passes for every app I touched (api, web, worker, admin)
- [ ] `npm test` passes for api / worker / web where I changed them
- [ ] API tests were NOT run against a hosted or production database
- [ ] New route, service or sender has a test file
- [ ] If this is a bug fix: the failing test is its own commit, before the fix (and the failing run is shown below)
- [ ] If I added or re-laid-out a page: checked in a browser (light mode). Copy or wiring changes covered by component tests: no browser check, say so
- [ ] If I added a migration: it has a working DOWN and replays on an empty database

## Release impact

- [ ] None, or safe to deploy on its own
- [ ] API contract changed: **api and web must be released together** (same tag)
- [ ] Needs a new or changed environment variable, documented in the app's `.env.example`
- [ ] Needs a database migration

## Not verified

<!-- Be honest: anything you could not test, and why. -->

## Decisions

- [ ] No new or changed architectural decision, or I added an ADR in `docs/adr/` (and its index line)

## Review

- [ ] I ran `/code-review` (it applies `REVIEW.md`) and handled the findings (fixed, accepted with a reason, or later with an issue)
