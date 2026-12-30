#!/usr/bin/env bash
# Applies the SES stack: the two SNS topics, the inbound bucket and the receipt rule.
#
#   deploy/terraform-ses/apply.sh              check, plan, ask, then apply
#   deploy/terraform-ses/apply.sh --plan-only  check and plan, change nothing
#
# It never applies without you typing "apply" after reading the plan. See deploy/ses/README.md.
set -euo pipefail

cd "$(dirname "$0")"
PLAN_ONLY=false
[ "${1:-}" = "--plan-only" ] && PLAN_ONLY=true
SES_REGION="us-east-1"
RULE_SET="channelops"

say() { printf '\n== %s\n' "$*"; }
die() { printf '\nStopped: %s\n' "$*" >&2; exit 1; }

command -v terraform >/dev/null || die "terraform is not installed (version 1.10 or later)."
command -v aws >/dev/null || die "the AWS CLI is not installed."

say "1. State settings"
if [ ! -f backend.hcl ]; then
  [ -f ../terraform/backend.hcl ] || die "no backend.hcl here and none in ../terraform to copy from. Copy backend.hcl.example to backend.hcl and set your state bucket."
  sed 's#^key .*#key          = "channelops/ses/terraform.tfstate"#' ../terraform/backend.hcl > backend.hcl
  echo "Wrote backend.hcl from ../terraform/backend.hcl, with its own state key."
else
  echo "Using the backend.hcl that is here."
fi
PROFILE=$(sed -n 's/^[[:space:]]*profile[[:space:]]*=[[:space:]]*"\(.*\)".*/\1/p' backend.hcl | head -1)
if [ -n "$PROFILE" ]; then export AWS_PROFILE="$PROFILE"; echo "Using AWS profile: $PROFILE"; fi

say "2. Who you are in AWS"
aws sts get-caller-identity --query '[Account,Arn]' --output text || die "the AWS login does not work. Sign in (aws sso login, or set your profile) and run this again."

say "3. Is a receipt rule set already active in $SES_REGION?"
ACTIVE=$(aws ses describe-active-receipt-rule-set --region "$SES_REGION" --query 'Metadata.Name' --output text 2>/dev/null || echo None)
echo "Active rule set: $ACTIVE"
if [ ! -f terraform.tfvars ]; then
  if [ "$ACTIVE" = "None" ] || [ "$ACTIVE" = "$RULE_SET" ]; then MANAGE=true; else MANAGE=false; fi
  printf 'manage_rule_set = %s\n' "$MANAGE" > terraform.tfvars
  echo "Wrote terraform.tfvars with manage_rule_set = $MANAGE."
  if [ "$MANAGE" = false ]; then
    echo "Another rule set ($ACTIVE) is active, so Terraform will create only the topics and the bucket."
    echo "You add the rule to that set by hand afterwards (deploy/ses/README.md, section 5)."
  fi
else
  echo "Using the terraform.tfvars that is here (not changed). It must say manage_rule_set = false if another rule set is active."
fi

say "4. terraform init"
terraform init -input=false -backend-config=backend.hcl

say "5. terraform plan (read this)"
terraform plan -input=false -out=tfplan
echo
echo "Expect '12 to add, 0 to change, 0 to destroy' (9 to add when manage_rule_set = false). Anything else: stop and ask."

if [ "$PLAN_ONLY" = true ]; then
  rm -f tfplan
  echo; echo "Plan only: nothing was changed."
  exit 0
fi

printf '\nType "apply" to create these resources, or anything else to stop: '
read -r ANSWER
if [ "$ANSWER" != "apply" ]; then rm -f tfplan; die "not applied. Nothing was changed."; fi

say "6. terraform apply"
terraform apply -input=false tfplan
rm -f tfplan

say "7. Values for deploy/ansible/group_vars/all/main.yml"
terraform output
cat <<'NEXT'

Next (deploy/ses/README.md):
  - put ses_sns_topic_arns, ses_events_topic_arn and ses_inbound_bucket in group_vars/all/main.yml and redeploy (section 6)
  - subscribe both topics to https://api.<your domain>/webhooks/email/ses (section 7)
NEXT
