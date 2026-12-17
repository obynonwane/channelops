# 0023. The assistant merges a pull request once the checks pass

- Status: Accepted
- Date: 2026-12-17
- Issue: #289 (decided by the owner in chat on 2026-12-17)

## Context
ADR 0012 says every change is a branch and a pull request, checked by CI and `/code-review`, and merged by the repository owner, and the assistant never merges. With one developer and no branch protection (a private free-plan repository) that rule worked by agreement and by a hook. The owner now merges every green pull request the assistant opens without changing anything, so the step adds delay and no decision. Several pull requests wait in a row, and a fix that unblocks the others (for example a security advisory) waits for the owner to be at the keyboard.

## Decision
The assistant merges a pull request it opened, with `gh pr merge --merge --delete-branch`, when all of these hold:
- every check is green (`gh pr checks` exits 0; skipped jobs count as passing), none pending;
- `/code-review` has run on the final commits and the findings are fixed, or accepted with a reason, in a `## /code-review` comment on the pull request;
- the pull request links its issue (`Refs`, `Closes` or `No issue: <reason>`);
- the pull request asks the owner nothing: no open question, no stage gate waiting for the owner (accept intent, accept spec, approve plan), and no step the owner must do first, such as checking live data before a migration that deletes it.

It never uses `--admin` to get past a check, never pushes to `main`, never applies the `no-test-needed` label (the owner decides that), and never tags a release or deploys (a release needs the owner's explicit approval, as before). After a merge the assistant pulls `main`, and ticks and closes the issue when the pull request completes it. A pull request that does not meet the conditions waits for the owner, as it did before.

## Alternatives considered
- **Keep the owner as the only merger (ADR 0012).** Keeps a human between the assistant and `main`, but the owner changes nothing before merging a green pull request, and unrelated fixes queue behind each other.
- **The owner opts in per pull request** (a label or a comment). Keeps a human decision, but it is the same waiting step with more ceremony.
- **GitHub auto-merge with branch protection.** Not available on a private free-plan repository, which is also why ADR 0012 worked by agreement.

## Consequences
The separation of duties in ADR 0012 is replaced by the checks and the recorded review: the author, the `/code-review` run and the merge are now the same assistant, and CI is the only independent gate. The review record on the pull request and the Trivy, secret and process checks carry the rest. `.claude/hooks/guard-git.sh` no longer blocks `gh pr merge` outright. It requires the pull request number, blocks `--admin`, and allows the merge only when `gh pr checks` for that pull request (and repository, with `-R`) exits 0. Only that is enforced mechanically: that the review is recorded, the issue is linked and the pull request asks the owner nothing rest on this decision and on the `process` check. The hook matches command text, so it guards against forgetting and is not a security boundary. The owner can still merge any pull request, and can withdraw this decision with a new ADR.
