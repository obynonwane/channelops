#!/usr/bin/env bash
# Preflight checks for a deploy. They catch the setup mistakes that cost the most time in rehearsal trial 1
# (deploy/EVALUATION.md incidents 14 to 17) before the step that would fail with a vague timeout.
# Read-only: it changes nothing and prints no secrets.
#
#   scripts/preflight.sh before    # before `terraform apply`: your IP, no VPN tunnel, zone, release settings
#   scripts/preflight.sh after     # after apply, before Ansible: inventory, route, DNS, TTL, SSH port, SSH host key
#
# Exit status 0 = nothing failed (warnings are allowed), 1 = at least one check failed.
# Paths can be overridden for testing: TFVARS, HOSTS_INI, MAIN_YML, TERRAFORM_DIR, KNOWN_HOSTS, SSH_KEYGEN.
set -u

MODE="${1:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TFVARS="${TFVARS:-$ROOT/terraform/terraform.tfvars}"
HOSTS_INI="${HOSTS_INI:-$ROOT/ansible/inventory/hosts.ini}"
MAIN_YML="${MAIN_YML:-$ROOT/ansible/group_vars/all/main.yml}"
TERRAFORM_DIR="${TERRAFORM_DIR:-$ROOT/terraform}"
MAX_TTL="${MAX_TTL:-120}"
KNOWN_HOSTS="${KNOWN_HOSTS:-$HOME/.ssh/known_hosts}"
SSH_KEYGEN="${SSH_KEYGEN:-ssh-keygen}"
# An address in the AWS range used by ap-south-1, to see how your laptop would route to a new server.
AWS_PROBE_IP="${AWS_PROBE_IP:-13.234.0.1}"

fails=0
warns=0
pass() { printf '  ok    %s\n' "$1"; }
warn() { printf '  WARN  %s\n' "$1"; warns=$((warns + 1)); }
fail() { printf '  FAIL  %s\n' "$1"; fails=$((fails + 1)); }

usage() { echo "usage: scripts/preflight.sh before|after" >&2; exit 2; }
case "$MODE" in before|after) ;; *) usage ;; esac

need() { command -v "$1" >/dev/null 2>&1 || { echo "missing tool: $1" >&2; exit 2; }; }
need curl
if [ "$MODE" = after ]; then need dig; need terraform; fi

# Interface a packet to <ip> would leave through (macOS and Linux).
iface_for() {
  if command -v route >/dev/null 2>&1 && route -n get "$1" >/dev/null 2>&1; then
    route -n get "$1" 2>/dev/null | awk '/interface:/ {print $2; exit}'
  elif command -v ip >/dev/null 2>&1; then
    ip route get "$1" 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "dev") {print $(i + 1); exit}}'
  fi
}
is_tunnel() {
  case "$1" in utun*|tun*|tap*|ppp*|wg*|ipsec*|tailscale*|zt*|nordlynx*|proton*|cscotun*|gpd*|tinc*) return 0 ;; *) return 1 ;; esac
}

ip2int() { local IFS=.; set -- $1; echo $(( ($1 << 24) + ($2 << 16) + ($3 << 8) + $4 )); }
# in_cidr <ip> <a.b.c.d[/bits]>: is the address inside the block? (no /bits means one address)
in_cidr() {
  local ip="$1" net="${2%/*}" bits="${2#*/}" mask
  [ "$bits" = "$2" ] && bits=32
  mask=$(( bits == 0 ? 0 : (0xFFFFFFFF << (32 - bits)) & 0xFFFFFFFF ))
  [ $(( $(ip2int "$ip") & mask )) -eq $(( $(ip2int "$net") & mask )) ]
}

check_my_ip() {
  local mine cidrs c ok=0 world=0
  mine=$(curl -s -m 8 https://checkip.amazonaws.com | tr -d '[:space:]')
  if [ -z "$mine" ]; then fail "could not look up your public IP (no internet?)"; return; fi
  if [ ! -f "$TFVARS" ]; then fail "no $TFVARS (copy terraform.tfvars.example)"; return; fi
  # The whole admin_cidr_blocks list, even when it spans several lines; comments are ignored.
  cidrs=$(awk '/^[[:space:]]*admin_cidr_blocks/ {f=1} f {print} f && /\]/ {exit}' "$TFVARS" | sed 's/#.*//' \
          | grep -oE '[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+(/[0-9]+)?')
  for c in $cidrs; do
    in_cidr "$mine" "$c" && ok=1
    [ "${c#*/}" = 0 ] && [ "$c" != "${c#*/}" ] && world=1
  done
  if [ "$ok" = 1 ]; then pass "your IP $mine is allowed to SSH (admin_cidr_blocks)"
  else fail "your IP is $mine but admin_cidr_blocks allows: $(printf '%s' "$cidrs" | tr '\n' ' '). Edit terraform.tfvars, or turn off the VPN"
  fi
  [ "$world" = 1 ] && warn "admin_cidr_blocks contains a /0 block: SSH is open to the whole internet"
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
  if [ "$tag" = v0.0.0 ]; then
    fail "release tag is the placeholder v0.0.0. Set the real tag in main.yml"
  elif printf '%s' "$tag" | grep -qE '^v[0-9]+\.[0-9]+\.[0-9]+$'; then
    pass "release tag is $tag"
  else
    fail "release tag is '$tag', not a vX.Y.Z tag (a leftover test tag makes the image pull fail)"
  fi
  case "$digests" in
    4) pass "all four image digests are pinned" ;;
    0) warn "no image digests are set: the tag alone is used. Pinning the four digests from the publish run is recommended" ;;
    *) fail "$digests of 4 image digests are set in main.yml: set all four or none" ;;
  esac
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
  awk '/^channelops_domains:/ {f=1; next} f && /^[[:space:]]+(web|admin|api|grafana):/ {v = $2; gsub(/"/, "", v); sub(/#.*/, "", v); print v} f && /^[^[:space:]#]/ {f=0}' "$MAIN_YML" 2>/dev/null
}

