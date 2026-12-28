---
stage: review
status: open
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-28
---

# Review: Amazon SES as an email provider

One section per pull request, appended in order. Disposition: **fix**, **accept** (reason given), **later** (issue named).

## PR #762: sending, domains and tenants (2026-12-28)

`/code-review high 762`

| # | Where | Finding | Severity | Disposition |
|---|-------|---------|----------|-------------|
| 1 | `worker/src/senders/email.ts` | Every send named the organisation's tenant, but the tenant exists only once the organisation registers a domain. An organisation sending from the platform address, or from a domain still at Resend, named a tenant that does not exist | Important | **fix**: the tenant is named only when the sending domain is held at a provider; the dispatcher's reply path no longer names one; tests for both cases |
| 2 | `api/src/services/invite-email.ts` | An invite sent from an organisation's own domain carried no tenant, so its bounces would count against the account | Important | **fix**: the invite names the organisation when it goes from a held domain; tests for both cases |
| 3 | `api/src/services/email-providers/ses-domains.ts` | `remove` did not take the domain out of its tenant | Important | **fix**: the domain is taken out of every tenant it is tied to before it is deleted; a failure to list tenants does not stop the delete; tests |
| 4 | `api/src/services/email-providers/ses-tenant.ts` | An empty tenant address gave malformed addresses and an unrelated AWS error later | Nit | **fix**: a clear error at that point; test |
| 5 | `api/src/services/email-providers/ses.ts` | SES is selectable before the events part exists, so our own blocking would not run if staff chose it after PR 1 | Nit | **accept**: SES is not selectable until `SES_REGION` is set, which no deployment does until the deploy guide (PR 4); the events part is PR 2 of this unit |
| 6 | `api/src/__tests__/admin-org-email-sending-route.test.ts` | No test reached the 200 answer | Nit | **fix**: a test creates an organisation and checks the answer |

### Process
- The two existing tests changed in PR 1 (`await` on `parse`, and the reply-dispatcher assertion) are in the plan's Deviations log. The reply-dispatcher change was reverted by the fix for #1, so that test is back to its original form.

## PR #763: bounces and complaints (2026-12-28)

`/code-review high 763`

| # | Where | Finding | Severity | Disposition |
|---|-------|---------|----------|-------------|
| 1 | `ses-tenant.ts` | The event destination was made only at registration and a conflict was ignored, so a changed topic never reached existing tenants | Important | **fix**: the destination is updated when it exists; the topic must be on the accepted list; tests |
| 2 | `reply-dispatcher.ts`, platform mail | Mail sent without a tenant has no configuration set, so its bounces are not published | Important | **accept** for platform mail (it goes to team members, and the SES account suppression list stops repeats); **later** for conversation replies: #765 |
| 3 | `email-bounces` repository | Events are not de-duplicated by event id (true for Resend as well) | Important | **later**: #764 |
| 4 | `ses-sns.ts` | No replay check on the message time | Nit | **accept**: SNS retries a message for days, so a short window would drop real ones; an expired signing certificate is now refused |
| 5 | `ses-sns.ts` | The certificate cache could grow without bound | Nit | **fix**: at most 8 entries, oldest dropped |
| 6 | deploy files | The new settings were missing from the deploy env lists | Nit | **fix**: added to `deploy/backend.env.example` and the Ansible defaults |
| 7 | `ses-events.test.ts` | A test named "not JSON" sent valid JSON | Nit | **fix**: it sends a message that is not JSON |

## PR #766: received replies (2026-12-28)

`/code-review high 766`

| # | Where | Finding | Severity | Disposition |
|---|-------|---------|----------|-------------|
| 1 | `ses-inbound.ts` | A wrong bucket name or prefix made every reply a permanent "unreadable" rejection answered 200 | Important | **fix**: the notice's bucket and key are checked against the settings in `parse` (loud 503, logged with the message id, retried); a missing bucket is a retryable failure; tests for each |
| 2 | `ses-domains.ts` | `read` answered a reply-domain record whenever SES had no identity of that name, hiding a deleted sending identity | Important | **fix**: a reply domain's id starts `receiving:`, so only such ids are read from DNS; a missing sending identity still errors; tests |
| 3 | `ses-inbound.ts` | An unset bucket gave a 502 that left nothing recorded | Nit | **fix**: refused in `parse` as not set up (503, logged) |
| 4 | `ses-inbound.ts` | A DMARC fail with a `p=none` policy is dropped as spam | Nit | **later**: #767 (it is the existing rule for every provider and the spec's decision) |
| 5 | `ses-inbound.ts` | One cached message pinned memory and was shared by concurrent requests | Nit | **fix**: up to three messages for 60 seconds; a test with two interleaved messages |
| 6 | `resend.ts` | Any Resend 404 became a permanent rejection | Nit | **fix**: the Resend change is removed; it was outside the plan and #743 stays open for Resend |
| 7 | `ses-inbound.ts` | A notice with no S3 action was dropped quietly; the prefix comment named a path not yet in the repo | Nit | **fix**: refused loudly with the message id; comment reworded |

## PR #768: setup files and documents (2026-12-28)

`/code-review high 768`

| # | Where | Finding | Severity | Disposition |
|---|-------|---------|----------|-------------|
| 1 | ADR 0039 | A "Later changes" note changed an accepted decision (instance role to an access key) | Important | **fix**: new ADR 0040 (Proposed, owner to accept) records it; 0039 only points to it; both are in the index |
| 2 | `.env.example` files, `ses-client.ts` | Still said credentials come from the instance's role | Nit | **fix**: reworded in the api, worker and deploy example files and in both `ses-client.ts` comments |
| 3 | `deploy/ses/README.md` | SNS gives up after about a minute, so an api outage could lose a reply | Nit | **fix**: a longer retry policy (`delivery-policy.json`) applied to both subscriptions; the guide says there is no tool yet to take in a reply SNS gave up on |
| 4 | `deploy/ses/*.json` | `us-east-1` was written into the policies | Nit | **fix**: a `REGION` placeholder filled from `AWS_REGION` |
| 5 | `deploy/ses/README.md` | The instance-role option said "attach the policy to the server's role" though Terraform has none | Nit | **fix**: says what Terraform needs first and that it is not done here |
| 6 | `deploy/ses/README.md` | "À la carte" stated as a hard prerequisite | Nit | **fix**: reworded to "tenant management is on"; the plan name is mentioned only as how it was enabled |
