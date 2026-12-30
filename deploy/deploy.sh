#!/usr/bin/env bash
# Deploys a release to the server with Ansible.
#
#   deploy/deploy.sh                    deploy the tag already set in main.yml (app only)
#   deploy/deploy.sh v0.1.5-beta.19     set that tag in main.yml first, then deploy
#   deploy/deploy.sh --check            dry run of config changes, changes nothing
#   deploy/deploy.sh --full             the whole playbook (host, Docker, nginx, certificates, app), not just the app
#   deploy/deploy.sh --no-update        skip getting the latest main first
#
# If main.yml pins image digests, it looks up the four digests for the tag (Docker signed in to GHCR:
# docker login ghcr.io) and writes them with it. It checks the release was built, shows what it will do, and waits for you to type "deploy". It does not roll back:
# to go back to a release, run it with the older tag. The vault password is asked for unless
# ANSIBLE_VAULT_PASSWORD_FILE is set. See deploy/README.md ("Redeploy", "Deploy a new release").
set -euo pipefail

SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$SELF")"
ANSIBLE_DIR="$(pwd)/ansible"
MAIN_YML="$ANSIBLE_DIR/group_vars/all/main.yml"

TAG=""
CHECK=false
FULL=false
UPDATE=true
ALREADY_UPDATED=false
for ARG in "$@"; do
  case "$ARG" in
    --check) CHECK=true ;;
    --full) FULL=true ;;
    --no-update) UPDATE=false ;;
    --already-updated) ALREADY_UPDATED=true ;;
    v[0-9]*) TAG="$ARG" ;;
    *) echo "Usage: $0 [vX.Y.Z[-beta.N]] [--check] [--full] [--no-update]" >&2; exit 2 ;;
  esac
done

say() { printf '\n== %s\n' "$*"; }
die() { printf '\nStopped: %s\n' "$*" >&2; exit 1; }

if [ "$UPDATE" = true ] && [ "$ALREADY_UPDATED" = false ]; then
  say "0. Latest main"
  BRANCH=$(git rev-parse --abbrev-ref HEAD)
  [ "$BRANCH" != HEAD ] || die "you are on a detached HEAD, so switching to main could lose your place. Run with --no-update."
  git diff --quiet && git diff --cached --quiet \
    || die "you have uncommitted changes to tracked files. Commit or put them away, or run with --no-update."
  git fetch -q origin main --tags || die "could not reach GitHub. Run with --no-update to skip getting the latest main."
  git cat-file -e origin/main:deploy/deploy.sh 2>/dev/null \
    || die "this script is not on main yet, so it cannot update itself. Run it with --no-update."
  if [ "$BRANCH" != main ]; then
    echo "Switching to main (you were on $BRANCH; go back with: git checkout $BRANCH)."
    git checkout -q main || die "could not switch to main (is it checked out in another worktree?). Run with --no-update."
  fi
  git merge --ff-only -q origin/main || die "main cannot be fast-forwarded to origin/main (it has local commits). Fix main, or run with --no-update."
  echo "On main at $(git rev-parse --short HEAD)."
  [ -x "$SELF" ] || die "this script is not on main yet, so it cannot update itself from here. Run it with --no-update."
  exec "$SELF" --already-updated "$@"
fi

command -v ansible-playbook >/dev/null || die "ansible-playbook is not installed."
command -v python3 >/dev/null || die "python3 is not installed."
[ -f "$MAIN_YML" ] || die "$MAIN_YML is missing (copy main.yml.example)."
[ -f "$ANSIBLE_DIR/group_vars/all/vault.yml" ] || die "the vault file group_vars/all/vault.yml is missing."
[ -f "$ANSIBLE_DIR/inventory/hosts.ini" ] || die "inventory/hosts.ini is missing (copy hosts.ini.example and set the server IP)."

current_tag() { sed -n '/^channelops_release:/,/^[^ #]/ s/^[[:space:]]*tag:[[:space:]]*"\{0,1\}\([^" #]*\)"\{0,1\}.*/\1/p' "$MAIN_YML" | head -1; }

say "1. Release"
if [ -n "$TAG" ]; then
  git fetch -q origin --tags 2>/dev/null || echo "Could not fetch tags from GitHub; using the ones already here."
  git rev-parse -q --verify "refs/tags/$TAG" >/dev/null || die "the tag $TAG does not exist. Tag it and wait for the docker workflow first."
  if command -v gh >/dev/null; then
    RESULT=$(gh run list --workflow docker --branch "$TAG" --limit 1 --json conclusion,status -q '.[0] // empty | "\(.status) \(.conclusion)"' 2>/dev/null || true)
    case "$RESULT" in
      "completed success") echo "The docker workflow for $TAG succeeded: its images are published." ;;
      "") echo "Could not find a docker workflow run for $TAG (gh not signed in, or it has not started). Check it is green before you go on." ;;
      *) die "the docker workflow for $TAG is '$RESULT', so its images are not published. Wait for it, or rerun it." ;;
    esac
  else
    echo "gh is not installed: check by hand that the docker workflow for $TAG is green."
  fi
