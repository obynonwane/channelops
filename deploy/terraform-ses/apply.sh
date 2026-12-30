#!/usr/bin/env bash
# Applies the SES stack: the two SNS topics, the inbound bucket and the receipt rule.
#
#   deploy/terraform-ses/apply.sh              check, plan, ask, then apply
#   deploy/terraform-ses/apply.sh --plan-only  check and plan, change nothing
#   deploy/terraform-ses/apply.sh --no-update  skip getting the latest main first
#
# It first switches to main and pulls it (fast-forward only), then runs the new copy of itself. It stops instead
# if you have uncommitted changes to tracked files.
#
# It never applies without you typing "apply" after reading the plan, and it refuses a plan that changes or
# destroys anything. See deploy/ses/README.md.
set -euo pipefail

SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$SELF")"
trap 'rm -f tfplan' EXIT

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
tfvar() { sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*\"\{0,1\}\([^\"#]*[^\"# ]\)\"\{0,1\}.*/\1/p" terraform.tfvars 2>/dev/null | head -1; }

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
if [ ! -f backend.hcl ]; then
  [ -f ../terraform/backend.hcl ] || die "no backend.hcl here and none in ../terraform to copy from. Copy backend.hcl.example to backend.hcl and set your state bucket."
  grep -v '^[[:space:]]*key[[:space:]]*=' ../terraform/backend.hcl > backend.hcl
  echo 'key          = "channelops/ses/terraform.tfstate"' >> backend.hcl
  echo "Wrote backend.hcl from ../terraform/backend.hcl, with its own state key."
else
  echo "Using the backend.hcl that is here."
fi
grep -q '^[[:space:]]*key[[:space:]]*=[[:space:]]*"channelops/ses/terraform.tfstate"' backend.hcl \
  || die "backend.hcl must have key = \"channelops/ses/terraform.tfstate\" (the server stack uses another key; sharing it would plan to destroy the server)."
PROFILE=$(sed -n 's/^[[:space:]]*profile[[:space:]]*=[[:space:]]*"\(.*\)".*/\1/p' backend.hcl | head -1)
if [ -n "$PROFILE" ]; then export AWS_PROFILE="$PROFILE"; echo "Using AWS profile: $PROFILE"; fi

say "2. Who you are in AWS"
aws sts get-caller-identity --query '[Account,Arn]' --output text || die "the AWS login does not work. Sign in (aws sso login, or set your profile) and run this again."

if [ ! -f terraform.tfvars ]; then : > terraform.tfvars; NEW_TFVARS=true; else NEW_TFVARS=false; fi
SES_REGION=$(tfvar region); SES_REGION=${SES_REGION:-us-east-1}
RULE_SET=$(tfvar rule_set_name); RULE_SET=${RULE_SET:-channelops}

say "3. Is a receipt rule set already active in $SES_REGION?"
ERR=$(mktemp)
ACTIVE=$(aws ses describe-active-receipt-rule-set --region "$SES_REGION" --query 'Metadata.Name' --output text 2>"$ERR") \
  || die "could not read the active rule set: $(cat "$ERR"). Fix the login or permission (ses:DescribeActiveReceiptRuleSet) and run again."
rm -f "$ERR"
echo "Active rule set: $ACTIVE"
if [ "$NEW_TFVARS" = true ]; then
  if [ "$ACTIVE" = "None" ] || [ "$ACTIVE" = "$RULE_SET" ]; then MANAGE=true; else MANAGE=false; fi
  printf 'manage_rule_set = %s\n' "$MANAGE" > terraform.tfvars
  echo "Wrote terraform.tfvars with manage_rule_set = $MANAGE."
else
  MANAGE=$(tfvar manage_rule_set); MANAGE=${MANAGE:-true}
  echo "Using the terraform.tfvars that is here: manage_rule_set = $MANAGE."
fi
if [ "$MANAGE" = true ] && [ "$ACTIVE" != "None" ] && [ "$ACTIVE" != "$RULE_SET" ]; then
  die "the rule set '$ACTIVE' is active and manage_rule_set is true: applying would replace it. Set manage_rule_set = false in terraform.tfvars (you then add the rule to '$ACTIVE' by hand, deploy/ses/README.md section 5)."
fi
if [ "$MANAGE" = false ]; then
  echo "Terraform will create only the topics and the bucket; add the rule to '$ACTIVE' by hand afterwards."
  EXPECT=9
else
  EXPECT=12
fi

say "4. terraform init"
terraform init -input=false -backend-config=backend.hcl

say "5. terraform plan (read this)"
terraform plan -input=false -out=tfplan
COUNTS=$(terraform show -json tfplan | python3 -c '
import json, sys
actions = [a for c in json.load(sys.stdin).get("resource_changes", []) for a in [c["change"]["actions"]]]
add = sum(a == ["create"] for a in actions)
other = sum(a not in (["create"], ["no-op"], ["read"]) for a in actions)
print(add, other)')
ADD=${COUNTS% *}; OTHER=${COUNTS#* }
echo; echo "The plan adds $ADD and changes or destroys $OTHER (a first run adds $EXPECT)."
[ "$OTHER" = 0 ] || die "the plan changes or destroys existing things. Nothing was applied. Read the plan above and ask before going on."
[ "$ADD" -le "$EXPECT" ] || die "the plan adds more than the $EXPECT expected. Nothing was applied."
if [ "$ADD" = 0 ]; then echo "Nothing to do: everything already exists."; terraform output; exit 0; fi

if [ "$PLAN_ONLY" = true ]; then echo; echo "Plan only: nothing was changed."; exit 0; fi

printf '\nType "apply" to create these resources, or anything else to stop: '
read -r ANSWER || die "no answer (no terminal). Nothing was changed."
[ "$ANSWER" = "apply" ] || die "not applied. Nothing was changed."

say "6. terraform apply"
terraform apply -input=false tfplan

say "7. Values for deploy/ansible/group_vars/all/main.yml"
terraform output
cat <<'NEXT'

Next (deploy/ses/README.md):
  - put ses_sns_topic_arns, ses_events_topic_arn and ses_inbound_bucket in group_vars/all/main.yml and redeploy (section 6)
  - subscribe both topics to https://api.<your domain>/webhooks/email/ses (section 7)
NEXT
