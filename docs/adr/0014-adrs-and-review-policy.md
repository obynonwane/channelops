# 0014. Decisions are recorded as ADRs and reviewed against REVIEW.md

- Status: Accepted
- Date: 2026-11-29
- Issue: #110

## Context
Decisions were kept in one file, `deploy/DECISIONS.md`, where an entry could be edited in place and a
superseded one left unmarked. Review used `/code-review` with no written standard, so what counted as a blocking
finding was decided case by case. The polyscope repository solves both with ADRs and a `REVIEW.md` (its ADR 0055).

## Decision
Each decision is one numbered file in `docs/adr/`, immutable once Accepted and replaced by a new ADR when it
changes. `REVIEW.md` at the repository root is the standard `/code-review` applies, with Important and Nit
severities. `deploy/DECISIONS.md` becomes a pointer to the ADRs.

## Consequences
The history of why the system looks as it does stays intact, and a review can say which rule a finding breaks.
Cost: a new file and an index line for every decision, and the owner must still judge what counts as a decision.
Not taken from polyscope: the intent, spec and plan documents per unit of work. For one developer the issue and
PR already carry that, so they would be ceremony.

## Alternatives considered
- Keep `DECISIONS.md` and add rules for editing it: nothing stops an in-place rewrite.
- Adopt the full polyscope unit-of-work folders: too heavy for one developer on this project.

## Later changes
The per-unit documents left out here were adopted for multi-PR work by ADR 0015 (2026-11-29). The decision above is unchanged.
