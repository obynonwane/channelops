# 0015. Multi-PR product work follows the ai-sdlc stages

- Status: Accepted
- Date: 2026-11-29
- Issue: #112

## Context
ADR 0014 adopted ADRs and `REVIEW.md` and left out polyscope's per-unit intent, spec and plan documents, judging them
too heavy for one developer. The product is still being built, and a feature that spans several PRs needs a place
to record what it is for, what was agreed, and what was planned before code is written.

## Decision
Work that spans more than one PR, or that makes or changes an architectural decision, follows the six stages in
`.claude/skills/ai-sdlc/SKILL.md` and keeps `intent.md`, `spec.md`, `plan.md` and `review.md` in
`docs/work/DEV-NNN-<slug>/`, on one branch, with the owner accepting the intent, the spec and the plan as commits.
Everything smaller stays PR-only and gets no folder.

## Consequences
Product features have a written intent, a spec read against `SAAS_PRD.md` and a plan before code, and the review
record sits beside them. Cost: three documents to write and accept per large feature. The threshold is the
control on that cost, and the owner decides which side of it a piece of work is on.

## Alternatives considered
- Keep PR-only for everything (ADR 0014): no record of intent or plan for multi-PR features.
- Copy polyscope's version unchanged: its folders live beside the ADRs and share their numbers; ChannelOps keys
  the folder to the backlog issue's DEV id instead, which already identifies the work.
