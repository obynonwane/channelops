# 0012. Branches and pull requests, merged by the owner

- Status: Superseded by 0023
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 12)

## Context
pushing to `main` publishes images. The pull request is where the checks and the review evidence live.

## Decision
Every change is a branch and a pull request, checked by CI and `/code-review`, and merged by the repository owner. Nothing is pushed to `main` directly.

## Consequences
With one developer there is no second human reviewer, and branch protection is not available on a private free-plan repository, so the rule works by agreement. The review record (findings and what was done with each) is kept in `EVALUATION.md`.
