#!/usr/bin/env bash
# Preflight checks for a deploy. They catch the setup mistakes that cost the most time in rehearsal trial 1
# (deploy/EVALUATION.md incidents 14 to 17) before the step that would fail with a vague timeout.
# Read-only: it changes nothing and prints no secrets.
#
#   scripts/preflight.sh before    # before `terraform apply`: your IP, no VPN tunnel, zone, release settings
#   scripts/preflight.sh after     # after apply, before Ansible: inventory, route, DNS, TTL, SSH port
#
# Exit status 0 = nothing failed (warnings are allowed), 1 = at least one check failed.
# Paths can be overridden for testing: TFVARS, HOSTS_INI, MAIN_YML, TERRAFORM_DIR.
set -u

MODE="${1:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TFVARS="${TFVARS:-$ROOT/terraform/terraform.tfvars}"
HOSTS_INI="${HOSTS_INI:-$ROOT/ansible/inventory/hosts.ini}"
MAIN_YML="${MAIN_YML:-$ROOT/ansible/group_vars/all/main.yml}"
TERRAFORM_DIR="${TERRAFORM_DIR:-$ROOT/terraform}"
MAX_TTL="${MAX_TTL:-120}"
# An address in the AWS range used by ap-south-1, to see how your laptop would route to a new server.
AWS_PROBE_IP="${AWS_PROBE_IP:-13.234.0.1}"

fails=0
warns=0
pass() { printf '  ok    %s\n' "$1"; }
warn() { printf '  WARN  %s\n' "$1"; warns=$((warns + 1)); }
fail() { printf '  FAIL  %s\n' "$1"; fails=$((fails + 1)); }

usage() { echo "usage: scripts/preflight.sh before|after" >&2; exit 2; }
case "$MODE" in before|after) ;; *) usage ;; esac

for tool in curl dig; do
  command -v "$tool" >/dev/null 2>&1 || { echo "missing tool: $tool" >&2; exit 2; }
done

# Interface a packet to <ip> would leave through (macOS and Linux).
iface_for() {
  if command -v route >/dev/null 2>&1 && route -n get "$1" >/dev/null 2>&1; then
    route -n get "$1" 2>/dev/null | awk '/interface:/ {print $2; exit}'
  elif command -v ip >/dev/null 2>&1; then
    ip route get "$1" 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "dev") {print $(i + 1); exit}}'
  fi
}
is_tunnel() { case "$1" in utun*|tun*|tap*|ppp*|wg*|ipsec*) return 0 ;; *) return 1 ;; esac; }

