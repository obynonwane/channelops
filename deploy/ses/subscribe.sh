#!/usr/bin/env bash
# Subscribes the two SES topics to the api webhook and gives each subscription a longer retry (deploy/ses/README.md, section 7).
#
#   deploy/ses/subscribe.sh                       the api address comes from channelops_domains.api in main.yml
#   deploy/ses/subscribe.sh --domain api.example.com
#   deploy/ses/subscribe.sh --check               only show what exists, change nothing
#
# Deploy the api first: AWS asks the address to confirm, and the api answers only when it runs with the ses_* settings.
# Safe to run again: a topic that is already subscribed to the address is skipped, a pending one is waited for.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
MAIN_YML="$ROOT/deploy/ansible/group_vars/all/main.yml"
POLICY="$HERE/delivery-policy.json"

DOMAIN=""
CHECK=false
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; [ -n "$DOMAIN" ] || { echo "--domain needs a value" >&2; exit 2; }; shift ;;
    --check) CHECK=true ;;
    *) echo "Usage: $0 [--domain <api domain>] [--check]" >&2; exit 2 ;;
  esac
  shift
done

say() { printf '\n== %s\n' "$*"; }
die() { printf '\nStopped: %s\n' "$*" >&2; exit 1; }
yml() { sed -n "s/^[[:space:]]*$1:[[:space:]]*\"\{0,1\}\([^\"# ][^\"# ]*\)\"\{0,1\}.*/\1/p" "$MAIN_YML" 2>/dev/null | head -1; }

command -v aws >/dev/null || die "the AWS CLI is not installed."
[ -f "$POLICY" ] || die "$POLICY is missing."

PROFILE=$(sed -n 's/^[[:space:]]*profile[[:space:]]*=[[:space:]]*"\(.*\)".*/\1/p' "$ROOT/deploy/terraform-ses/backend.hcl" 2>/dev/null | head -1)
if [ -n "$PROFILE" ] && [ -z "${AWS_PROFILE:-}" ]; then export AWS_PROFILE="$PROFILE"; echo "Using AWS profile: $PROFILE"; fi

say "1. Where it goes"
[ -n "$DOMAIN" ] || DOMAIN=$(yml api)
[ -n "$DOMAIN" ] || die "no api address. Set channelops_domains.api in main.yml, or run with --domain <api domain>."
REGION=$(yml ses_region)
REGION="${REGION:-${AWS_REGION:-us-east-1}}"
URL="https://$DOMAIN/webhooks/email/ses"
ACCOUNT=$(aws sts get-caller-identity --query Account --output text) \
  || die "the AWS login does not work. Sign in (aws sso login, or set your profile) and run this again."
echo "Account $ACCOUNT, region $REGION${AWS_PROFILE:+, profile $AWS_PROFILE}"
echo "Address  $URL"

TOPICS=""
for NAME in channelops-ses-events channelops-ses-inbound; do
  ARN="arn:aws:sns:$REGION:$ACCOUNT:$NAME"
  aws sns get-topic-attributes --region "$REGION" --topic-arn "$ARN" >/dev/null 2>&1 \
    || die "the topic $ARN does not exist. Apply the SES stack first (deploy/terraform-ses/apply.sh)."
  TOPICS="$TOPICS $ARN"
done

# Prints the subscription ARN of this topic's subscription to $URL, or nothing.
subscription() {
  aws sns list-subscriptions-by-topic --region "$REGION" --topic-arn "$1" \
    --query "Subscriptions[?Endpoint=='$URL'].SubscriptionArn | [0]" --output text 2>/dev/null | sed 's/^None$//' || true
}

say "2. What exists"
for ARN in $TOPICS; do
  printf '%s: %s\n' "${ARN##*:}" "$(subscription "$ARN" | sed 's/^$/not subscribed/')"
done
[ "$CHECK" = false ] || exit 0

printf '\nSubscribe both topics to %s? Type "subscribe" to continue: ' "$URL"
read -r ANSWER || ANSWER=""
[ "$ANSWER" = subscribe ] || die "nothing was changed."

say "3. Subscribe"
for ARN in $TOPICS; do
  if [ -n "$(subscription "$ARN")" ]; then
    echo "${ARN##*:}: already subscribed, skipping."
  else
    aws sns subscribe --region "$REGION" --topic-arn "$ARN" --protocol https --notification-endpoint "$URL" >/dev/null
    echo "${ARN##*:}: subscribed."
  fi
done

say "4. Wait for the api to confirm (up to 2 minutes)"
for ARN in $TOPICS; do
  SUB=""
  for _ in $(seq 1 24); do
    SUB=$(subscription "$ARN")
    case "$SUB" in arn:*) break ;; esac
    sleep 5
  done
  case "$SUB" in
    arn:*) echo "${ARN##*:}: confirmed." ;;
    *) die "${ARN##*:} is still pending. The api did not confirm it: check that it is deployed with the ses_* settings and answers at $URL, then run this again (api log: email-webhook lines). A pending subscription older than 3 days has expired: delete it in the SNS console (Subscriptions) and run this again." ;;
  esac
done

say "5. Longer retry"
for ARN in $TOPICS; do
  aws sns set-subscription-attributes --region "$REGION" --subscription-arn "$(subscription "$ARN")" \
    --attribute-name DeliveryPolicy --attribute-value "$(cat "$POLICY")"
  echo "${ARN##*:}: retry policy set."
done

say "Done"
for ARN in $TOPICS; do
  printf '%s: %s\n' "${ARN##*:}" "$(subscription "$ARN")"
done