fi
CURRENT=$(current_tag)
RELEASE=${TAG:-$CURRENT}
[ -n "$RELEASE" ] || die "could not read channelops_release.tag from main.yml."
echo "Release to deploy: $RELEASE (main.yml has ${CURRENT:-no tag})"
PINNED=false
if sed -n '/^channelops_release:/,/^[^ #]/p' "$MAIN_YML" | grep -Eq "^[[:space:]]+(api|worker|web|admin):[[:space:]]*['\"]?sha256:"; then PINNED=true; fi
D_api=; D_worker=; D_web=; D_admin=
if [ "$PINNED" = true ]; then
  echo "main.yml pins image digests: looking up the ones for $RELEASE."
  command -v docker >/dev/null || die "docker is not installed, so the digests for $RELEASE cannot be looked up. Install Docker, or clear the digests in main.yml to deploy by tag only."
  OWNER=$(sed -n 's/^channelops_owner:[[:space:]]*"\{0,1\}\([^" #]*\).*/\1/p' "$MAIN_YML" | head -1)
  REGISTRY=$(sed -n 's/^channelops_registry:[[:space:]]*"\{0,1\}\([^" #]*\).*/\1/p' "$MAIN_YML" | head -1)
  [ -n "$OWNER" ] || die "channelops_owner is not set in main.yml."
  for NAME in api worker web admin; do
    REF="${REGISTRY:-ghcr.io}/$OWNER/channelops-$NAME:$RELEASE"
    D=$(docker buildx imagetools inspect "$REF" --format '{{.Manifest.Digest}}' 2>&1) \
      || die "could not read the digest of $REF: $D (if it is a login problem: docker login ghcr.io with a token that has read:packages)."
    [[ "$D" =~ ^sha256:[0-9a-f]{64}$ ]] || die "unexpected digest '$D' for $REF."
    printf -v "D_$NAME" '%s' "$D"
    echo "  $NAME  $D"
  done
fi

say "2. What will run"
PLAYBOOK_ARGS=(site.yml)
if [ "$FULL" = false ]; then PLAYBOOK_ARGS+=(--tags app); fi
if [ "$CHECK" = true ]; then
  PLAYBOOK_ARGS+=(--check --diff)
  if [ "$PINNED" = true ]; then
    PLAYBOOK_ARGS+=(-e "{\"channelops_release\":{\"tag\":\"$RELEASE\",\"digests\":{\"api\":\"$D_api\",\"worker\":\"$D_worker\",\"web\":\"$D_web\",\"admin\":\"$D_admin\"}}}")
  elif [ "$RELEASE" != "$CURRENT" ]; then
    PLAYBOOK_ARGS+=(-e "{\"channelops_release\":{\"tag\":\"$RELEASE\",\"digests\":{\"api\":\"\",\"worker\":\"\",\"web\":\"\",\"admin\":\"\"}}}")
  fi
fi
if [ -z "${ANSIBLE_VAULT_PASSWORD_FILE:-}" ]; then PLAYBOOK_ARGS+=(--ask-vault-pass); fi
echo "In $ANSIBLE_DIR:  ansible-playbook ${PLAYBOOK_ARGS[*]}"
grep -E '^[[:space:]]*channelops_migrate_end_stuck_hours:' "$MAIN_YML" | grep -v '^[[:space:]]*#' \
  | sed 's/^/Note, this is on: /' || true
echo "Migrations run first; if one fails the old version keeps running and nothing is replaced."

if [ "$CHECK" = false ]; then
  printf '\nType "deploy" to deploy %s to the server, or anything else to stop: ' "$RELEASE"
  read -r ANSWER || die "no answer (no terminal). Nothing was changed."
  [ "$ANSWER" = "deploy" ] || die "not deployed. Nothing was changed."
  cp "$MAIN_YML" "$MAIN_YML.before-deploy"
  if [ "$RELEASE" != "$CURRENT" ] || [ "$PINNED" = true ]; then
    python3 - "$MAIN_YML" "$RELEASE" "$D_api" "$D_worker" "$D_web" "$D_admin" <<'PY'
import re, sys
path, tag, *digests = sys.argv[1:7]
text = open(path).read()
new, n = re.subn(r'(^channelops_release:\n(?:[ \t]*(?:#.*)?\n)*[ \t]+tag:[ \t]*)"?[^"#\s]*"?', lambda m: m.group(1) + '"' + tag + '"', text, count=1, flags=re.M)
if n != 1:
    sys.exit("could not find channelops_release.tag in main.yml")
for name, digest in zip(["api", "worker", "web", "admin"], digests):
    if digest:
        new, k = re.subn(r'(^channelops_release:(?:\n(?:[ \t].*|[ \t]*#.*|))*?\n[ \t]+' + name + r':[ \t]*)["\']?[^"\'#\s]*["\']?', lambda m: m.group(1) + '"' + digest + '"', new, count=1, flags=re.M)
        if k != 1:
            sys.exit("could not find the " + name + " digest in main.yml")
open(path, "w").write(new)
PY
    echo "Set channelops_release.tag: $CURRENT -> $RELEASE$([ "$PINNED" = true ] && echo " and the four digests") in main.yml."
  fi
fi

say "3. ansible-playbook"
cd "$ANSIBLE_DIR"
if ! ansible-playbook "${PLAYBOOK_ARGS[@]}"; then
  if [ -f "$MAIN_YML.before-deploy" ]; then
    mv "$MAIN_YML.before-deploy" "$MAIN_YML"
    echo; echo "The deploy failed. main.yml was put back as it was, so it still names the release that is running." >&2
  fi
  exit 1
fi
rm -f "$MAIN_YML.before-deploy"

if [ "$CHECK" = false ]; then
  cat <<'NEXT'

Done. Check it from outside (deploy/README.md, Step 7):
  WEB_URL=https://app.<domain> ADMIN_URL=https://admin.<domain> API_URL=https://api.<domain> deploy/scripts/smoke.sh
If channelops_migrate_end_stuck_hours is set in main.yml, remove it now: it is only for a stuck migration.
NEXT
fi
