# Amazon SES setup (ADR 0039)

Sets up Amazon SES for sending, bounces and complaints, and received replies. Everything here is done once, in the AWS
account, by the owner. Nothing in this folder is applied by the pipeline. The commands use the AWS CLI; every step has an
equivalent in the AWS console.

Region: **us-east-1** is what the commands assume; they use the `AWS_REGION` variable below, and the api and worker read the region from `SES_REGION`. Receiving mail works only in some regions, so check the SES documentation before using another.

**Resend stays the active email provider until the last section says to switch.** Setting this up changes nothing for
customers.

**Contents:** [What you need](#1-what-you-need) · [Credentials](#2-credentials-for-the-containers) · [Topics](#3-the-two-topics) ·
[Bucket](#4-the-bucket-for-received-mail) · [Receipt rule](#5-the-receipt-rule) · [Settings](#6-settings-for-the-containers) ·
[Subscribe](#7-subscribe-the-topics-to-the-api) · [Production access](#8-ask-for-production-access) ·
[Test](#9-test-with-the-mailbox-simulator) · [Switch](#10-switch-to-ses) · [Pause](#pausing-one-organisation) ·
[Troubleshooting](#troubleshooting)

---

## 1. What you need

- Tenant management is on for the SES account in your region (SES console, Tenant management). It was enabled together with
  the **À la carte** pricing plan; if the console words this differently, what matters is that tenants can be created.
- The api reachable over HTTPS at `https://api.<your domain>` (SNS only delivers to HTTPS addresses with a valid certificate).
- The AWS CLI, signed in as someone who can manage SES, SNS and S3 in the account.

Put these in your shell; the commands below use them:

```bash
export AWS_REGION=us-east-1
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
BUCKET=channelops-ses-inbound-$ACCOUNT_ID
cd deploy/ses
fill() { sed "s/ACCOUNT_ID/$ACCOUNT_ID/g; s/BUCKET_NAME/$BUCKET/g; s/REGION/$AWS_REGION/g; s#THIS_TOPIC_ARN#${TOPIC_ARN:-}#g; s#INBOUND_TOPIC_ARN#${INBOUND_ARN:-}#g" "$1"; }
```

## 2. Credentials for the containers

The api and worker run in Docker containers. The server's own AWS role (instance role) is **not** reachable from a
container: `deploy/terraform/main.tf` sets the metadata hop limit to 1 on purpose, so a container cannot read the
server's credentials. Choose one:

- **Recommended: an access key for a dedicated IAM user.** No change to the server's protection. Create a user
  `channelops-ses`, attach the policy below, create one access key, and put it in the Ansible vault (section 6).
  Rotate it when someone with access leaves.
- **Instance role.** The server has no role today. This route needs an IAM role, an instance profile and an
  `iam_instance_profile` on the instance added to `deploy/terraform`, the same policy attached to the role, and
  `http_put_response_hop_limit = 2` in `deploy/terraform/main.tf`. That last change lets every container on the server read
  the server's credentials, so it is a decision to make deliberately. That work is not done here. Do not attach a role by hand and
  run `terraform apply` afterwards: Terraform would take it off again.

```bash
fill iam-policy.json > /tmp/channelops-ses-policy.json
aws iam create-policy --policy-name channelops-ses --policy-document file:///tmp/channelops-ses-policy.json
aws iam create-user --user-name channelops-ses
aws iam attach-user-policy --user-name channelops-ses --policy-arn arn:aws:iam::$ACCOUNT_ID:policy/channelops-ses
aws iam create-access-key --user-name channelops-ses     # shows the key once; keep it for section 6
```

The policy lets the api and worker send, manage sending domains and their tenants, and read received mail from the bucket.
It lists the bucket too, because without that S3 answers "forbidden" for a message that is simply gone.

## 3. The two topics

One topic carries bounces and complaints, the other announces received mail. Both deliver to the api.

```bash
EVENTS_ARN=$(aws sns create-topic --name channelops-ses-events --query TopicArn --output text)
INBOUND_ARN=$(aws sns create-topic --name channelops-ses-inbound --query TopicArn --output text)
for ARN in $EVENTS_ARN $INBOUND_ARN; do
  TOPIC_ARN=$ARN fill topic-policy.json > /tmp/topic-policy.json
  aws sns set-topic-attributes --topic-arn $ARN --attribute-name Policy --attribute-value file:///tmp/topic-policy.json
done
echo $EVENTS_ARN $INBOUND_ARN
```

## 4. The bucket for received mail

Private, encrypted, and everything in it is deleted after two days. The bucket is only a landing place: the api reads
each message, keeps what it keeps, and the copy expires.

```bash
aws s3api create-bucket --bucket $BUCKET
aws s3api put-public-access-block --bucket $BUCKET \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-encryption --bucket $BUCKET \
  --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
aws s3api put-bucket-lifecycle-configuration --bucket $BUCKET --lifecycle-configuration file://bucket-lifecycle.json
fill bucket-policy.json > /tmp/bucket-policy.json
aws s3api put-bucket-policy --bucket $BUCKET --policy file:///tmp/bucket-policy.json
```

## 5. The receipt rule

Tells SES what to do with mail for a reply domain: scan it, store it in the bucket under `inbound/`, and announce it on the
inbound topic. The `inbound/` prefix is fixed in the code; the api refuses an announcement that names another bucket or
prefix, and logs it.

An account has one active receipt rule set. If yours already has one, add the rule to it instead of creating a set.

```bash
aws ses create-receipt-rule-set --rule-set-name channelops
fill receipt-rule.json > /tmp/receipt-rule.json
aws ses create-receipt-rule --rule-set-name channelops --rule file:///tmp/receipt-rule.json
aws ses set-active-receipt-rule-set --rule-set-name channelops
```

The rule has no recipient list, so it applies to any domain whose MX record points at SES in this account. A customer's reply
domain gets that record from ChannelOps (Settings, Email domains, Replies on your own domain).

## 6. Settings for the containers

In `deploy/ansible/group_vars/all/main.yml` (not secret):

```yaml
ses_region: us-east-1
ses_sns_topic_arns: "<events topic arn>,<inbound topic arn>"   # every topic the webhook accepts
ses_events_topic_arn: "<events topic arn>"                      # must also be in the list above
ses_inbound_bucket: "channelops-ses-inbound-<account id>"
ses_platform_configuration_set: "platform-mail"                 # optional, see below
```

**Platform mail (optional).** Mail that belongs to no organisation (sign-in, invites, billing notices, and replies sent from an address that is not on an organisation's verified domain) names no tenant. To see its bounces and complaints in SES's own account figures, create a configuration set with event publishing to the events topic, and name it in `ses_platform_configuration_set`:

```sh
aws sesv2 create-configuration-set --configuration-set-name platform-mail --region "$AWS_REGION"
aws sesv2 create-configuration-set-event-destination --configuration-set-name platform-mail --region "$AWS_REGION" \
  --event-destination-name events --event-destination '{"Enabled":true,"MatchingEventTypes":["BOUNCE","COMPLAINT"],"SnsDestination":{"TopicArn":"<events topic arn>"}}'
```

Create the set before you put its name in the setting: SES refuses a send that names a set that does not exist, and that would stop sign-in and invite mail. Leave it empty and platform mail goes out with no configuration set, as before. Platform mail is not attributed to an organisation; its events reach the webhook and find no organisation that owns the address.

In `deploy/ansible/group_vars/all/vault.yml` (secret), the access key from section 2, in both lists:

```yaml
vault_api_extra_env:
  AWS_ACCESS_KEY_ID: "..."
  AWS_SECRET_ACCESS_KEY: "..."
vault_worker_extra_env:
  AWS_ACCESS_KEY_ID: "..."
  AWS_SECRET_ACCESS_KEY: "..."
```

Then run the playbook as usual (see `deploy/README.md`, Redeploy). With `ses_sns_topic_arns` empty the webhook answers 503.

## 7. Subscribe the topics to the api

After the containers run with the settings above:

```bash
for ARN in $EVENTS_ARN $INBOUND_ARN; do
  aws sns subscribe --topic-arn $ARN --protocol https --notification-endpoint https://api.<your domain>/webhooks/email/ses
done
aws sns list-subscriptions-by-topic --topic-arn $EVENTS_ARN
```

The api confirms each subscription itself. The list must show a subscription ARN, not `PendingConfirmation`. If it stays
pending, check the api log for `email-webhook` lines, and that the topic is in `ses_sns_topic_arns`.

SNS gives up on a delivery after about three tries a minute apart. Give both subscriptions a longer retry, so a redeploy or an
outage of the api does not lose a reply (the stored copy expires after two days and nothing takes it in again by itself):

```bash
for ARN in $EVENTS_ARN $INBOUND_ARN; do
  SUB=$(aws sns list-subscriptions-by-topic --topic-arn $ARN --query 'Subscriptions[0].SubscriptionArn' --output text)
  aws sns set-subscription-attributes --subscription-arn $SUB --attribute-name DeliveryPolicy --attribute-value file://delivery-policy.json
done
```

There is no tool yet to take in a reply SNS gave up on; one that was never delivered stays in the bucket for two days and is
then gone.

## 8. Ask for production access

A new SES account is in the **sandbox**: 200 messages a day, one a second, and only to addresses you verified. Ask for
production access in us-east-1 (SES console, Account dashboard, Request production access). Use the text in
[production-access-request.md](production-access-request.md). Answers usually take about a day. Until it is granted, nothing
below the mailbox-simulator test works for real customers.

## 9. Test with the mailbox simulator

SES has addresses that behave in a fixed way and count for nothing against your reputation. They work in the sandbox.

A new sending domain is registered with the **active** provider, and the active provider also sends platform email
(invitations, confirmations). In the sandbox SES delivers only to addresses you verified, so do step 1 when nobody else is
signing up, and switch back to Resend in step 3. A domain stays with the provider that holds it, so it keeps sending
through SES after you switch back.

1. In the admin app, Email providers, make SES the active provider.
2. In a test organisation, register a sending domain and add the DNS records it shows. Wait until it reads verified.
3. In the admin app, make Resend the active provider again. The test domain stays with SES.
4. Add an email channel for each simulator address and send a test announcement from the test domain to them:
   - `success@simulator.amazonses.com`: delivered; nothing happens.
   - `bounce@simulator.amazonses.com`: a permanent bounce; the address must show as blocked within a minute.
   - `complaint@simulator.amazonses.com`: a complaint; the address must show as blocked.
   - `ooto@simulator.amazonses.com`: an automatic reply; delivered; nothing happens.
5. Reply test: set up replies on your own domain for the test organisation (it goes with the domain's provider, SES), add the
   MX record shown, send an announcement to an address you own, reply to it, and see the reply as a conversation.

## 10. Switch to SES

Do these in order. Stop at the first one that fails.

1. Production access is granted (section 8) and tenant management is still on for the account.
2. Sections 3 to 7 are done and the subscriptions are confirmed.
3. The mailbox-simulator test in section 9 passed, including the bounce blocking an address.
4. With SES active, a test sign-up (an invitation or confirmation email to your verified address, or to anyone once production access is granted) arrived.
5. No customer domain still sends through Resend, or you accept that **conversation replies** (answering a reply from the
   conversation screen) go through the active provider and not through the provider that holds the domain (issue 765).
   Platform email (invites, confirmations) goes through the active provider too.
6. In the admin app, Email providers, make SES the active provider. It is audited and reversible: choosing Resend again
   switches back at once, and domains stay with the provider that holds them.

## Pausing one organisation

In the SES console, open Tenant management, choose the organisation's tenant (named `org-<organisation id>`), and switch its
sending off. Sending for the others is not affected. The organisation's page in the admin app then shows "Email sending:
paused". Switching it back on in the console resumes sending. The console's labels may differ from this wording; the AWS page on
tenant management has the current ones.

## Troubleshooting

| Sign | Likely cause |
| ---- | ------------ |
| Webhook answers 503 | `ses_sns_topic_arns` empty, or a received-mail announcement names a bucket or prefix other than `ses_inbound_bucket` and `inbound/` (the api log says which) |
| Subscription stays `PendingConfirmation` | The api is not reachable over HTTPS from AWS, or the topic is not in `ses_sns_topic_arns` |
| Replies never appear | The domain's MX record does not point at `inbound-smtp.us-east-1.amazonaws.com`, the receipt rule set is not active, or the rule has no S3 action |
| "Sending is switched off for this organisation" | The tenant is paused (see above) or the account is suspended |
| "still in its start-up stage" | The account is still in the sandbox: section 8 |
| A read fails with "forbidden" | The access key's policy does not match the bucket name: recreate it from `iam-policy.json` |

Not verified by tests: the policy files and commands here were written against the AWS documentation and have not been run in
an account. If AWS rejects one, fix the file and tell the owner of the repository.
