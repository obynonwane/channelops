---
stage: intent
status: draft            # draft | accepted | superseded
author: <name>
created: YYYY-MM-DD
branch: feat/dev-NNN-<slug>
adr: none                # ../../adr/NNNN-<slug>.md once the spec makes or changes a decision, else none
implements: []           # accepted ADRs this unit carries out without changing, e.g. [0013]
external_refs: []        # backlog issue (#NN, DEV-NNN), incident or PRD section
---

# Intent: <short title>

## Problem
<What is wrong or missing today, in two or three sentences. Who feels it.>

## Proposed outcome
<What is true when this is done. Observable, not implementation.>

## Affected users and systems
- Users: <who: operator, partner, org admin, the owner>
- Systems: <apps (web, api, worker, admin), tables, routes, env vars, deploy files, SAAS_PRD.md sections>
- Governing ADRs: <accepted ADRs that constrain this work>

## Constraints
- <hard limits: locked stack, plain-language UI, migration rules, release rule, budget>

## Open questions
- [ ] <question>. Owner: <who>

## Acceptance
<How the owner will judge it. One to three bullets.>
