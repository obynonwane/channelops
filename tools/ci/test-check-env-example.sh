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

printf "const { DESTRUCTURED_ONE, X: y = 1 } = process.env;\n" > app/src/c.ts
if out=$(python3 "$here/check-env-example.py" app); then fail "a destructured read must fail"; fi
case "$out" in *DESTRUCTURED_ONE*) ;; *) fail "destructured variable not reported";; esac
rm app/src/c.ts

printf "const env = process.env;\nconst z = env['ALIAS_ONE'];\n" > app/src/d.ts
if out=$(python3 "$here/check-env-example.py" app); then fail "an alias read must fail"; fi
case "$out" in *ALIAS_ONE*) ;; *) fail "alias variable not reported";; esac
rm app/src/d.ts

printf "const f = process.env['SPEC_ONLY'];\n" > app/src/e.spec.tsx
python3 "$here/check-env-example.py" app >/dev/null || fail "spec files are not checked"
rm app/src/e.spec.tsx

printf "LISTED_ONE=\n# LISTED_TWO=x\nLISTED_ONE=other\n" > app/.env.example
if out=$(python3 "$here/check-env-example.py" app); then fail "an active line set twice must fail"; fi
case "$out" in *"LISTED_ONE 2 times"*) ;; *) fail "the duplicate must be named";; esac
printf 'LISTED_ONE=ChannelOps <a@b.c>\n# LISTED_TWO=x\n  LISTED_ONE="x y" # c\n' > app/.env.example
if python3 "$here/check-env-example.py" app >/dev/null; then fail "a duplicate with spaces in the value must fail"; fi
printf "LISTED_ONE=a\n# LISTED_ONE=b\n#   LISTED_ONE=production -> prose\n# LISTED_TWO=x\n# LISTED_TWO=y\n" > app/.env.example
python3 "$here/check-env-example.py" app >/dev/null || fail "commented lines and prose are not duplicates"

rm app/.env.example
if python3 "$here/check-env-example.py" app >/dev/null; then fail "a missing .env.example must fail"; fi
echo "ok"
