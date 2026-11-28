#!/usr/bin/env bash
# Smoke checks for the monitoring stack, run on the server (everything is bound to 127.0.0.1).
# Read-only. Waits for the first scrapes, then checks: every target is up, host CPU, memory and disk are being collected,
# the three services answer their health probe, the alert rules are loaded, and Alertmanager is ready.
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

echo
if [ "$fails" -eq 0 ]; then echo "MONITORING SMOKE PASSED"; exit 0; fi
echo "MONITORING SMOKE FAILED ($fails check(s))"; exit 1
