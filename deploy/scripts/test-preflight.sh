#!/usr/bin/env bash
# Tests for preflight.sh: runs it against stub tools and fixture files, once with everything good and then once per
# deliberately broken check. No network, no AWS, no Terraform state needed.
#
#   scripts/test-preflight.sh
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/ansible"

# ---- stub tools (behaviour is chosen by environment variables) ----
cat >"$T/bin/curl" <<'S'
#!/bin/sh
echo "${MY_IP:-203.0.113.7}"
S
cat >"$T/bin/route" <<'S'
#!/bin/sh
echo "   interface: ${ROUTE_IFACE:-en0}"
S
cat >"$T/bin/dig" <<'S'
#!/bin/sh
case "$*" in
  *"+short NS"*) if [ -z "${NS_ONLY:-}" ] || [ "$3" = "$NS_ONLY" ]; then echo "ns1.test."; fi ;;
  *"+noall +answer"*) echo "$2 ${DNS_TTL:-60} IN A ${DNS_ANSWER:-198.51.100.10}" ;;
  *"+short"*) echo "${DNS_ANSWER:-198.51.100.10}" ;;
esac
S
cat >"$T/bin/nc" <<'S'
#!/bin/sh
exit "${NC_RC:-0}"
S
cat >"$T/bin/ssh-keygen" <<'S'
#!/bin/sh
exit "${KEY_KNOWN_RC:-0}"
S
cat >"$T/bin/terraform" <<'S'
#!/bin/sh
# TF_IP unset: a good IP. TF_IP empty: failure. TF_IP=WARNING: the real "No outputs found" warning text (exit 0).
if [ "${TF_IP-unset}" = "WARNING" ]; then
  printf '\033[33m|Warning: No outputs found|\033[0m The state file either has no outputs defined\n'
  exit 0
