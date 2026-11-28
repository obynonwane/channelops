#!/usr/bin/env bash
# Smoke checks for the monitoring stack, run on the server (everything is bound to 127.0.0.1).
# Waits for the first scrapes, then checks: every target is up, host CPU, memory and disk are being collected,
# the three services answer their health probe, the alert rules are loaded, Alertmanager is ready, and logs flow to Loki (a deliberate error is found by a query, credentials
# and email addresses are removed, labels and timestamps are right). It writes ONE test line from a short-lived container (removed afterwards)
# and makes ONE request for a page that does not exist; nothing else is changed.
#
#   /opt/channelops/scripts/monitoring-smoke.sh
#   PROM_URL=http://127.0.0.1:9090 AM_URL=http://127.0.0.1:9093 WAIT_SECONDS=90 monitoring-smoke.sh
set -u

PROM_URL="${PROM_URL:-http://127.0.0.1:9090}"
AM_URL="${AM_URL:-http://127.0.0.1:9093}"
WAIT_SECONDS="${WAIT_SECONDS:-120}"
PROBE_TARGETS="${PROBE_TARGETS:-http://api:3001/health/ready http://web:3000/ http://admin:3002/}"
NPROBE=$(echo "$PROBE_TARGETS" | wc -w | tr -d ' ')

fails=0
pass() { printf '  ok    %s\n' "$1"; }
fail() { printf '  FAIL  %s\n' "$1"; fails=$((fails + 1)); }

command -v jq >/dev/null 2>&1 || { echo "jq is required" >&2; exit 2; }

# instant query -> the JSON result array ([] when nothing or on error)
q() { curl -s -m 10 --get --data-urlencode "query=$1" "$PROM_URL/api/v1/query" | jq -c '.data.result // []' 2>/dev/null || echo '[]'; }

# Wait for the first scrape of every job: Prometheus starts empty.
deadline=$(( $(date +%s) + WAIT_SECONDS ))
while [ "$(date +%s)" -lt "$deadline" ]; do
  n=$(q 'count(up)' | jq -r '.[0].value[1] // "0"')
  p=$(q 'count(probe_success{job="services"})' | jq -r '.[0].value[1] // "0"')
  # the CPU figure is a rate over 1 minute, so it needs a second scrape: wait for it as well
  c=$(q '100 - avg(rate(node_cpu_seconds_total{mode="idle"}[1m])) * 100' | jq -r '.[0].value[1] // empty')
  [ "${n%.*}" -ge 5 ] 2>/dev/null && [ "${p%.*}" -ge "$NPROBE" ] 2>/dev/null && [ -n "$c" ] && break
  sleep 5
done

echo "prometheus  $PROM_URL"
total=$(q 'count(up)' | jq -r '.[0].value[1] // "0"')
down=$(q 'count(up == 0)' | jq -r '.[0].value[1] // "0"')
if [ "${total%.*}" -ge 5 ] 2>/dev/null && [ "${down%.*}" = 0 ]; then pass "all $total scrape targets are up"
else fail "scrape targets: $total found, $down down"; fi

cpu=$(q '100 - avg(rate(node_cpu_seconds_total{mode="idle"}[1m])) * 100' | jq -r '.[0].value[1] // empty')
mem=$(q '100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)' | jq -r '.[0].value[1] // empty')
dsk=$(q '100 * (1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"})' | jq -r '.[0].value[1] // empty')
for pair in "cpu:$cpu" "memory:$mem" "disk:$dsk"; do
  name="${pair%%:*}"; val="${pair#*:}"
  if [ -n "$val" ]; then pass "host $name is collected ($(printf '%.0f' "$val")% used)"; else fail "host $name is not being collected"; fi
done

for svc in $PROBE_TARGETS; do
  v=$(q "probe_success{job=\"services\",instance=\"$svc\"}" | jq -r '.[0].value[1] // empty')
  if [ "$v" = 1 ]; then pass "service health probe ok: $svc"; else fail "service health probe failing or missing: $svc (value '${v:-none}')"; fi
done

rules=$(curl -s -m 10 "$PROM_URL/api/v1/rules" | jq -r '[.data.groups[].rules[]|select(.type=="alerting")]|length' 2>/dev/null || echo 0)
if [ "${rules:-0}" -ge 4 ]; then pass "$rules alert rules are loaded"; else fail "alert rules loaded: ${rules:-0} (expected at least 4)"; fi

echo "alertmanager  $AM_URL"
if [ "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$AM_URL/-/ready")" = 200 ]; then pass "alertmanager is ready"; else fail "alertmanager is not ready"; fi
conn=$(curl -s -m 10 "$PROM_URL/api/v1/alertmanagers" | jq -r '.data.activeAlertmanagers|length' 2>/dev/null || echo 0)
if [ "${conn:-0}" -ge 1 ]; then pass "prometheus is connected to alertmanager"; else fail "prometheus has no active alertmanager"; fi

