---
stage: plan
status: draft            # draft | approved | in-progress | done | superseded
spec: ./spec.md
intent: ./intent.md
author: <name>
created: YYYY-MM-DD
branch: <git branch>
---

# Plan: <short title>

<Two to four plain sentences: what this plan does and why. No file paths. This is what the owner approves.>

## Execution detail

### Files that change
- `path/to/file.ts` (new | modified): <one line>

### Order of work
1. <bounded step>. Verify: <command or check>
2. <bounded step>. Verify: <command or check>

### Pull requests
<For a multi-phase unit: one line per PR, which steps it carries, what gates it. A small unit ships as one PR; say so.>

### Risks and mitigations
- <risk> -> <mitigation>

### Proof
- Tests: <which tests prove which requirement>
- Manual: <what to run and what to expect>

## Deviations log
<Append an entry whenever implementation departs from the steps above. Commit it with the code.>
- YYYY-MM-DD: <what changed and why>
