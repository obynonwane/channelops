#!/usr/bin/env bash
# Tests for check-env-example.py. Run: bash tools/ci/test-check-env-example.sh
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/app/src/__tests__"
cd "$tmp"

fail() { echo "FAIL: $1" >&2; exit 1; }

printf "const a = process.env['LISTED_ONE'];\nconst b = process.env.LISTED_TWO;\nconst c = process.env['NODE_ENV'];\n" > app/src/a.ts
printf "LISTED_ONE=\n# LISTED_TWO=x\n" > app/.env.example
python3 "$here/check-env-example.py" app >/dev/null || fail "listed and runtime variables must pass"

printf "const d = process.env['MISSING_ONE'];\n" > app/src/b.ts
if out=$(python3 "$here/check-env-example.py" app); then fail "an unlisted variable must fail"; fi
case "$out" in *MISSING_ONE*src/b.ts*) ;; *) fail "the report must name the variable and the file";; esac
rm app/src/b.ts

printf "const e = process.env['ONLY_IN_TEST'];\n" > app/src/__tests__/t.test.ts
python3 "$here/check-env-example.py" app >/dev/null || fail "test files are not checked"

rm app/.env.example
if python3 "$here/check-env-example.py" app >/dev/null; then fail "a missing .env.example must fail"; fi
echo "ok"