# ---- logs (Loki) ----------------------------------------------------------------------------------------------------
LOKI_URL="${LOKI_URL:-http://127.0.0.1:3100}"
API_HOST="${API_HOST:-api.channelops.gatrevo.com}"
echo "loki  $LOKI_URL"
if [ "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$LOKI_URL/ready")" = 200 ]; then pass "loki is ready"; else fail "loki is not ready"; fi

# limits_config.retention_period (Loki prints 168h as 1w); the table_manager section has its own retention_period (0s), so read the right block
ret=$(curl -s -m 10 "$LOKI_URL/config" | awk '/^limits_config:/{f=1;next} /^[a-z_]+:/{f=0} f&&/^  retention_period:/{print $2; exit}')
EXPECT_RETENTION="${EXPECT_RETENTION:-^(1w|168h|7d)$}"
if echo "$ret" | grep -Eq "$EXPECT_RETENTION"; then pass "log retention is $ret"; else fail "log retention is '${ret:-unknown}', expected to match $EXPECT_RETENTION"; fi

# loki query: $1 = LogQL, prints the JSON result array of the last 10 minutes
lq() {
  local now; now=$(date +%s)
  curl -s -m 15 --get --data-urlencode "query=$1" --data-urlencode "limit=20" \
    --data-urlencode "start=$(( (now - 600) ))000000000" --data-urlencode "end=$(( now + 60 ))000000000" \
    "$LOKI_URL/loki/api/v1/query_range" | jq -c '.data.result // []' 2>/dev/null || echo '[]'
}

marker="monitoring-smoke-$(date +%s)"
# 1. a deliberate error: a request for a page that does not exist, through nginx (the API's host name on port 80)
curl -s -m 10 -o /dev/null -H "Host: $API_HOST" "http://127.0.0.1/${marker}-notfound" || true
# 2. a log line with fake credentials. Written by a short-lived container labelled as service "smoke": a process cannot write
#    to another container's stdout (the container runtime denies it), and this leaves the real services untouched.
redis_c=$(docker ps --filter label=com.docker.compose.service=redis --format '{{.Image}}' 2>/dev/null | head -1)   # an image already on the host
smoke_line="$marker password=hunter2 Bearer abc.def.ghi contact@example.com {\"password\":\"jsonSecret1\"} https://api.telegram.org/bot123456789:TelegramSECRET1234567890abc/sendMessage"
if [ -n "$redis_c" ]; then
  docker rm -f channelops-smoke-logger >/dev/null 2>&1
  if ! docker run -d --rm --name channelops-smoke-logger --label com.docker.compose.service=smoke \
        --label com.docker.compose.project=channelops -e SMOKE_LINE="$smoke_line" "$redis_c" \
        sh -c 'echo "$SMOKE_LINE"; sleep 60' >/dev/null 2>&1; then
    fail "could not start the short-lived container that writes the credential test line"
  fi
else
  fail "no redis container found (its image is reused for the test line): the credential scrubbing check cannot run"
fi

# Logs take a few seconds to travel: wait for the marker.
red="[]"; ngx="[]"
for _ in $(seq 1 12); do
  red=$(lq "{service=\"smoke\"} |= \"$marker\"")
  ngx=$(lq "{service=\"nginx\"} |= \"${marker}-notfound\"")
  [ "$red" != "[]" ] && [ "$ngx" != "[]" ] && break
  [ -z "$redis_c" ] && [ "$ngx" != "[]" ] && break
  sleep 5
done

if [ "$ngx" != "[]" ]; then
  pass "a deliberate error is found by a query: {service=\"nginx\"} |= \"${marker}-notfound\""
  [ "$(echo "$ngx" | jq -r '.[0].stream.env // empty')" != "" ] && pass "log lines carry the labels service and env ($(echo "$ngx" | jq -r '.[0].stream.service + " / " + .[0].stream.env'))" || fail "log lines have no env label"
  ts=$(echo "$ngx" | jq -r '.[0].values[0][0]' | cut -c1-10); age=$(( $(date +%s) - ts ))
  if [ "$age" -ge -5 ] && [ "$age" -le 180 ]; then pass "log timestamps are current (${age}s old)"; else fail "log timestamp is ${age}s from now"; fi
  echo "$ngx" | jq -r '.[0].values[0][1]' | grep -q '127\.0\.0\.1' && fail "an unmasked client address reached loki" || pass "client addresses in nginx logs are masked"