# First nameserver of the closest enclosing zone: strip labels until a zone answers (stop before a bare TLD).
zone_ns() {
  local n="${1#*.}" ns
  while [ "${n#*.}" != "$n" ]; do
    ns=$(dig +short NS "$n" | head -1)
    if [ -n "$ns" ]; then printf '%s' "$ns"; return; fi
    n="${n#*.}"
  done
}

check_dns() {
  local ip="$1" name seen ttl ns names
  names=$(domain_names)
  if [ -z "$names" ]; then fail "no hostnames found in channelops_domains in $MAIN_YML"; return; fi
  for name in $names; do
    seen=$(dig +short "$name" @1.1.1.1 | head -1)
    if [ "$seen" = "$ip" ]; then
      pass "$name resolves to $ip"
    else
      fail "$name resolves to '${seen:-nothing}', not $ip. Edit the Namecheap A record and wait (certificates fail otherwise)"
    fi
    ns=$(zone_ns "$name")
    [ -n "$ns" ] || { warn "could not find the nameserver for $name to read the TTL"; continue; }
    ttl=$(dig +noall +answer "$name" @"$ns" | awk '{print $2; exit}')
    if [ -z "$ttl" ]; then warn "no TTL found for $name at $ns"
    elif [ "$ttl" -le "$MAX_TTL" ]; then pass "$name TTL is ${ttl}s"
    else fail "$name TTL is ${ttl}s (over $MAX_TTL). Set 1 minute in Namecheap, or caches keep the old IP for a long time"
    fi
  done
}

check_ssh_port() {
  local ip="$1"
  if ! command -v nc >/dev/null 2>&1; then warn "nc not installed, skipping the SSH port check"; return 0; fi
  if nc -z -w 5 "$ip" 22 >/dev/null 2>&1; then pass "SSH port 22 answers on $ip"; return 0
  else fail "SSH port 22 does not answer on $ip (firewall address, tunnel, or the server is still starting)"; return 1
  fi
}

# The first SSH connection asks to accept the host key. If that prompt sits unanswered, the server drops the connection after
# about two minutes (sshd's default login grace time) and Ansible says UNREACHABLE. That happened in trial 3 (see
# deploy/EVALUATION.md, incident 21), so check the key is already accepted. Uses the same user and key file as the
# inventory line, and the known_hosts file in KNOWN_HOSTS (default ~/.ssh/known_hosts; if you set UserKnownHostsFile in your
# SSH config, set KNOWN_HOSTS to that file).
check_host_key() {
  local ip="$1" user key
  if ! command -v "$SSH_KEYGEN" >/dev/null 2>&1; then warn "$SSH_KEYGEN not found, skipping the SSH host key check (an unaccepted key makes Ansible hang)"; return; fi
  user=$(grep -oE 'ansible_user=[^ ]+' "$HOSTS_INI" 2>/dev/null | head -1 | cut -d= -f2); user="${user:-ubuntu}"
  key=$(grep -oE 'ansible_ssh_private_key_file=[^ ]+' "$HOSTS_INI" 2>/dev/null | head -1 | cut -d= -f2); key="${key:-~/.ssh/channelops}"
  if "$SSH_KEYGEN" -F "$ip" -f "$KNOWN_HOSTS" >/dev/null 2>&1; then
    pass "SSH host key for $ip is already accepted"
  else
    fail "SSH host key for $ip is not in $KNOWN_HOSTS. Run: ssh -i $key $user@$ip true  and answer yes now (an unanswered prompt makes the server drop the connection after about 2 minutes)"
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
    # The host key check needs a reachable port 22: with the port closed it would only add a second, misleading failure.
    check_ssh_port "$ip" && check_host_key "$ip"
  fi
fi

echo
if [ "$fails" -eq 0 ]; then
  echo "PREFLIGHT PASSED ($warns warning(s))"
  exit 0
fi
echo "PREFLIGHT FAILED ($fails check(s), $warns warning(s))"
exit 1
