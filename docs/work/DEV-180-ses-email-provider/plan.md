---
stage: plan
status: done      # draft | approved | in-progress | done | superseded
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-28
branch: feat/dev-180-ses-email-provider
---

# Plan: Amazon SES as an email provider

Amazon SES is added as a second email company, in four steps that each ship on their own. First, sending and domains, with one SES
tenant per customer organisation so one customer's bad list never harms another. Second, bounces and complaints, which block
addresses as they do today. Third, replies that customers receive through SES. Fourth, the AWS setup files and the documents,
including the correction that the apps run as Docker images on an AWS instance, not Railway. Resend stays the active provider
throughout; switching to SES is a staff decision made only after AWS grants production access.

## Execution detail

### Files that change
PR 1, sending and domains:
- `api/src/services/email-providers/provider.ts` and `worker/src/services/email-providers/provider.ts` (modified): optional `tenant` on
  `send` and `domains.register`; `events.parse` and `inbound.parse` may return a promise.
- `api/src/services/email-providers/ses.ts` and `worker/src/services/email-providers/ses.ts` (new): the adapter (send as a raw
  message, domains, tenant and configuration set, plain failure messages). The worker copy sends only.
- `api/src/services/email-providers/registry.ts` and the worker's (modified): register `ses`, configured when `SES_REGION` is set.
- `api/src/services/email-domains.ts`, the mailer in api and worker (modified): pass the organisation's tenant name and await `parse`.
- `tools/fixtures/email-provider-names.json` (modified): add `ses` to the production names both registries are checked against.
- `api/src/routes/admin/*` org page route, `api/src/services/admin/*` and `admin/src/app/orgs/[id]/` (modified): the read-only
  "Email sending" healthy / paused line.
- `api/package.json`, `worker/package.json` (modified): SES version 2 client; `api/.env.example`, `worker/.env.example` (modified): `SES_REGION`.
- `api/src/__tests__/email-provider-contract.test.ts` and its siblings, `ses-adapter.test.ts` (new), `worker/src/__tests__/ses-sender.test.ts` (new).

PR 2, bounces and complaints:
- `api/src/routes/email-webhook.ts` (modified): await `parse`; let the adapter answer SNS's subscription message.
- `api/src/services/email-providers/ses-events.ts` (new): SNS signature check (certificate address must be an Amazon SNS https
  address), topic check against `SES_SNS_TOPIC_ARNS`, bounce / complaint to our events.
- `api/.env.example` (modified): `SES_SNS_TOPIC_ARNS`.
- `api/src/__tests__/ses-events.test.ts` (new) and additions to `email-webhook.test.ts`.

PR 3, received replies:
- `api/src/services/email-providers/ses-inbound.ts` (new): notice parsing (verdicts, sender checks), `fetch` from the S3 landing
  bucket with the 30 MB cap, `downloadAttachment`, 502 for a retryable fetch failure, 200 plus a record for a message that can never be read.
- `api/package.json` (modified): `mailparser`; `api/.env.example` (modified): `SES_INBOUND_BUCKET`.
- `api/src/__tests__/ses-inbound.test.ts` (new) and additions to the inbound contract tests.

PR 4, setup files and documents:
- `deploy/ses/` (new): bucket with a two-day expiry, receipt rule, topics, the instance role's permissions (IAM policy file),
  production-access request text, mailbox-simulator test steps, how to pause a tenant in the AWS console.
- `CLAUDE.md`, `deploy/*.md`, `SAAS_PRD.md` (modified): Docker on an AWS instance in place of Railway; email sections.
- `docs/adr/README.md` (modified, in the plan-approval commit): ADR 0039 added to the index.
- `docs/work/DEV-180-ses-email-provider/review.md`, `plan.md` (modified): review per PR; plan `done` in the last commit.

### Order of work
1. Plan approved; ADR 0039 flips to Accepted and enters the index in the same commit. Verify: `git log` shows the commit; `docs/adr/README.md` lists 0039.
2. PR 1. Add the options to the interface, then the api adapter, registry entry and fixture. Verify: `cd api && npm run typecheck && npm test -- email-provider`.
3. PR 1. Add the worker copy and the shared contract cases so both copies stay in step. Verify: `cd worker && npm run typecheck && npm test`.
4. PR 1. Tenant and configuration set made once per organisation when a domain is registered; the sender names the tenant. Verify: `ses-adapter.test.ts` covers register, read, verify, remove, tenant reuse, paused tenant and sandbox messages.
5. PR 1. The admin "Email sending" line. Verify: `cd admin && npm run typecheck && npm run lint`; open the organisation page in the browser.
6. PR 1 closes: lint ceilings, jscpd, `no-provider-names-outside-adapters.test.ts`, `/code-review`, merge on green.
7. PR 2. Add the SNS checks and event mapping. Verify: `ses-events.test.ts` covers a good bounce, a transient bounce, a complaint, a bad signature (401), no topic set (503), a foreign topic, and subscription confirmation.
8. PR 3. Add the reply flow. Verify: `ses-inbound.test.ts` covers a normal reply, a virus verdict, a failed sender check, an over-30 MB message, an unreadable message (200) and a retryable failure (502); no test calls AWS.
9. PR 3 and 2 each close with the same checks as step 6.
10. PR 4. Write the setup files and corrections. Verify: the `env-example` job passes; every new variable is listed; `grep -rn "Railway" CLAUDE.md deploy` shows only the deliberate mentions.
11. Plan `done` in the last commit; owner runs the AWS setup and the sandbox test (acceptance).

