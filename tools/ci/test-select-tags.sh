#!/usr/bin/env bash
# Tests for select-tags.sh: which real tags the publish job gives an image.
# Input (environment): TAGS (newline separated, from docker/metadata-action), SHA (the built commit),
# HEAD_SHA (the commit the branch points at now, empty for a tag or manual run). Output: the tags to apply, one per line.
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PASSED=0
FAILED=0

check() {
  local name="$1" want="$2" got
  got="$(TAGS="$3" SHA="$4" HEAD_SHA="$5" bash "$HERE/select-tags.sh" 2>/dev/null | tr '\n' ' ')"
  if [ "$got" = "$want" ]; then
    PASSED=$((PASSED + 1)); echo "ok   $name"
  else
    FAILED=$((FAILED + 1)); echo "FAIL $name (wanted '$want', got '$got')"
  fi
}

TAGS=$'img:sha-abc1234\nimg:latest'
check "the head commit keeps latest" "img:sha-abc1234 img:latest " "$TAGS" abc1234def abc1234def
check "an older commit loses latest" "img:sha-abc1234 " "$TAGS" abc1234def fff9999aaa
check "no head known (tag or manual run) keeps every tag" "img:sha-abc1234 img:latest " "$TAGS" abc1234def ""
check "a trailing blank line is ignored" "img:v1 " $'img:v1\n\n' abc1234def ""
check "a release tag" "img:v1.2.0 img:sha-abc1234 " $'img:v1.2.0\nimg:sha-abc1234' abc1234def ""

echo
echo "$PASSED passed, $FAILED failed"
[ "$FAILED" -eq 0 ]
