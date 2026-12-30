#!/usr/bin/env bash
# Tears down the SES stack: the two SNS topics, the inbound bucket (and the mail in it) and the receipt rule.
#
#   deploy/terraform-ses/destroy.sh              check, plan the teardown, ask, then destroy
#   deploy/terraform-ses/destroy.sh --plan-only  check and plan, change nothing
#   deploy/terraform-ses/destroy.sh --no-update  skip getting the latest main first
#
# The topics, bucket and rule set carry prevent_destroy in main.tf. This script leaves that file alone: it destroys
# through a temporary copy of the stack with the guard removed, against the same state. Nothing happens until you
# type your AWS account id after reading the plan. Mail still in the bucket is deleted with it.
set -euo pipefail

SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$SELF")"
STACK_DIR=$(pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

PLAN_ONLY=false
UPDATE=true
ALREADY_UPDATED=false
for ARG in "$@"; do
  case "$ARG" in
    --plan-only) PLAN_ONLY=true ;;
    --no-update) UPDATE=false ;;
    --already-updated) ALREADY_UPDATED=true ;;
    *) echo "Usage: $0 [--plan-only] [--no-update]" >&2; exit 2 ;;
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
  git fetch -q origin main || die "could not reach GitHub. Run with --no-update to skip getting the latest main."
  if [ "$BRANCH" != main ]; then
    echo "Switching to main (you were on $BRANCH; go back with: git checkout $BRANCH)."
    git checkout -q main || die "could not switch to main (is it checked out in another worktree?). Run with --no-update."
  fi
  git merge --ff-only -q origin/main || die "main cannot be fast-forwarded to origin/main (it has local commits). Fix main, or run with --no-update."
  echo "On main at $(git rev-parse --short HEAD)."
  [ -x "$SELF" ] || die "this script is not on main yet, so it cannot update itself from here. Run it with --no-update."
  exec "$SELF" --already-updated "$@"
fi

command -v terraform >/dev/null || die "terraform is not installed (version 1.10 or later)."
command -v aws >/dev/null || die "the AWS CLI is not installed."
command -v python3 >/dev/null || die "python3 is not installed (it reads the plan)."

say "1. State settings"
[ -f backend.hcl ] || die "no backend.hcl here: the stack was never applied from this machine. Nothing to destroy."
grep -q '^[[:space:]]*key[[:space:]]*=[[:space:]]*"channelops/ses/terraform.tfstate"' backend.hcl \
  || die "backend.hcl must have key = \"channelops/ses/terraform.tfstate\" (any other key is another stack's state)."
PROFILE=$(sed -n 's/^[[:space:]]*profile[[:space:]]*=[[:space:]]*"\(.*\)".*/\1/p' backend.hcl | head -1)
if [ -n "$PROFILE" ]; then export AWS_PROFILE="$PROFILE"; echo "Using AWS profile: $PROFILE"; fi

say "2. Who you are in AWS"
ACCOUNT=$(aws sts get-caller-identity --query Account --output text) \
  || die "the AWS login does not work. Sign in (aws sso login, or set your profile) and run this again."
aws sts get-caller-identity --query '[Account,Arn]' --output text

say "3. A temporary copy of the stack without prevent_destroy"
mkdir -p "$WORK/ses" "$WORK/terraform-ses"
cp ../ses/*.json "$WORK/ses/"
cp ./*.tf .terraform.lock.hcl backend.hcl "$WORK/terraform-ses/"
[ -f terraform.tfvars ] && cp terraform.tfvars "$WORK/terraform-ses/"
sed -i.bak '/^[[:space:]]*prevent_destroy[[:space:]]*=[[:space:]]*true[[:space:]]*$/d' "$WORK"/terraform-ses/*.tf
rm -f "$WORK"/terraform-ses/*.bak
grep -q prevent_destroy "$WORK"/terraform-ses/*.tf && die "could not remove prevent_destroy from the temporary copy."
cd "$WORK/terraform-ses"
echo "Done. The files in $STACK_DIR are unchanged."

say "4. terraform init"
terraform init -input=false -backend-config=backend.hcl

say "5. terraform plan -destroy (read this)"
terraform plan -destroy -input=false -out=tfplan
COUNTS=$(terraform show -json tfplan | python3 -c '
import json, sys
actions = [c["change"]["actions"] for c in json.load(sys.stdin).get("resource_changes", [])]
print(sum(a == ["delete"] for a in actions), sum(a not in (["delete"], ["no-op"]) for a in actions))')
DEL=${COUNTS% *}; OTHER=${COUNTS#* }
echo; echo "The plan deletes $DEL things and changes $OTHER others."
[ "$OTHER" = 0 ] || die "the plan does more than delete. Nothing was changed."
[ "$DEL" != 0 ] || { echo "Nothing to destroy: the stack is not in the state."; exit 0; }
BUCKET=$(terraform output -raw inbound_bucket 2>/dev/null || true)

if [ "$PLAN_ONLY" = true ]; then echo; echo "Plan only: nothing was changed."; exit 0; fi

cat <<WARN

This deletes the two SNS topics (their subscriptions go with them), the receipt rule and, if it manages it, the rule set,
and the bucket ${BUCKET:-(none)} together with every message still in it. It cannot be undone.
WARN
printf 'Type your AWS account id (%s) to destroy: ' "$ACCOUNT"
read -r ANSWER || die "no answer (no terminal). Nothing was changed."
[ "$ANSWER" = "$ACCOUNT" ] || die "that is not the account id. Nothing was changed."

if [ -n "$BUCKET" ]; then
  say "6. Emptying $BUCKET"
  aws s3 rm "s3://$BUCKET" --recursive --region "$(sed -n 's/^[[:space:]]*region[[:space:]]*=[[:space:]]*"\(.*\)".*/\1/p' terraform.tfvars 2>/dev/null | head -1 | grep . || echo us-east-1)" >/dev/null
fi

say "7. terraform destroy"
terraform apply -input=false tfplan

cat <<'NEXT'

Destroyed. Undo these by hand (deploy/ses/README.md, sections 6 and 7):
  - remove ses_sns_topic_arns, ses_events_topic_arn and ses_inbound_bucket from group_vars/all/main.yml and redeploy
  - if SES was the active email provider, make Resend active again in the admin app first
NEXT