### Pull requests
- PR 1: sending, domains and tenants (steps 2 to 6). Gated by the contract tests and a green api, worker and admin build.
- PR 2: bounces and complaints (step 7). Needs PR 1 merged.
- PR 3: received replies (step 8). Needs PR 2 merged (same webhook).
- PR 4: setup files and documents (step 10), with the plan closed. Gated by the owner's AWS setup being runnable from the files.

### Risks and mitigations
- SES calls differ from what the documentation says -> each PR checks the calls against the SDK's own types and the AWS documentation before it merges; differences go in the Deviations log.
- SES replaces the `Message-ID` header -> reply routing uses the reply-address token; a test covers a reply with an unknown message id.
- SNS messages forged or replayed -> signature checked against an Amazon SNS https certificate address, topic must be on the list; a test for each refusal.
- A large or hostile received message -> the 30 MB cap is checked from the stored size before reading; attachments go through the existing scan and size rules.
- Switching to SES too early would reject platform mail in the sandbox -> Resend stays active; the deploy guide gives the order (production access, domain verified, test signup, then switch); the staff setting is audited and reversible.
- The à la carte plan was changed by the setup wizard once -> the deploy guide lists "plan must read À la carte" as a check before real traffic.

### Proof
- Tests: requirements 1 to 6 by the adapter and contract tests (PR 1); 7 by the admin line and its test; 8 and 9 by the events tests (PR 2);
  10 to 13 by the inbound tests (PR 3); 14 by the existing no-provider-names test and the `env-example` job; 15 by the shared contract suite in api and worker; 16 by review of the files.
- Manual: with SES active in a throwaway environment, register the test domain and see the DNS records; after the owner's setup, send a
  designed email with an attachment to the verified address in the sandbox; send to SES's bounce and complaint simulator addresses and see
  the address blocked; reply to a customer's domain and see a conversation; switch back to Resend and see Resend domains unchanged.
  This part is run by the owner in AWS and is stated as not verified by tests.

## Deviations log
- 2026-12-28 (PR 1): `domains.verify` for SES does nothing. SES has no call that makes it check the DNS records sooner, and it checks on its own schedule; the status read that follows reports the outcome. The spec said "asks SES to look again".
- 2026-12-28 (PR 1): `register` ignores `receiving` for SES until PR 3, which adds the receiving record and the reply-domain check.
- 2026-12-28 (PR 1): the staff "Email sending" line is served by `GET /admin/orgs/:id/email-sending` in `admin-email-providers.ts` and `services/org-email-sending.ts`, not under `services/admin/`; the admin component is `admin/src/app/orgs/email-sending.tsx`.
- 2026-12-28 (PR 1): three existing test lines now `await` a `parse` that may return a promise (`email-provider-adapters.test.ts`, `helpers/email-provider-contract.ts`). No assertion was loosened.
- 2026-12-28 (PR 1, review fix): the tenant is named only when the sending domain is held at a provider (worker email sender, invite email), never for platform mail or for the dispatcher's conversation reply, which does not know the domain's provider.
- 2026-12-28 (PR 1, review fix): `remove` also takes the domain out of its tenants first (`ListTenants`, `ListResourceTenants`, `DeleteTenantResourceAssociation`), because the account address is read from a tenant's own address.
- 2026-12-28 (PR 1): the api's answer-a-conversation path (`reply-dispatcher.ts`) sends with the active provider and does not choose by the provider that holds the sending domain. This was already so; it matters only once SES is active and a domain is still at Resend, so the deploy guide (PR 4) says to switch only when every domain is at SES or Resend mail is not in use. Not changed here.
- 2026-12-28 (PR 2): a new setting, `SES_EVENTS_TOPIC_ARN`, names the topic each organisation's configuration set publishes bounces and complaints to (an event destination made with the set). The spec named only `SES_SNS_TOPIC_ARNS`, the list of topics the webhook accepts; the events topic must be on that list. Both are in `api/.env.example`.
- 2026-12-28 (PR 2): the SNS checks are in `ses-sns.ts` and the bounce and complaint mapping in `ses-events.ts`, not one `ses-events.ts`. A subscription is confirmed by `events.parse`, so PR 3's `inbound.parse` ignores confirmations and a message is not confirmed twice.
- 2026-12-28 (PR 2): the shared contract (`helpers/email-provider-contract.ts`) now awaits `events.parse` and `inbound.parse` everywhere and checks a refused signature as a rejection or a throw, because SES's `parse` is asynchronous. No assertion was loosened.
- 2026-12-28 (PR 2): the tests sign SNS messages with a throwaway key made by `openssl` at run time (`helpers/sns-signing.ts`); no key is committed.

