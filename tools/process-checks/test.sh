#!/usr/bin/env bash
# Tests for the pull request process checks. Each case builds its own input and asserts the exact exit code:
# 0 means the check passed, 1 means it failed the pull request. Any other code (a missing script, a crash) fails the case.
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
PASSED=0
FAILED=0

expect() {
  if [ "$3" -eq "$2" ]; then
    PASSED=$((PASSED + 1))
    echo "ok   $1"
  else
    FAILED=$((FAILED + 1))
    echo "FAIL $1 (wanted exit $2, got $3)"
  fi
}

cat >"$WORK/lookup.sh" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  183|184) echo issue ;;
  99) echo pr ;;
  503) echo error ;;
  *) exit 1 ;;
esac
EOF
chmod +x "$WORK/lookup.sh"

issue() {
  PR_BODY="$1" PR_AUTHOR="${2:-obynonwane}" ISSUE_LOOKUP="$WORK/lookup.sh" bash "$HERE/issue-link.sh" >/dev/null 2>&1
  echo $?
}

echo "== issue link"
expect "no link" 1 "$(issue 'Fixes a bug.')"
expect "Refs #184" 0 "$(issue 'Refs #184')"
expect "lowercase closes #184" 0 "$(issue 'closes #184')"
expect "Resolves #183 among other text" 0 "$(issue "Some text.
Resolves #183
More text.")"
expect "link to a pull request number" 1 "$(issue 'Refs #99')"
expect "link to a number that does not exist" 1 "$(issue 'Refs #5555')"
expect "link only inside an HTML comment" 1 "$(issue '<!-- Refs #184 -->')"
expect "link only inside a multi-line HTML comment" 1 "$(issue "<!-- Refs
#184 -->")"
expect "template placeholder Refs #NN" 1 "$(issue 'Refs #NN')"
expect "bare DEV id" 1 "$(issue 'Implements DEV-085')"
expect "No issue with a reason" 0 "$(issue 'No issue: typo in a doc')"
expect "No issue with no reason" 1 "$(issue 'No issue:')"
expect "dependabot with an empty body" 0 "$(issue '' 'dependabot[bot]')"

expect "word ending in a keyword (prefs #184)" 1 "$(issue 'Updated user prefs #184')"
expect "word ending in a keyword (suffixes #183)" 1 "$(issue 'suffixes #183')"
expect "word ending in a keyword (bugfixes #184)" 1 "$(issue 'bugfixes #184')"
expect "keyword after a bullet" 0 "$(issue '- Refs #184')"
lookup_failure="$(PR_BODY='Refs #503' PR_AUTHOR=obynonwane ISSUE_LOOKUP="$WORK/lookup.sh" bash "$HERE/issue-link.sh" 2>&1 >/dev/null | grep -c 'could not look up')"
expect "a failed lookup says so, not 'not an issue'" 1 "$lookup_failure"

new_repo() {
  REPO="$WORK/repo-$1"
  mkdir -p "$REPO"
  (
    cd "$REPO" &&
      git init -q -b main &&
      git config user.email t@example.com &&
      git config user.name t &&
      git config commit.gpgsign false &&
      echo base >README.md &&
      git add -A &&
      git commit -q -m base
  )
}

add() {
  msg="$1"
  shift
  for f in "$@"; do
    mkdir -p "$(dirname "$f")"
    echo "$RANDOM $f" >>"$f"
  done
  git add -A
  git commit -q -m "$msg"
}

fixcheck() {
  (cd "$REPO" && HEAD_REF="$1" LABELS="${2:-}" BASE=main bash "$HERE/fix-has-test.sh" >/dev/null 2>&1)
  echo $?
}

echo "== fix has test first"

new_repo a
(cd "$REPO" && git checkout -q -b feat/x && add src api/src/a.ts)
expect "a feat branch with no test is not checked" 0 "$(fixcheck feat/x)"

new_repo b
(cd "$REPO" && git checkout -q -b fix/x && add src api/src/a.ts)
expect "fix with source and no test" 1 "$(fixcheck fix/x)"

new_repo c
(cd "$REPO" && git checkout -q -b fix/x && add both api/src/a.ts api/src/__tests__/a.test.ts)
expect "test and fix in the same commit" 1 "$(fixcheck fix/x)"

new_repo d
(cd "$REPO" && git checkout -q -b fix/x && add test api/src/__tests__/a.test.ts && add fix api/src/a.ts)
expect "test committed before the fix" 0 "$(fixcheck fix/x)"

new_repo e
(cd "$REPO" && git checkout -q -b fix/x && add fix api/src/a.ts && add test api/src/__tests__/a.test.ts)
expect "test committed after the fix" 1 "$(fixcheck fix/x)"

new_repo f
(cd "$REPO" && git checkout -q -b fix/x && add fix worker/src/a.ts)
expect "no test but the no-test-needed label" 0 "$(fixcheck fix/x 'no-test-needed')"
expect "label among others, comma separated" 0 "$(fixcheck fix/x 'bug, no-test-needed')"
expect "a similar label does not count" 1 "$(fixcheck fix/x 'no-test-needed-yet')"

new_repo g
(cd "$REPO" && git checkout -q -b fix/x && add docs docs/guide.md .github/workflows/ci.yml)
expect "fix that changes no source file" 0 "$(fixcheck fix/x)"

new_repo h
(cd "$REPO" && git checkout -q -b fix/x && add test api/src/__tests__/a.test.ts && add docs docs/guide.md && add fix api/src/a.ts)
expect "test, then docs, then the fix" 0 "$(fixcheck fix/x)"

new_repo i
(cd "$REPO" && git checkout -q -b fix/x && add test api/src/__tests__/a.test.ts && add fix api/src/a.ts &&
  git checkout -q main && add other api/src/other.ts && git checkout -q fix/x && git merge -q --no-edit main)
expect "a merge of main into the branch is ignored" 0 "$(fixcheck fix/x)"

new_repo j
(cd "$REPO" && git checkout -q -b fix/x && add test web/src/components/box.test.tsx && add fix web/src/components/box.tsx)
expect "a .test.tsx file counts as a test" 0 "$(fixcheck fix/x)"

new_repo k
(cd "$REPO" && git checkout -q -b fix/x && add test admin/src/__tests__/a.ts && add fix admin/src/a.ts)
expect "a file under __tests__ counts as a test" 0 "$(fixcheck fix/x)"

new_repo l
(cd "$REPO" && git checkout -q -b fix/x && add test api/src/a.spec.ts && add fix api/src/a.ts)
expect "a .spec.ts file counts as a test" 0 "$(fixcheck fix/x)"

new_repo m
(cd "$REPO" && git checkout -q -b fix/x && add fix api/src/é.ts)
expect "a source file with a non-ASCII name is still source" 1 "$(fixcheck fix/x)"

echo
echo "$PASSED passed, $FAILED failed"
[ "$FAILED" -eq 0 ]
