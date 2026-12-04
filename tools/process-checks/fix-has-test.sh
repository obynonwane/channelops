#!/usr/bin/env bash
# A fix/ pull request that changes source code must change a test, and the first commit that changes a test must come
# before the first commit that changes source. Run from inside the repository.
# Input (environment): HEAD_REF (branch name), LABELS (comma or newline separated), BASE (default origin/main), HEAD (default HEAD).
# This proves the order of the commits. It cannot prove the test failed before the fix.
set -u

BASE="${BASE:-origin/main}"
HEAD="${HEAD:-HEAD}"

case "${HEAD_REF:-}" in
  fix/*) ;;
  *)
    echo "fix has test first: skipped, not a fix/ branch"
    exit 0
    ;;
esac

if printf '%s\n' "${LABELS:-}" | tr ',' '\n' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' | grep -Fxq 'no-test-needed'; then
  echo "fix has test first: skipped, the no-test-needed label is on"
  exit 0
fi

is_test() {
  case "$1" in
    */__tests__/* | *.test.ts | *.test.tsx | *.spec.ts | *.spec.tsx) return 0 ;;
    *) return 1 ;;
  esac
}

is_source() {
  case "$1" in
    api/src/* | worker/src/* | web/src/* | admin/src/*) is_test "$1" && return 1 || return 0 ;;
    *) return 1 ;;
  esac
}

has_source=0
while IFS= read -r -d '' file; do
  if is_source "$file"; then has_source=1; fi
done < <(git diff --name-only -z "$BASE...$HEAD")

if [ "$has_source" -eq 0 ]; then
  echo "fix has test first: no source file changed, nothing to test"
  exit 0
fi

index=0
first_test=0
first_source=0
for commit in $(git log --reverse --no-merges --format=%H "$BASE..$HEAD"); do
  index=$((index + 1))
  touched_test=0
  touched_source=0
  while IFS= read -r -d '' file; do
    if is_test "$file"; then touched_test=1; fi
    if is_source "$file"; then touched_source=1; fi
  done < <(git diff-tree --no-commit-id --name-only -r -z --root "$commit")
  if [ "$touched_test" -eq 1 ] && [ "$first_test" -eq 0 ]; then first_test=$index; fi
  if [ "$touched_source" -eq 1 ] && [ "$first_source" -eq 0 ]; then first_source=$index; fi
done

if [ "$first_test" -eq 0 ]; then
  echo "fix has test first: this fix changes source code but no test file." >&2
  echo "Add a test that fails without the fix, committed before the fix. If none is possible, the owner can add the no-test-needed label." >&2
  exit 1
fi

if [ "$first_source" -eq 0 ]; then
  echo "fix has test first: the source change arrives only through a merge, so the order cannot be checked; a test file is present"
  exit 0
fi

if [ "$first_test" -ge "$first_source" ]; then
  echo "fix has test first: the first commit that changes a test (number $first_test) is not before the first commit that changes source (number $first_source)." >&2
  echo "Commit the failing test on its own first, then the fix. A commit that changes both counts as the same commit." >&2
  exit 1
fi

echo "fix has test first: the test (commit $first_test) comes before the fix (commit $first_source)"
exit 0