- 2026-12-28 (PR 2, review fix): `publishEvents` checks the events topic is on `SES_SNS_TOPIC_ARNS` and, when the event destination already exists, updates it instead of ignoring the conflict, so a changed topic reaches existing tenants.
- 2026-12-28 (PR 2, review fix): `ses-sns.ts` also refuses a message whose signing certificate is past its end date and keeps at most 8 certificates in its cache.
- 2026-12-28 (PR 2): `SES_REGION`, `SES_SNS_TOPIC_ARNS` and `SES_EVENTS_TOPIC_ARN` are added to `deploy/backend.env.example` and the Ansible app defaults in this PR, not PR 4, so the settings reach the containers as soon as they exist.
- 2026-12-28 (PR 3): a message that can never be read needed a rejection reason the table did not allow, so migration `0135_inbound_rejection_unreadable.sql` adds `unreadable` (down removes those rows and the value). Adapters signal it with `UnreadableMessageError`, and a message over the limit with `MessageTooLargeError` (the existing `too_large` reason); `takeInInboundEmail` records both and the webhook answers 200. Resend is not changed; #743 stays open for it.
- 2026-12-28 (PR 3): `InboundNotice` gains `rejectAs`, set by SES for a virus or failed sender check (DMARC) verdict, so such a message is recorded as spam without being read. The existing DMARC rule on the fetched message still applies to every provider.
- 2026-12-28 (PR 3): the SES message id is the provider message id, and the receipt rule must store messages under the prefix `inbound/` (a constant in `ses-inbound.ts`, written into the deploy files in PR 4). The bucket is `SES_INBOUND_BUCKET`; the notice itself is the S3 action's, which carries no body.
- 2026-12-28 (PR 3): a reply domain has no SES identity (SES needs none to receive). `register` with `receiving` returns the one MX record under an id that starts `receiving:`, its status is read by looking up the domain's MX record, not from SES, and `remove` asks SES for nothing. The spec said `register` "adds the receiving record".
- 2026-12-28 (PR 3): the sender-check result for a fetched message is read from the `Authentication-Results` line SES writes first; one further down the message is ignored.
- 2026-12-28 (PR 3): `SES_INBOUND_BUCKET` is in `api/.env.example`, `deploy/backend.env.example` and the Ansible app defaults.
- 2026-12-28 (PR 3, review fix): a received notice is checked against the settings: the receipt rule must store it in `SES_INBOUND_BUCKET` under `inbound/<message id>`, or `parse` refuses it with a plain not-set-up error (503, logged with the message id), so a wrong bucket or prefix is loud and SNS tries again instead of every reply being recorded as unreadable. A wrong bucket name at fetch time is a retryable failure too.
- 2026-12-28 (PR 3, review fix): the adapter keeps up to three parsed messages for 60 seconds instead of one for ever.
- 2026-12-28 (PR 4): the containers cannot read the server's AWS role (`deploy/terraform/main.tf` sets the metadata hop limit to 1 on purpose, and Terraform has no role at all), so the guide's recommended route is an access key for a dedicated IAM user in the Ansible vault, with the instance role named as the option that needs Terraform work and the hop limit raised. This changes what ADR 0039 says about credentials, so ADR 0040 (Proposed, for the owner to accept) records it, and 0039 has a pointer in its Later changes. The adapter is unchanged.
- 2026-12-28 (PR 4): the setup is in `deploy/ses/` as a guide, six JSON files (permissions, topic policy, bucket policy, bucket expiry, receipt rule, a longer SNS retry for the subscriptions) and the production-access text. The permissions include listing the bucket, because without it S3 answers "forbidden" for a message that is gone.
- 2026-12-28 (PR 4): the mailbox-simulator test registers the test domain with SES active for a moment and then switches back to Resend, because a new domain goes to the active provider and the active provider also sends platform email, which the sandbox restricts.
- 2026-12-28 (PR 4): the Railway statements were corrected in `CLAUDE.md`, `deploy/ARCHITECTURE.md` and `SAAS_PRD.md` (hosting, database, queue and secrets rows), and the PRD's email webhook section describes SES. `SAAS_PRD.html` is regenerated.
- 2026-12-28 (PR 4): the policy files and AWS commands were written from the AWS documentation and not run in an account; this is stated in the guide and the PR.