check_my_ip() {
  local mine cidrs
  mine=$(curl -s -m 8 https://checkip.amazonaws.com | tr -d '[:space:]')
  if [ -z "$mine" ]; then fail "could not look up your public IP (no internet?)"; return; fi
  if [ ! -f "$TFVARS" ]; then fail "no $TFVARS (copy terraform.tfvars.example)"; return; fi
  cidrs=$(grep -E '^[[:space:]]*admin_cidr_blocks' "$TFVARS" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+')
  if printf '%s\n' "$cidrs" | grep -qx "$mine/32"; then
    pass "your IP $mine is allowed to SSH (admin_cidr_blocks)"
  else
    fail "your IP is $mine but admin_cidr_blocks allows: $(printf '%s' "$cidrs" | tr '\n' ' '). Edit terraform.tfvars, or turn off the VPN"
  fi
}

check_tunnel() {
  local target="$1" label="$2" iface
  iface=$(iface_for "$target")
  if [ -z "$iface" ]; then warn "could not work out the route to $label"; return; fi
  if is_tunnel "$iface"; then
    fail "traffic to $label leaves through $iface, a VPN or tunnel (for example Cloudflare WARP). Turn it off and keep it off"
  else
    pass "route to $label uses $iface (no tunnel)"
  fi
}

check_zone() {
  if grep -qE '^[[:space:]]*availability_zone_index[[:space:]]*=' "$TFVARS" 2>/dev/null; then
    pass "availability_zone_index is set in terraform.tfvars"
  else
    warn "availability_zone_index is not set: zone a is used, and it had no capacity once (set it to 1 as a fallback)"
  fi
}

check_release() {
  local tag digests
  if [ ! -f "$MAIN_YML" ]; then fail "no $MAIN_YML (copy main.yml.example)"; return; fi
  tag=$(awk '/^channelops_release:/ {f=1; next} f && /^[[:space:]]+tag:/ {gsub(/"/, "", $2); print $2; exit}' "$MAIN_YML")
  digests=$(awk '/^channelops_release:/ {f=1; next} f && /sha256:[0-9a-f]{64}/ {n++} /^[a-z#]/ && f && !/^channelops_release:/ {f=0} END {print n+0}' "$MAIN_YML")
  if printf '%s' "$tag" | grep -qE '^v[0-9]+\.[0-9]+\.[0-9]+$'; then
    pass "release tag is $tag"
  else
    fail "release tag is '$tag', not a vX.Y.Z tag (a leftover test tag makes the image pull fail)"
  fi
  if [ "$digests" = 4 ]; then pass "all four image digests are pinned"; else fail "$digests of 4 image digests are set in main.yml"; fi
}

# Only a real IPv4 address counts: with no server, Terraform prints a multi-line warning instead of failing.
server_ip() {
  local out
  out=$(terraform -chdir="$TERRAFORM_DIR" output -raw public_ip 2>/dev/null | tr -d '[:space:]')
  printf '%s' "$out" | grep -qE '^[0-9]{1,3}(\.[0-9]{1,3}){3}$' && printf '%s' "$out"
  return 0
}

check_inventory() {
  local ip="$1" host
  host=$(grep -oE 'ansible_host=[^ ]+' "$HOSTS_INI" 2>/dev/null | head -1 | cut -d= -f2)
  if [ -z "$host" ]; then fail "no ansible_host in $HOSTS_INI"; return; fi
  if [ "$host" = "$ip" ]; then
    pass "hosts.ini points at the server ($ip)"
  else
    fail "hosts.ini has ansible_host=$host but the server is $ip. Run: terraform output -raw ansible_inventory_line (the SERVER's IP, not yours)"
  fi
}

domain_names() {
  awk '/^channelops_domains:/ {f=1; next} f && /^[[:space:]]+(web|admin|api):/ {print $2} f && /^[^[:space:]#]/ {f=0}' "$MAIN_YML" 2>/dev/null
}

check_dns() {
  local ip="$1" name seen ttl ns parent names
  names=$(domain_names)
  if [ -z "$names" ]; then fail "no hostnames found in channelops_domains in $MAIN_YML"; return; fi
  for name in $names; do
    seen=$(dig +short "$name" @1.1.1.1 | head -1)
    if [ "$seen" = "$ip" ]; then
      pass "$name resolves to $ip"
    else
      fail "$name resolves to '${seen:-nothing}', not $ip. Edit the Namecheap A record and wait (certificates fail otherwise)"
    fi
    parent="${name#*.}"; parent="${parent#*.}"
    ns=$(dig +short NS "$parent" | head -1)
    [ -n "$ns" ] || { warn "could not find the nameserver for $parent to read the TTL"; continue; }
    ttl=$(dig +noall +answer "$name" @"$ns" | awk '{print $2; exit}')
    if [ -z "$ttl" ]; then warn "no TTL found for $name at $ns"
    elif [ "$ttl" -le "$MAX_TTL" ]; then pass "$name TTL is ${ttl}s"
    else fail "$name TTL is ${ttl}s (over $MAX_TTL). Set 1 minute in Namecheap, or caches keep the old IP for a long time"
    fi
  done
}

check_ssh_port() {
  local ip="$1"
  if ! command -v nc >/dev/null 2>&1; then warn "nc not installed, skipping the SSH port check"; return; fi
  if nc -z -w 5 "$ip" 22 >/dev/null 2>&1; then pass "SSH port 22 answers on $ip"
  else fail "SSH port 22 does not answer on $ip (firewall address, tunnel, or the server is still starting)"
  fi
}

echo "Preflight ($MODE)"
if [ "$MODE" = before ]; then
  check_my_ip
  check_tunnel "$AWS_PROBE_IP" "AWS (ap-south-1)"
  check_zone
  check_release
else
  ip=$(server_ip)
  if [ -z "$ip" ]; then
    fail "no server IP from terraform output public_ip (run terraform apply first)"
  else
    pass "server IP from Terraform is $ip"
    check_inventory "$ip"
    check_tunnel "$ip" "the server"
    check_dns "$ip"
    check_ssh_port "$ip"
  fi
fi

echo
if [ "$fails" -eq 0 ]; then
  echo "PREFLIGHT PASSED ($warns warning(s))"
  exit 0
fi
echo "PREFLIGHT FAILED ($fails check(s), $warns warning(s))"
exit 1
