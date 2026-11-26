#!/usr/bin/env bash
# Smoke checks for a running ChannelOps stack. Read-only except the optional job-flow check, which
# touches nothing but a dedicated Redis queue (no database writes, no external calls).
#
#   scripts/smoke.sh                                    # local stack on localhost
#   WEB_URL=https://app.example.com ADMIN_URL=https://admin.example.com API_URL=https://api.example.com \
#     SMOKE_TEST_TOKEN=... scripts/smoke.sh             # cloud, through nginx
#
# Checks: web serves a page, admin serves a page, API liveness (/health), API readiness (/health/ready:
# database + all migrations + redis), and (when SMOKE_TEST_TOKEN is set) the API -> Redis -> worker -> API job flow.
# The job flow needs SMOKE_TEST_ENABLED=true and the same SMOKE_TEST_TOKEN in the api and worker env.
set -u

WEB_URL="${WEB_URL:-http://localhost:3000}"
ADMIN_URL="${ADMIN_URL:-http://localhost:3002}"
API_URL="${API_URL:-http://localhost:3001}"
SMOKE_TEST_TOKEN="${SMOKE_TEST_TOKEN:-}"
JOB_TIMEOUT_SECONDS="${JOB_TIMEOUT_SECONDS:-30}"

fails=0
pass() { printf '  ok    %s\n' "$1"; }
fail() { printf '  FAIL  %s\n' "$1"; fails=$((fails + 1)); }

# status_of <url>  -> HTTP status code (curl itself prints 000 when unreachable); does not follow redirects
status_of() { curl -s -o /dev/null -m 15 -w '%{http_code}' "$1" 2>/dev/null || true; }

echo "web    $WEB_URL"
code=$(status_of "$WEB_URL/")
case "$code" in 200|301|302|303|307|308) pass "GET / -> $code" ;; *) fail "GET / -> $code" ;; esac

echo "admin  $ADMIN_URL"
code=$(status_of "$ADMIN_URL/")
case "$code" in 200|301|302|303|307|308) pass "GET / -> $code" ;; *) fail "GET / -> $code" ;; esac

echo "api    $API_URL"
body=$(curl -s -m 15 "$API_URL/health" 2>/dev/null || true)
if printf '%s' "$body" | grep -q '"status":"ok"'; then pass "GET /health (liveness)"; else fail "GET /health -> ${body:-no response}"; fi

ready_body=$(mktemp)
trap 'rm -f "$ready_body"' EXIT
ready_code=$(curl -s -m 15 -o "$ready_body" -w '%{http_code}' "$API_URL/health/ready" 2>/dev/null || true)
if [ "$ready_code" = "200" ]; then
  pass "GET /health/ready (db, migrations, redis)"
else
  fail "GET /health/ready -> ${ready_code:-000} $(cat "$ready_body" 2>/dev/null)"
fi

if [ -n "$SMOKE_TEST_TOKEN" ]; then
  echo "job flow  API -> Redis -> worker -> API"
  resp=$(curl -s -m 15 -X POST -H "x-smoke-token: $SMOKE_TEST_TOKEN" "$API_URL/internal/smoke/ping" 2>/dev/null || true)
  id=$(printf '%s' "$resp" | sed -n 's/.*"id":"\([0-9a-f-]*\)".*/\1/p')
  if [ -z "$id" ]; then
    fail "enqueue ping -> ${resp:-no response} (is SMOKE_TEST_ENABLED=true on the api?)"
  else
    state=""; deadline=$(( $(date +%s) + JOB_TIMEOUT_SECONDS ))
    while [ "$(date +%s)" -lt "$deadline" ]; do
      out=$(curl -s -m 15 -H "x-smoke-token: $SMOKE_TEST_TOKEN" "$API_URL/internal/smoke/ping/$id" 2>/dev/null || true)
      state=$(printf '%s' "$out" | sed -n 's/.*"state":"\([a-z-]*\)".*/\1/p')
      [ "$state" = "completed" ] && break
      [ "$state" = "failed" ] && break
      sleep 1
    done
    if [ "$state" = "completed" ]; then pass "worker answered ping $id"; else fail "ping $id ended in state '${state:-unknown}' after ${JOB_TIMEOUT_SECONDS}s (is the worker running with SMOKE_TEST_ENABLED=true?)"; fi
  fi
else
  echo "job flow  skipped (set SMOKE_TEST_TOKEN to enable)"
fi

echo
if [ "$fails" -eq 0 ]; then echo "SMOKE PASSED"; else echo "SMOKE FAILED ($fails check(s))"; exit 1; fi