else
  fail "the deliberate error was not found in the nginx logs after 60 s"
fi
if [ -n "$redis_c" ]; then
  if [ "$red" = "[]" ]; then fail "the credential test line did not reach loki"
  else
    line=$(echo "$red" | jq -r '.[0].values[0][1]')
    case "$line" in
      *hunter2*|*abc.def.ghi*|*contact@example.com*|*jsonSecret1*|*TelegramSECRET*) fail "a credential or email address reached loki: $line" ;;
      *) pass "credentials, JSON secrets, URL tokens and email addresses are removed from logs ($line)" ;;
    esac
  fi
fi
docker rm -f channelops-smoke-logger >/dev/null 2>&1 || true

# ---- Grafana ----------------------------------------------------------------------------------------------------------
GRAFANA_URL="${GRAFANA_URL:-http://127.0.0.1:3003}"
ENV_FILE="${GRAFANA_ENV_FILE:-/opt/channelops/monitoring/grafana.env}"
echo "grafana  $GRAFANA_URL"
if [ "$(curl -s -m 10 "$GRAFANA_URL/api/health" | jq -r '.database // empty')" = ok ]; then pass "grafana is up and its database is ok"; else fail "grafana health check failed"; fi
gpw=$(grep -m1 '^GF_SECURITY_ADMIN_PASSWORD=' "$ENV_FILE" 2>/dev/null | cut -d= -f2-)
vpw=$(grep -m1 '^CHANNELOPS_VIEWER_PASSWORD=' "$ENV_FILE" 2>/dev/null | cut -d= -f2-)

# Authentication is required: no anonymous access, no sign-up.
code=$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$GRAFANA_URL/api/search")
if [ "$code" = 401 ]; then pass "anonymous access is refused (HTTP 401)"; else fail "anonymous request to the grafana API returned HTTP $code, expected 401"; fi
code=$(curl -s -m 10 -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{"name":"x","email":"x@example.com","login":"x","password":"x"}' "$GRAFANA_URL/api/user/signup")
case "$code" in
  401|403|404) pass "self sign-up is refused (HTTP $code)" ;;
  *) fail "self sign-up check: HTTP $code, expected an explicit refusal (401, 403 or 404)" ;;
esac

if [ -n "$gpw" ]; then
  names=$(curl -s -m 10 -u "admin:$gpw" "$GRAFANA_URL/api/datasources" | jq -r '[.[].name]|sort|join(",")' 2>/dev/null)
  if [ "$names" = "Loki,Prometheus" ]; then pass "data sources are provisioned: $names"; else fail "data sources are '$names', expected Loki,Prometheus"; fi
  for uid in prometheus loki; do
    st=$(curl -s -m 15 -u "admin:$gpw" "$GRAFANA_URL/api/datasources/uid/$uid/health" | jq -r '.status // empty' 2>/dev/null)
    if [ "$st" = OK ]; then pass "data source $uid answers its health check"; else fail "data source $uid health check: '${st:-no answer}'"; fi
  done
  dash=$(curl -s -m 10 -u "admin:$gpw" "$GRAFANA_URL/api/search?type=dash-db" | jq -r '[.[].title]|sort|join(" | ")' 2>/dev/null)
  case "$dash" in *"ChannelOps: host and services"*"ChannelOps: logs"*|*"ChannelOps: logs"*"ChannelOps: host and services"*) pass "dashboards are provisioned from code: $dash" ;; *) fail "dashboards found: '${dash:-none}'" ;; esac
else
  fail "could not read the Grafana admin password from $ENV_FILE (run this script as root)"
fi
if [ -n "$vpw" ]; then
  n=$(curl -s -m 10 -u "viewer:$vpw" "$GRAFANA_URL/api/search?type=dash-db" | jq 'length' 2>/dev/null || echo 0)
  if [ "${n:-0}" -ge 2 ]; then pass "the read-only teammate account can sign in and see $n dashboards"; else fail "the viewer account cannot see the dashboards (found ${n:-0})"; fi
  code=$(curl -s -m 10 -o /dev/null -w '%{http_code}' -u "viewer:$vpw" "$GRAFANA_URL/api/admin/stats")
  if [ "$code" = 403 ]; then pass "the viewer account cannot use admin functions (HTTP 403)"; else fail "the viewer account got HTTP $code from an admin endpoint, expected 403"; fi
else
  echo "  note  no viewer account configured (vault_grafana_viewer_password): the teammate check is skipped"
fi

echo
if [ "$fails" -eq 0 ]; then echo "MONITORING SMOKE PASSED"; exit 0; fi
echo "MONITORING SMOKE FAILED ($fails check(s))"; exit 1
