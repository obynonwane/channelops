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
