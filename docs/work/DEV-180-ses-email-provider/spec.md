---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-28
---

# Spec: Amazon SES as an email provider

Amazon SES becomes a second email company next to Resend. Staff can make it the active provider; a customer's domain is then
registered, verified and sent from through SES, with each organisation's sending reputation kept apart (one SES tenant per
organisation). Bounces and complaints block addresses as they do today, and replies sent to the customer's domain arrive through SES
as conversations. The one-time AWS setup is written down in `deploy/` for the owner to run; the apps do the rest by themselves.

## Requirements
Sending and domains:
1. `ses` is an email provider in the api and the worker registries and appears in the staff Email providers list. It is a production
   provider only when `SES_REGION` is set; otherwise `configured()` is false and choosing it shows a plain message.
2. `send` delivers a message through SES with its subject, text and HTML, `Reply-To`, our own headers (`In-Reply-To`,
   `References`, `List-Unsubscribe`, the reply address) and attachments, as one raw message built by the adapter. The returned id
   is the SES message id.
3. `domains.register(name)` creates the sending domain at SES with SES's own signing keys and a custom return address on a
   subdomain of the domain (so SPF lines up with the customer's domain), and returns the DNS records to add. The records
   use the same shape the screens already show. A domain that the customer has not yet set up reads as not verified.
4. `domains.read` reports `verified` only when SES says the domain can send, its signing is confirmed and its return address
   is confirmed. `verify` asks SES to look again and never fails the caller. `remove` deletes the domain at SES and takes it from
   the organisation's tenant.
5. Registering a domain also makes sure the organisation has a tenant and a configuration set at SES, and puts the domain and the
   configuration set under that tenant. A send from that domain names the tenant, so SES counts its bounces and complaints against
   that organisation alone.
6. When SES refuses to send for a paused tenant, or because the account is still in its limited start-up state (only
   verified addresses, small daily volume), the send fails with a plain message that says so and no stack trace. The delivery
   screens show it as they show any failed send.
7. Staff can see whether an organisation's sending at SES is healthy or paused, on that organisation's page in the admin app.
   Pausing and resuming is done in the AWS console (written in the deploy notes), not built here.

Bounces and complaints:
8. `POST /webhooks/email/ses` accepts SNS messages. It checks SNS's signature (the certificate address must be an Amazon SNS
   address over https) and that the topic is one of `SES_SNS_TOPIC_ARNS`, answers 401 for a bad signature and 503 while no topic is
   set, and confirms a subscription when SNS asks (only for a topic on the list).
9. A bounce or complaint notice becomes our own event: a permanent bounce is hard, a transient one is soft, a complaint is a
   complaint, one event for each recipient. An event is applied by the rules that already hold (an address counts only when
   exactly one organisation has an email channel for it).

Received replies:
10. For a reply domain (ADR 0037) the customer is given the one record that sends its mail to SES. A message sent to that domain
    is stored by SES in the private bucket and announced to `POST /webhooks/email/ses`.
11. The notice carries the message id, sender, recipients, subject and SES's spam, virus and sender-check results. A message SES
    marks as carrying a virus, and one that fails its sender checks as the existing rule says (DMARC fail), is rejected and
    recorded with no body, as today.
12. `fetch` reads the stored message, refusing one over 30 MB (SES allows up to 40 MB) before reading it, and returns the text,
    HTML, headers and the list of attachments in our own shape. `downloadAttachment` returns one attachment's bytes, within the
    existing 10 MB limit. Attachments are scanned and kept in R2 by the existing code, so the total kept per message stays at the
    existing 10 MB and ten files.
