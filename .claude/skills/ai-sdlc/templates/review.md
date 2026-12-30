---
stage: review
status: open             # open | closed (closed when the unit's last PR merges)
plan: ./plan.md
author: <name>
created: YYYY-MM-DD
---

# Review: <short title>

One section per pull request, appended in order. Passes and severities come from `REVIEW.md` at the repo
root. Disposition: **fix** (addressed on this branch, name the commit), **accept** (kept as is, reason
given), **later** (tracked, name the issue that owns it).

## PR #NNN: <title> (YYYY-MM-DD)

Range reviewed: `<base>..<head>`.

### Important

+---+-------------------+------------------------------------------+-------------------+
| # | Where             | Finding                                  | Disposition       |
+===+===================+==========================================+===================+
| 1 | `path/to/file.ts` | <what is wrong and the concrete failure> | **fix**: <commit> |
+---+-------------------+------------------------------------------+-------------------+

### Nits (at most five)

+---+-------+---------+-------------+
| # | Where | Finding | Disposition |
+===+=======+=========+=============+
| 1 |       |         |             |
+---+-------+---------+-------------+

### Process

- <deviations logged late, tests edited in a fix commit, plan and diff mismatches, or "none">