fi
[ -n "${TF_IP-198.51.100.10}" ] && echo "${TF_IP-198.51.100.10}" || exit 1
S
chmod +x "$T"/bin/*

D=$(printf 'f%.0s' $(seq 64))
good_files() {
  cat >"$T/tfvars" <<EOT
admin_cidr_blocks = ["203.0.113.7/32"]
availability_zone_index = 1
EOT
  cat >"$T/main.yml" <<EOT
channelops_release:
  tag: "v1.2.3"
  digests:
    api: "sha256:$D"
    worker: "sha256:$D"
    web: "sha256:$D"
    admin: "sha256:$D"
channelops_domains:
  web: app.demo.example.test
  admin: admin.demo.example.test
  api: api.demo.example.test
channelops_base_domain: demo.example.test
EOT
  echo "channelops-app ansible_host=198.51.100.10 ansible_user=ubuntu" >"$T/hosts.ini"
}

pass=0; failed=0
# run <name> <mode> <expected exit> <expected text> [VAR=value ...]
run() {
  local name="$1" mode="$2" want="$3" text="$4"; shift 4
  local out rc
  out=$(env PATH="$T/bin:$PATH" TFVARS="$T/tfvars" MAIN_YML="$T/main.yml" HOSTS_INI="$T/hosts.ini" "$@" "$HERE/preflight.sh" "$mode" 2>&1); rc=$?
  if [ "$rc" = "$want" ] && printf '%s' "$out" | grep -qF -- "$text"; then
    printf '  ok    %s\n' "$name"; pass=$((pass + 1))
  else
    printf '  FAIL  %s (exit %s, wanted %s, looking for: %s)\n' "$name" "$rc" "$want" "$text"; printf '%s\n' "$out" | sed 's/^/        /'; failed=$((failed + 1))
  fi
}

good_files
run "before: everything good passes"          before 0 "PREFLIGHT PASSED"
run "before: wrong IP fails"                  before 1 "admin_cidr_blocks allows" MY_IP=192.0.2.9
run "before: tunnel fails"                    before 1 "VPN or tunnel" ROUTE_IFACE=utun0
sed -i.bak '/availability_zone_index/d' "$T/tfvars"
run "before: zone not set warns, still passes" before 0 "availability_zone_index is not set"
good_files; sed -i.bak 's/v1.2.3/v9.9.9x/' "$T/main.yml"
run "before: bad tag fails"                   before 1 "not a vX.Y.Z tag"
good_files; sed -i.bak '/admin: "sha256/d' "$T/main.yml"
run "before: only 3 digests fails"            before 1 "3 of 4 image digests"

good_files
run "after: everything good passes"           after 0 "PREFLIGHT PASSED"
echo "channelops-app ansible_host=203.0.113.7 ansible_user=ubuntu" >"$T/hosts.ini"
run "after: hosts.ini holds your own IP fails" after 1 "hosts.ini has ansible_host=203.0.113.7"
good_files
run "after: DNS still on the old IP fails"    after 1 "not 198.51.100.10" DNS_ANSWER=192.0.2.50
run "after: long TTL fails"                   after 1 "TTL is 1799s" DNS_TTL=1799
run "after: tunnel fails"                     after 1 "VPN or tunnel" ROUTE_IFACE=utun3
run "after: SSH port closed fails"            after 1 "SSH port 22 does not answer" NC_RC=1
run "after: unaccepted SSH host key fails" after 1 "host key for 198.51.100.10 is not in" KEY_KNOWN_RC=1
run "after: the hint uses the inventory user" after 1 "ssh -i ~/.ssh/channelops ubuntu@198.51.100.10 true" KEY_KNOWN_RC=1
run "after: accepted SSH host key passes" after 0 "host key for 198.51.100.10 is already accepted"
run "after: missing ssh-keygen warns, still passes" after 0 "not found, skipping the SSH host key check" SSH_KEYGEN=no-such-tool
run "after: closed port 22 fails with the port message" after 1 "SSH port 22 does not answer" NC_RC=1
run "after: no Terraform output fails"        after 1 "no server IP" TF_IP=
run "after: Terraform warning text is not taken as an IP" after 1 "no server IP" TF_IP=WARNING
# ---- shapes taken from the shipped example files and real-world layouts ----
good_files; printf 'admin_cidr_blocks = ["198.51.100.0/24"]  # a range that covers you\n' >"$T/tfvars"
run "before: a range covering your IP passes"  before 0 "is allowed to SSH" MY_IP=198.51.100.77
good_files; printf 'admin_cidr_blocks = [\n  "192.0.2.1/32",\n  "203.0.113.7/32",\n]\n' >"$T/tfvars"
run "before: multi-line list, IP on line two"  before 0 "is allowed to SSH"
good_files; printf 'admin_cidr_blocks = ["0.0.0.0/0"]\n' >"$T/tfvars"
run "before: 0.0.0.0/0 warns about the whole internet" before 0 "SSH is open to the whole internet"
good_files; sed -i.bak 's/sha256:[f]*"/"/' "$T/main.yml"; printf 'channelops_release:\n  tag: "v1.2.3"\n  digests:\n    api: ""\n    worker: ""\n    web: ""\n    admin: ""\n' >"$T/main.yml"
run "before: empty digests (as shipped) warn, still pass" before 0 "no image digests are set"
good_files; sed -i.bak 's/v1.2.3/v0.0.0/' "$T/main.yml"
run "before: the v0.0.0 placeholder fails"     before 1 "placeholder v0.0.0"
good_files; sed -i.bak 's/web: app.demo.example.test/web: "app.demo.example.test"  # quoted/' "$T/main.yml"
run "after: quoted hostnames with a comment"   after 0 "PREFLIGHT PASSED"
good_files; sed -i.bak 's/demo.example.test/example.test/g' "$T/main.yml"
run "after: two-label zone (app.example.test)"  after 0 "PREFLIGHT PASSED" NS_ONLY=example.test
good_files
run "before: Tailscale interface counts as a tunnel" before 1 "VPN or tunnel" ROUTE_IFACE=tailscale0
run "bad mode is refused"                     bogus 2 "usage"

echo
echo "$pass passed, $failed failed"
[ "$failed" -eq 0 ]