13. A message that cannot be read yet is answered 502 so SNS retries; one that can never be read is recorded and answered 200
    (the same fix as #743, so the adapter does not repeat that problem).

Setup and safety:
14. No code outside the adapter folders names SES or imports the AWS SDK (the existing test holds). Every new variable is in each
    app's `.env.example`. A missing or wrong setting shows a plain message.
15. One shared contract test suite passes for the SES adapter, and the api and worker copies stay in step. No test calls AWS.
16. `deploy/` has the AWS setup (bucket with expiry, receipt rule, topics, the instance role's permissions, how to request
    production access and how to test with SES's mailbox simulator). `CLAUDE.md` and the deploy docs say the apps run as Docker
    images on an AWS instance, not Railway.

## Design
```
send:     mailer -> registry (provider of the domain) -> ses.send(raw message, tenant=org) -> SES
domains:  registerDomain -> ses.domains.register -> tenant + config set (once per org) + identity -> DNS records for the customer
events:   SES -> config set -> SNS topic -> POST /webhooks/email/ses -> verify -> applyEmailEvent
replies:  customer's reply domain MX -> SES -> receipt rule -> S3 (2-day expiry) + SNS -> POST /webhooks/email/ses
          -> inbound.parse (verify, notice) -> takeInInboundEmail -> inbound.fetch (S3 + parse) -> existing store, scan, R2
```
The new adapter is `ses.ts` in `api/src/services/email-providers/` and in the worker's copy (send only in the worker). The webhook
route is the existing `/webhooks/email/:provider`, which already serves any provider with an `events` or `inbound` part; it only
needs to await `parse` and to let the adapter answer SNS's subscription message.

### Data
No table changes: a domain already records its provider and that provider's id (`org_email_domains.provider`, `provider_domain_id`).
The SES domain id is the domain name. The organisation's tenant name is derived from its id and is not stored (SES is asked, not
remembered). If the build shows a stored value is needed, it comes as a migration with a DOWN in the same PR.

### Interfaces
- `EmailProvider.send(message, options?: { apiKey?: string; tenant?: string })` and
  `domains.register(name, options?: { receiving?: boolean; tenant?: string })`. `events.parse` and `inbound.parse` may return a
  promise. Existing adapters change nothing but their types. Callers await.
- Environment (api and worker unless noted): `SES_REGION` (default none; `us-east-1` for this deployment),
  `SES_INBOUND_BUCKET` and `SES_SNS_TOPIC_ARNS` (api), and the SDK's own `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` only as a
  fallback when there is no instance role.
- New dependencies: AWS SDK clients for SES (version 2), S3 (already in the api) and nothing for SNS (we verify its messages
  ourselves with Node's crypto); a mail parser (`mailparser`) in the api.
- Staff screen: a read-only "Email sending" line on the admin organisation page (healthy / paused).
- Docs: `deploy/` SES guide and IAM policy file, `.env.example` files, `CLAUDE.md` (email row and deployment), `SAAS_PRD.md` email
  sections.

### Role and route matrix
The webhook is not a role route: its check is SNS's signature. No customer route is added; the staff line is read-only and sits
behind the existing staff login.

+----------------------------+----------------+----------------+--------+---------+----------+-------------+-----------+
| Route                      | Needs          | No membership  | Viewer | Drafter | Operator | Space Admin | Org Admin |
+============================+================+================+========+=========+==========+=============+===========+
| `POST /webhooks/email/ses` | valid SNS      | 401 (bad       | n/a    | n/a     | n/a      | n/a         | n/a       |
|                            | signature      | signature)     |        |         |          |             |           |
+----------------------------+----------------+----------------+--------+---------+----------+-------------+-----------+
| admin organisation page    | staff login    | 401            | n/a    | n/a     | n/a      | n/a         | n/a       |
| (read-only line)           |                |                |        |         |          |             |           |
+----------------------------+----------------+----------------+--------+---------+----------+-------------+-----------+

## Policy check
+--------------------------------------------------+--------+----------------------------------------------------------+
| Policy                                           | Result | Note                                                     |
+==================================================+========+==========================================================+
| Consistent with SAAS_PRD.md (or the departure is | pass   | email sections updated in this unit                      |
| stated)                                          |        |                                                          |
+--------------------------------------------------+--------+----------------------------------------------------------+
| Locked stack and accepted ADRs not contradicted, | pass   | carries out 0036; ADR 0039 records the decisions it adds |
| or a new ADR                                     |        |                                                          |
+--------------------------------------------------+--------+----------------------------------------------------------+
| CLAUDE.md product rules hold (plain language,    | pass   | no customer-facing mention of SES                        |
| env gate, UTC, one variant per platform)         |        |                                                          |
+--------------------------------------------------+--------+----------------------------------------------------------+
| Layering: routes HTTP only, services logic,      | pass   | adapter code stays in `email-providers/`; route          |
| repositories queries                             |        | unchanged but for `await`                                |
+--------------------------------------------------+--------+----------------------------------------------------------+
| Migrations have a working DOWN and replay on an  | n/a    | no schema change planned                                 |
| empty database                                   |        |                                                          |
+--------------------------------------------------+--------+----------------------------------------------------------+
| Tenant isolation: no query can return another    | pass   | an event counts only when one organisation owns the      |
| org's rows                                       |        | address; a tenant never mixes organisations              |
+--------------------------------------------------+--------+----------------------------------------------------------+
| Access: a role-by-route table names the role     | pass   | no role route added                                      |
| every changing route needs                       |        |                                                          |
+--------------------------------------------------+--------+----------------------------------------------------------+
| Secrets stay out of code, logs, images,          | pass   | instance role by default                                 |
| telemetry; new env vars in .env.example          |        |                                                          |
+--------------------------------------------------+--------+----------------------------------------------------------+
| API contract change: api and web released        | n/a    | no web change; api, worker and admin together            |
| together                                         |        |                                                          |
+--------------------------------------------------+--------+----------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in    | pass   | requirement 16                                           |
| this unit                                        |        |                                                          |
+--------------------------------------------------+--------+----------------------------------------------------------+
| Decision made or changed (write the ADR now)     | yes    | ADR 0039, Proposed                                       |
+--------------------------------------------------+--------+----------------------------------------------------------+

## Flagged concerns
- SES replaces the `Message-ID` header of what it sends. Reply routing therefore must rely on the reply address token (ADR 0037's
  main mechanism), not on the message id. The build checks this against SES and a test covers it.
- The AWS facts used here (tenant and configuration-set calls, what a reply notice carries, the raw-message limit) come from AWS's
  documentation and are confirmed again against the SDK during the build, in the PR that uses them.
- Real sending cannot be proven by tests. The acceptance check is run by the owner in the AWS sandbox (a verified address and SES's
  mailbox simulator) after the setup; production access can take days and should be requested now.
- Daily per-organisation limits on received mail (discussed with the owner) are not in this unit. The existing limits stay: 10 MB per
  file, ten files and 10 MB kept per message, plus the size cap in requirement 12.

- SES pricing plans (seen in the AWS console, 2026-12-28): the Essentials, Pro and Enterprise plans list tenants only under
  Enterprise ($500 a month per region). Per-customer tenants therefore need à la carte pricing (about $0.10 per 1,000 sent plus
  $0.005 per tenant a month and $0.000005 per recipient), which is also the cheapest. The account must be on à la carte before real
  traffic; step 6 of the SES setup shows whether tenant management is offered. If it is not, the tenant design is revisited before build.

## Open questions resolved
- Region -> `us-east-1`; SES prices are the same in every region.
- Replies through SES -> in this unit.
- Reputation apart per customer -> one tenant per organisation (ADR 0039).
- Credentials -> the instance role; a key only as fallback.
- Where received mail is kept -> R2 and the database as today; S3 is a two-day landing place (ADR 0039).

## Out of scope
- Customers bringing their own SES key; moving an existing domain from Resend to SES; pausing or resuming a tenant from the admin app;
  daily per-organisation limits on received mail; SES dedicated IP addresses; the SES pricing plans (à la carte pricing is
  assumed).
