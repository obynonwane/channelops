#!/usr/bin/env bash
# Tests for .claude/hooks/guard-git.sh. Each case feeds the hook the JSON a Bash tool call would send and asserts the
# exit code: 0 lets the command run, 2 blocks it.
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOOK="$HERE/../../.claude/hooks/guard-git.sh"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
PASSED=0
FAILED=0

(
  cd "$WORK" &&
    git init -q -b main &&
    git config user.email t@example.com &&
    git config user.name t &&
    git config commit.gpgsign false &&
    echo base >README.md &&
    git add -A &&
    git commit -q -m base
)

mkdir -p "$WORK/bin"
cat >"$WORK/bin/gh" <<'GH'
#!/bin/sh
echo "$@" >>"$GH_LOG"
case "$FAKE_GH_RC" in
  0) printf 'build\tpass\t1m\turl\nlint\tskipping\t0\turl\n' ;;
  8) printf 'build\tpending\t0\turl\n' ;;
  1) printf 'lint\tfail\t1m\turl\n' ;;
  *) echo 'gh: not signed in' ;;
esac
exit "${FAKE_GH_RC:-0}"
GH
chmod +x "$WORK/bin/gh"
export GH_LOG="$WORK/gh.log"

# Runs a command with the stand-in gh, whose checks exit with code $1.
runmerge() {
  (
    cd "$WORK"
    git checkout -q fix/x 2>/dev/null || git checkout -q -b fix/x
    : >"$GH_LOG"
    python3 -c 'import json,sys; print(json.dumps({"tool_input": {"command": sys.argv[1]}}))' "$2" | PATH="$WORK/bin:$PATH" FAKE_GH_RC="$1" bash "$HOOK" >/dev/null 2>&1
    echo $?
  )
}

run() {
  (
    cd "$WORK"
    git checkout -q "$1" 2>/dev/null || git checkout -q -b "$1"
    python3 -c 'import json,sys; print(json.dumps({"tool_input": {"command": sys.argv[1]}}))' "$2" | bash "$HOOK" >/dev/null 2>&1
    echo $?
  )
}

expect() {
  if [ "$3" -eq "$2" ]; then
    PASSED=$((PASSED + 1))
    echo "ok   $1"
  else
    FAILED=$((FAILED + 1))
    echo "FAIL $1 (wanted exit $2, got $3)"
  fi
}

expect "commit on feat/ with no issue number" 2 "$(run feat/x 'git commit -m "feat: thing"')"
expect "commit on fix/ with no issue number" 2 "$(run fix/x 'git add -A && git commit -m "fix: thing"')"
expect "commit on chore/ with no issue number" 2 "$(run chore/x 'git commit -m "chore: thing"')"
expect "commit with the issue number" 0 "$(run fix/x 'git commit -m "fix: thing (#184)"')"
expect "commit with the number in a heredoc message" 0 "$(run fix/x "git commit -m \"\$(cat <<'EOF'
fix: thing (#184)

- bullet
EOF
)\"")"
expect "amend that keeps the message" 0 "$(run fix/x 'git commit --amend --no-edit')"
expect "amend with a new message and no number" 2 "$(run fix/x 'git commit --amend -m "fix: other"')"
expect "commit on main is not this hook's business" 0 "$(run main 'git commit -m "x"')"
expect "git commit-tree is not a commit" 0 "$(run fix/x 'git commit-tree HEAD^{tree} -m x')"
expect "merging with every check green" 0 "$(runmerge 0 'gh pr merge 184 --merge --delete-branch')"
expect "merging with the flags before the number" 0 "$(runmerge 0 'gh pr merge --merge --delete-branch 184')"
expect "merging after another command" 0 "$(runmerge 0 'cd api && gh pr merge 1 --merge')"
expect "merging with a quoted number" 0 "$(runmerge 0 'gh pr merge "184" --merge')"
expect "merging while a check is running" 2 "$(runmerge 8 'gh pr merge 184 --merge')"
expect "merging while a check failed" 2 "$(runmerge 1 'gh pr merge 184 --merge')"
expect "merging when gh cannot read the checks" 2 "$(runmerge 4 'gh pr merge 184 --merge')"
expect "merging with the admin flag even when green" 2 "$(runmerge 0 'gh pr merge 184 --admin')"
expect "merging without saying which pull request" 2 "$(runmerge 0 'gh pr merge --merge')"
runmerge 0 'gh pr merge --merge --delete-branch -R o/r 184' >/dev/null
expect "the repository is passed to the checks" 0 "$(grep -q 'pr checks 184 -R o/r' "$GH_LOG" && echo 0 || echo 1)"
expect "a mention of the merge command in a string" 0 "$(run fix/x 'echo "do not run gh pr merge"')"
expect "applying the no-test-needed label" 2 "$(run fix/x 'gh pr edit 5 --add-label no-test-needed')"
expect "applying the label through the API" 2 "$(run fix/x "gh api repos/o/r/issues/5/labels -f 'labels[]=no-test-needed'")"
expect "a commit message that mentions the label" 0 "$(run fix/x 'git commit -m "docs: explain no-test-needed (#184)"')"
expect "reading the repository" 0 "$(run fix/x 'git status && git log --oneline')"
expect "searching for the words" 0 "$(run fix/x 'grep -rn "git commit" docs')"

expect "commenting that names the label" 0 "$(run fix/x 'gh pr comment 5 --body "no test possible; owner may add no-test-needed"')"
expect "creating a PR whose body names the label" 0 "$(run fix/x 'gh pr create --title t --body "explains no-test-needed"')"
expect "applying the label with -l" 2 "$(run fix/x 'gh pr edit 5 -l no-test-needed')"
expect "commit with git -C and no number" 2 "$(run fix/x 'git -C . commit -m "fix: thing"')"
expect "commit with git -c and no number" 2 "$(run fix/x 'git -c user.name=x commit -m "fix: thing"')"
expect "a message that mentions amend and no-edit" 2 "$(run fix/x 'git commit -m "fix: thing --amend --no-edit"')"
expect "a commit chained before an amend" 2 "$(run fix/x 'git commit -m "fix: thing" && git commit --amend --no-edit')"
expect "new branch then commit in one command" 2 "$(run main 'git checkout -b fix/y && git commit -m "fix: thing"')"
expect "new branch then commit with the number" 0 "$(run main 'git checkout -b fix/y && git commit -m "fix: thing (#184)"')"

invalid="$(cd "$WORK" && printf 'not json' | bash "$HOOK" >/dev/null 2>&1; echo $?)"
expect "input that is not JSON passes" 0 "$invalid"

echo
echo "$PASSED passed, $FAILED failed"
[ "$FAILED" -eq 0 ]
