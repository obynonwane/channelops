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
[Protecting your sending name](#protecting-your-sending-name) ·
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
  `channelops-messaging`, attach the policy below, create one access key, and put it in the Ansible vault (section 6).
  Rotate it when someone with access leaves. The name says messaging, not SES, so a later SMS permission can join the
  same policy (an IAM policy cannot be renamed). Today the policy allows only SES and reading received mail from the
  bucket; it has no SMS or SNS statement. The topics and the bucket keep their `channelops-ses-*` names.
- **Instance role.** The server has no role today. This route needs an IAM role, an instance profile and an
  `iam_instance_profile` on the instance added to `deploy/terraform`, the same policy attached to the role, and
  `http_put_response_hop_limit = 2` in `deploy/terraform/main.tf`. That last change lets every container on the server read
  the server's credentials, so it is a decision to make deliberately. That work is not done here. Do not attach a role by hand and
  run `terraform apply` afterwards: Terraform would take it off again.

```bash
fill iam-policy.json > /tmp/channelops-messaging-policy.json
aws iam create-policy --policy-name channelops-messaging --policy-document file:///tmp/channelops-messaging-policy.json
aws iam create-user --user-name channelops-messaging
aws iam attach-user-policy --user-name channelops-messaging --policy-arn arn:aws:iam::$ACCOUNT_ID:policy/channelops-messaging
aws iam create-access-key --user-name channelops-messaging     # shows the key once; keep it for section 6
```

The policy lets the api and worker send, manage sending domains and their tenants, and read received mail from the bucket.
It lists the bucket too, because without that S3 answers "forbidden" for a message that is simply gone.

## Sections 3 to 5 with Terraform (recommended)

`deploy/terraform-ses` creates what sections 3, 4 and 5 create by hand: the two topics with their policy, the private bucket with
its two-day expiry and policy, and the receipt rule set and rule, made active. It keeps its own state, apart from the server's, and
reads the policy files in this folder. Use this route or the commands in sections 3 to 5, not both: the same names would clash. If
you already made these by hand, stay on the manual route: moving them into Terraform needs `terraform import` for each resource, which
this guide does not cover.

The login you use needs rights over SNS topics, S3 buckets and SES receipt rules, and over the state bucket.

**Check for an active rule set first.** An account has one active receipt rule set per region, and applying this makes `channelops`
the active one.

```bash
aws ses describe-active-receipt-rule-set --region us-east-1
```

An empty answer (no `Metadata` name) means none is active, and you can go on. If a name comes back, set `manage_rule_set = false` in
`terraform.tfvars` below: Terraform then creates only the topics and the bucket, and you add the rule to that existing set by hand
with section 5 (use the `inbound_topic_arn` and `inbound_bucket` outputs in the rule). With `manage_rule_set = false` the plan shows 9
to add instead of 12.

**The short way.** `deploy/terraform-ses/apply.sh` first switches to `main` and pulls it (it stops if you have uncommitted changes; `--no-update` skips this), then does the checks, init and plan below, asks you to type `apply`, then applies and prints the values for `main.yml`. `deploy/terraform-ses/apply.sh --plan-only` stops after the plan. Or run the commands yourself:

**Apply.** Point Terraform at its state and read the plan before you apply:

```bash
cd deploy/terraform-ses
cp backend.hcl.example backend.hcl            # set your state bucket; the key is already channelops/ses/terraform.tfstate
cp terraform.tfvars.example terraform.tfvars  # optional: every value is a default
terraform init -backend-config=backend.hcl
terraform plan
```

The plan should show 12 to add and nothing to change or destroy. Then `terraform apply`.

**Read the outputs.** They are the values `main.yml` needs in section 6, and the two ARNs section 7 uses:

```bash
terraform output
EVENTS_ARN=$(terraform output -raw events_topic_arn)
INBOUND_ARN=$(terraform output -raw inbound_topic_arn)
```

`ses_sns_topic_arns`, `events_topic_arn` and `inbound_bucket` are the values for `ses_sns_topic_arns`, `ses_events_topic_arn`
and `ses_inbound_bucket` in `main.yml`.

By hand, the short version is in [terraform-ses/README.md](../terraform-ses/README.md). To take it all down on purpose, run `deploy/terraform-ses/destroy.sh` (`--plan-only` first to see what goes). It destroys through a temporary copy without the guard, empties the bucket, and only goes ahead when you type your AWS account id. It leaves `main.tf` and its guard alone.

The topics, the bucket and the rule set cannot be destroyed by a plan: they carry `prevent_destroy`, because removing a topic would
orphan its subscriptions and the ARNs in `main.yml`. Take the guard out in `main.tf` on purpose if you ever need to.

## 3. The two topics

The commands for the manual route (skip sections 3 to 5 if you used Terraform above).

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

What each setting does and why it is needed:

+----------------------------------+------------------+----------------------------------------------------------------+
| Setting                          | What it is       | Why it is needed                                               |
+==================================+==================+================================================================+
| `ses_region`                     | The AWS region   | SES is regional. The api and worker must call the region that  |
|                                  | where SES, the   | holds your verified sending domain, or sending fails.          |
|                                  | two topics and   |                                                                |
|                                  | the bucket live  |                                                                |
+----------------------------------+------------------+----------------------------------------------------------------+
| `ses_sns_topic_arns`             | Both topics,     | An allow-list. SES reports bounces, complaints and replies by  |
|                                  | comma-separated: | calling a public webhook. The api accepts only messages from   |
|                                  | events and       | these topics, so nobody else can post fake ones.               |
|                                  | inbound          |                                                                |
+----------------------------------+------------------+----------------------------------------------------------------+
| `ses_events_topic_arn`           | The events topic | When a customer adds a sending domain, the api sets it up in   |
|                                  | only             | SES and sends its bounce and complaint events to this topic.   |
+----------------------------------+------------------+----------------------------------------------------------------+
| `ses_inbound_bucket`             | The bucket that  | SES saves each reply here and announces it on the inbound      |
|                                  | holds received   | topic. The api reads the email from the bucket to attach the   |
|                                  | mail             | reply to its thread.                                           |
+----------------------------------+------------------+----------------------------------------------------------------+
| `ses_platform_configuration_set` | Optional. A set  | Lets bounces of sign-in and invite mail come back too. Leave   |
|                                  | for mail that    | it unset until you have created the set (below).               |
|                                  | belongs to no    |                                                                |
|                                  | organisation     |                                                                |
+----------------------------------+------------------+----------------------------------------------------------------+

The api receives all five as `SES_REGION`, `SES_SNS_TOPIC_ARNS`, `SES_EVENTS_TOPIC_ARN`, `SES_INBOUND_BUCKET` and
`SES_PLATFORM_CONFIGURATION_SET`. The worker receives only `SES_REGION` and `SES_PLATFORM_CONFIGURATION_SET`. With
`ses_region` empty, SES is off. With `ses_sns_topic_arns` empty, the webhook rejects every notice. With
`ses_events_topic_arn` or `ses_inbound_bucket` empty, only that feature (bounces for customer domains, replies) stops.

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

SES drops a notice into a topic when an email bounces, gets a complaint, or when someone replies. Nobody listens to a topic
until you subscribe to it. Subscribing tells AWS: when something lands in this topic, send it to this web address. The
address is the api's webhook, `https://<api domain>/webhooks/email/ses`, where `<api domain>` is `channelops_domains.api` in
`main.yml` (for example `api.channelops.gatrevo.com`). Do it once for each of the two topics. Do not open the address in a
browser: you subscribe with the commands below or in the AWS console.

Deploy first. AWS asks the address to confirm, and the api answers only once it runs with the settings of section 6.

**With the script (easiest).** From the repo root, after the deploy:

```bash
deploy/ses/subscribe.sh            # --check only shows what exists; --domain <api domain> overrides main.yml
```

It reads the api address from `main.yml`, subscribes both topics, waits until the api has confirmed them, and sets the
longer retry. You type `subscribe` to go ahead, and it is safe to run again. The two ways below do the same by hand.

**With the terminal**, signed in to AWS as in section 1:

```bash
# EVENTS_ARN and INBOUND_ARN come from "Read the outputs" (Terraform) or section 3 (by hand); set them again in a new shell
for ARN in $EVENTS_ARN $INBOUND_ARN; do
  aws sns subscribe --region $AWS_REGION --topic-arn $ARN --protocol https --notification-endpoint https://<api domain>/webhooks/email/ses
done
aws sns list-subscriptions-by-topic --region $AWS_REGION --topic-arn $EVENTS_ARN
```

**With the AWS console**, for each of the two topics: open SNS in your SES region, then Topics, click the topic, Create
subscription. Set Protocol to HTTPS, set Endpoint to `https://<api domain>/webhooks/email/ses`, and click Create subscription.
After a few seconds the topic's Subscriptions list must show Status Confirmed, not Pending confirmation. The longer retry below can
only be set with the terminal.

The api confirms each subscription itself. The list must show a subscription ARN, not `PendingConfirmation`. If it stays
pending, check the api log for `email-webhook` lines, and that the topic is in `ses_sns_topic_arns`.

SNS gives up on a delivery after about three tries a minute apart. Give both subscriptions a longer retry (15 retries over
about half an hour, and never more than 41 minutes; SNS allows at most an hour), so a redeploy or a short outage of the api does not lose a reply (the stored copy
expires after two days and nothing takes it in again by itself):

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

In the admin app, open **Email deliverability**, type a reason next to the organisation and choose **Pause email**. Its
announcements are held with a plain note and go out when you choose **Resume email**; nothing is lost. The same page shows
each organisation's bounce and spam-report rates over the last 7 days, and the app pauses an organisation by itself at the
pause rates (see below). In the SES console you can also switch an organisation's tenant (named `org-<organisation id>`) off
under Tenant management; the console's labels may differ from this wording.

## Protecting your sending name

The app limits and watches sending so that one customer's bad list does not damage the domain everyone shares. Everything
below is a setting in the admin app under **Email sending limits**; changes are audited and take effect on the next send.

What the app does without you:
- A sending domain starts at 200 emails a day and the limit doubles each day it sends, up to the most you set. Mail over the
  limit is held and goes out the next day. **Set the most to your SES account's daily sending quota** before the first customer
  sends (SES console, Account dashboard).
- Addresses that bounced, complained or unsubscribed are never mailed again. Every email carries a signed one-click unsubscribe.
- At 2% bounces or 0.1% spam reports (over 7 days, once at least 100 emails went out) an alert shows on the admin pages and
  goes by email to the staff addresses you list. At 5% or 0.3% the organisation's email is paused. You can turn the automatic
  pause off, change every number, and pause or resume by hand.
- People who add email contacts tick that the contacts expect to hear from them; who ticked and when is stored.

What stays with you:
1. **DNS for the platform's own sending domain.** Add the SPF, DKIM (three CNAME records from SES) and DMARC records for the
   domain that sends invitations and confirmations. Start DMARC at `p=none` with a `rua=` address you read, then move to
   `quarantine` when the reports are clean. Gmail and Yahoo expect DMARC from anyone sending in volume.
2. **Production access** (section 8) before any customer sends.
3. **Google Postmaster Tools.** Add each sending domain you own (and ask customers on their own domain to add theirs) to see
   Google's view of spam rate and reputation. The app cannot read it for you.
4. **Warm-up.** Expect the first days to be slow by design: a new customer domain sends 200, then 400, then 800. Raise one
   organisation's limit under **A limit for one organisation** only when you know its list is clean.
5. **Read the alert emails.** They are the signal to look at the organisation's list before the providers do.

Not covered: what Gmail, Yahoo or Outlook do with the mail once it is accepted. A good name takes weeks of clean sending.

## Troubleshooting

+-----------------------+----------------------------------------------------------------------------------------------+
| Sign                  | Likely cause                                                                                 |
+=======================+==============================================================================================+
| Webhook answers 503   | `ses_sns_topic_arns` empty, or a received-mail announcement names a bucket or prefix other   |
|                       | than `ses_inbound_bucket` and `inbound/` (the api log says which)                            |
+-----------------------+----------------------------------------------------------------------------------------------+
| Subscription stays    | The api is not reachable over HTTPS from AWS, or the topic is not in `ses_sns_topic_arns`    |
| `PendingConfirmation` |                                                                                              |
+-----------------------+----------------------------------------------------------------------------------------------+
| Replies never appear  | The domain's MX record does not point at `inbound-smtp.us-east-1.amazonaws.com`, the receipt |
|                       | rule set is not active, or the rule has no S3 action                                         |
+-----------------------+----------------------------------------------------------------------------------------------+
| "Sending is switched  | The tenant is paused (see above) or the account is suspended                                 |
| off for this          |                                                                                              |
| organisation"         |                                                                                              |
+-----------------------+----------------------------------------------------------------------------------------------+
| "still in its         | The account is still in the sandbox: section 8                                               |
| start-up stage"       |                                                                                              |
+-----------------------+----------------------------------------------------------------------------------------------+
| A read fails with     | The access key's policy does not match the bucket name: recreate it from `iam-policy.json`   |
| "forbidden"           |                                                                                              |
+-----------------------+----------------------------------------------------------------------------------------------+

Not verified by tests: the policy files and commands here were written against the AWS documentation and have not been run in
an account. If AWS rejects one, fix the file and tell the owner of the repository.
