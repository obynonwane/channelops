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

+---+-----------------------------------------------------------+--------------------------------+-----------+----------------+
| # | Where                                                     | Finding                        | Severity  | Disposition    |
+===+===========================================================+================================+===========+================+
| 1 | `worker/src/senders/email.ts`                             | Every send named the           | Important | **fix**: the   |
|   |                                                           | organisation's tenant, but the |           | tenant is      |
|   |                                                           | tenant exists only once the    |           | named only     |
|   |                                                           | organisation registers a       |           | when the       |
|   |                                                           | domain. An organisation        |           | sending domain |
|   |                                                           | sending from the platform      |           | is held at a   |
|   |                                                           | address, or from a domain      |           | provider; the  |
|   |                                                           | still at Resend, named a       |           | dispatcher's   |
|   |                                                           | tenant that does not exist     |           | reply path no  |
|   |                                                           |                                |           | longer names   |
|   |                                                           |                                |           | one; tests for |
|   |                                                           |                                |           | both cases     |
+---+-----------------------------------------------------------+--------------------------------+-----------+----------------+
| 2 | `api/src/services/invite-email.ts`                        | An invite sent from an         | Important | **fix**: the   |
|   |                                                           | organisation's own domain      |           | invite names   |
|   |                                                           | carried no tenant, so its      |           | the            |
|   |                                                           | bounces would count against    |           | organisation   |
|   |                                                           | the account                    |           | when it goes   |
|   |                                                           |                                |           | from a held    |
|   |                                                           |                                |           | domain; tests  |
|   |                                                           |                                |           | for both cases |
+---+-----------------------------------------------------------+--------------------------------+-----------+----------------+
| 3 | `api/src/services/email-providers/ses-domains.ts`         | `remove` did not take the      | Important | **fix**: the   |
|   |                                                           | domain out of its tenant       |           | domain is      |
|   |                                                           |                                |           | taken out of   |
|   |                                                           |                                |           | every tenant   |
|   |                                                           |                                |           | it is tied to  |
|   |                                                           |                                |           | before it is   |
|   |                                                           |                                |           | deleted; a     |
|   |                                                           |                                |           | failure to     |
|   |                                                           |                                |           | list tenants   |
|   |                                                           |                                |           | does not stop  |
|   |                                                           |                                |           | the delete;    |
|   |                                                           |                                |           | tests          |
+---+-----------------------------------------------------------+--------------------------------+-----------+----------------+
| 4 | `api/src/services/email-providers/ses-tenant.ts`          | An empty tenant address gave   | Nit       | **fix**: a     |
|   |                                                           | malformed addresses and an     |           | clear error at |
|   |                                                           | unrelated AWS error later      |           | that point;    |
|   |                                                           |                                |           | test           |
+---+-----------------------------------------------------------+--------------------------------+-----------+----------------+
| 5 | `api/src/services/email-providers/ses.ts`                 | SES is selectable before the   | Nit       | **accept**:    |
|   |                                                           | events part exists, so our own |           | SES is not     |
|   |                                                           | blocking would not run if      |           | selectable     |
|   |                                                           | staff chose it after PR 1      |           | until          |
|   |                                                           |                                |           | `SES_REGION`   |
|   |                                                           |                                |           | is set, which  |
|   |                                                           |                                |           | no deployment  |
|   |                                                           |                                |           | does until the |
|   |                                                           |                                |           | deploy guide   |
|   |                                                           |                                |           | (PR 4); the    |
|   |                                                           |                                |           | events part is |
|   |                                                           |                                |           | PR 2 of this   |
|   |                                                           |                                |           | unit           |
+---+-----------------------------------------------------------+--------------------------------+-----------+----------------+
| 6 | `api/src/__tests__/admin-org-email-sending-route.test.ts` | No test reached the 200 answer | Nit       | **fix**: a     |
|   |                                                           |                                |           | test creates   |
|   |                                                           |                                |           | an             |
|   |                                                           |                                |           | organisation   |
|   |                                                           |                                |           | and checks the |
|   |                                                           |                                |           | answer         |
+---+-----------------------------------------------------------+--------------------------------+-----------+----------------+

### Process
- The two existing tests changed in PR 1 (`await` on `parse`, and the reply-dispatcher assertion) are in the plan's Deviations log. The reply-dispatcher change was reverted by the fix for #1, so that test is back to its original form.

## PR #763: bounces and complaints (2026-12-28)

`/code-review high 763`

+---+------------------------+-----------------------------+-----------+-----------------------------------------------+
| # | Where                  | Finding                     | Severity  | Disposition                                   |
+===+========================+=============================+===========+===============================================+
| 1 | `ses-tenant.ts`        | The event destination was   | Important | **fix**: the destination is updated when it   |
|   |                        | made only at registration   |           | exists; the topic must be on the accepted     |
|   |                        | and a conflict was ignored, |           | list; tests                                   |
|   |                        | so a changed topic never    |           |                                               |
|   |                        | reached existing tenants    |           |                                               |
+---+------------------------+-----------------------------+-----------+-----------------------------------------------+
| 2 | `reply-dispatcher.ts`, | Mail sent without a tenant  | Important | **accept** for platform mail (it goes to team |
|   | platform mail          | has no configuration set,   |           | members, and the SES account suppression list |
|   |                        | so its bounces are not      |           | stops repeats); **later** for conversation    |
|   |                        | published                   |           | replies: #765                                 |
+---+------------------------+-----------------------------+-----------+-----------------------------------------------+
| 3 | `email-bounces`        | Events are not              | Important | **later**: #764                               |
|   | repository             | de-duplicated by event id   |           |                                               |
|   |                        | (true for Resend as well)   |           |                                               |
+---+------------------------+-----------------------------+-----------+-----------------------------------------------+
| 4 | `ses-sns.ts`           | No replay check on the      | Nit       | **accept**: SNS retries a message for days,   |
|   |                        | message time                |           | so a short window would drop real ones; an    |
|   |                        |                             |           | expired signing certificate is now refused    |
+---+------------------------+-----------------------------+-----------+-----------------------------------------------+
| 5 | `ses-sns.ts`           | The certificate cache could | Nit       | **fix**: at most 8 entries, oldest dropped    |
|   |                        | grow without bound          |           |                                               |
+---+------------------------+-----------------------------+-----------+-----------------------------------------------+
| 6 | deploy files           | The new settings were       | Nit       | **fix**: added to                             |
|   |                        | missing from the deploy env |           | `deploy/backend.env.example` and the Ansible  |
|   |                        | lists                       |           | defaults                                      |
+---+------------------------+-----------------------------+-----------+-----------------------------------------------+
| 7 | `ses-events.test.ts`   | A test named "not JSON"     | Nit       | **fix**: it sends a message that is not JSON  |
|   |                        | sent valid JSON             |           |                                               |
+---+------------------------+-----------------------------+-----------+-----------------------------------------------+

## PR #766: received replies (2026-12-28)

`/code-review high 766`

+---+------------------+----------------+-----------+------------------------------------------------------------------+
| # | Where            | Finding        | Severity  | Disposition                                                      |
+===+==================+================+===========+==================================================================+
| 1 | `ses-inbound.ts` | A wrong bucket | Important | **fix**: the notice's bucket and key are checked against the     |
|   |                  | name or prefix |           | settings in `parse` (loud 503, logged with the message id,       |
|   |                  | made every     |           | retried); a missing bucket is a retryable failure; tests for     |
|   |                  | reply a        |           | each                                                             |
|   |                  | permanent      |           |                                                                  |
|   |                  | "unreadable"   |           |                                                                  |
|   |                  | rejection      |           |                                                                  |
|   |                  | answered 200   |           |                                                                  |
+---+------------------+----------------+-----------+------------------------------------------------------------------+
| 2 | `ses-domains.ts` | `read`         | Important | **fix**: a reply domain's id starts `receiving:`, so only such   |
|   |                  | answered a     |           | ids are read from DNS; a missing sending identity still errors;  |
|   |                  | reply-domain   |           | tests                                                            |
|   |                  | record         |           |                                                                  |
|   |                  | whenever SES   |           |                                                                  |
|   |                  | had no         |           |                                                                  |
|   |                  | identity of    |           |                                                                  |
|   |                  | that name,     |           |                                                                  |
|   |                  | hiding a       |           |                                                                  |
|   |                  | deleted        |           |                                                                  |
|   |                  | sending        |           |                                                                  |
|   |                  | identity       |           |                                                                  |
+---+------------------+----------------+-----------+------------------------------------------------------------------+
| 3 | `ses-inbound.ts` | An unset       | Nit       | **fix**: refused in `parse` as not set up (503, logged)          |
|   |                  | bucket gave a  |           |                                                                  |
|   |                  | 502 that left  |           |                                                                  |
|   |                  | nothing        |           |                                                                  |
|   |                  | recorded       |           |                                                                  |
+---+------------------+----------------+-----------+------------------------------------------------------------------+
| 4 | `ses-inbound.ts` | A DMARC fail   | Nit       | **later**: #767 (it is the existing rule for every provider and  |
|   |                  | with a         |           | the spec's decision)                                             |
|   |                  | `p=none`       |           |                                                                  |
|   |                  | policy is      |           |                                                                  |
|   |                  | dropped as     |           |                                                                  |
|   |                  | spam           |           |                                                                  |
+---+------------------+----------------+-----------+------------------------------------------------------------------+
| 5 | `ses-inbound.ts` | One cached     | Nit       | **fix**: up to three messages for 60 seconds; a test with two    |
|   |                  | message pinned |           | interleaved messages                                             |
|   |                  | memory and was |           |                                                                  |
|   |                  | shared by      |           |                                                                  |
|   |                  | concurrent     |           |                                                                  |
|   |                  | requests       |           |                                                                  |
+---+------------------+----------------+-----------+------------------------------------------------------------------+
| 6 | `resend.ts`      | Any Resend 404 | Nit       | **fix**: the Resend change is removed; it was outside the plan   |
|   |                  | became a       |           | and #743 stays open for Resend                                   |
|   |                  | permanent      |           |                                                                  |
|   |                  | rejection      |           |                                                                  |
+---+------------------+----------------+-----------+------------------------------------------------------------------+
| 7 | `ses-inbound.ts` | A notice with  | Nit       | **fix**: refused loudly with the message id; comment reworded    |
|   |                  | no S3 action   |           |                                                                  |
|   |                  | was dropped    |           |                                                                  |
|   |                  | quietly; the   |           |                                                                  |
|   |                  | prefix comment |           |                                                                  |
|   |                  | named a path   |           |                                                                  |
|   |                  | not yet in the |           |                                                                  |
|   |                  | repo           |           |                                                                  |
+---+------------------+----------------+-----------+------------------------------------------------------------------+

## PR #768: setup files and documents (2026-12-28)

`/code-review high 768`

+---+------------------------+----------------+-----------+------------------------------------------------------------+
| # | Where                  | Finding        | Severity  | Disposition                                                |
+===+========================+================+===========+============================================================+
| 1 | ADR 0039               | A "Later       | Important | **fix**: new ADR 0040 (Proposed, owner to accept) records  |
|   |                        | changes" note  |           | it; 0039 only points to it; both are in the index          |
|   |                        | changed an     |           |                                                            |
|   |                        | accepted       |           |                                                            |
|   |                        | decision       |           |                                                            |
|   |                        | (instance role |           |                                                            |
|   |                        | to an access   |           |                                                            |
|   |                        | key)           |           |                                                            |
+---+------------------------+----------------+-----------+------------------------------------------------------------+
| 2 | `.env.example` files,  | Still said     | Nit       | **fix**: reworded in the api, worker and deploy example    |
|   | `ses-client.ts`        | credentials    |           | files and in both `ses-client.ts` comments                 |
|   |                        | come from the  |           |                                                            |
|   |                        | instance's     |           |                                                            |
|   |                        | role           |           |                                                            |
+---+------------------------+----------------+-----------+------------------------------------------------------------+
| 3 | `deploy/ses/README.md` | SNS gives up   | Nit       | **fix**: a longer retry policy (`delivery-policy.json`)    |
|   |                        | after about a  |           | applied to both subscriptions; the guide says there is no  |
|   |                        | minute, so an  |           | tool yet to take in a reply SNS gave up on                 |
|   |                        | api outage     |           |                                                            |
|   |                        | could lose a   |           |                                                            |
|   |                        | reply          |           |                                                            |
+---+------------------------+----------------+-----------+------------------------------------------------------------+
| 4 | `deploy/ses/*.json`    | `us-east-1`    | Nit       | **fix**: a `REGION` placeholder filled from `AWS_REGION`   |
|   |                        | was written    |           |                                                            |
|   |                        | into the       |           |                                                            |
|   |                        | policies       |           |                                                            |
+---+------------------------+----------------+-----------+------------------------------------------------------------+
| 5 | `deploy/ses/README.md` | The            | Nit       | **fix**: says what Terraform needs first and that it is    |
|   |                        | instance-role  |           | not done here                                              |
|   |                        | option said    |           |                                                            |
|   |                        | "attach the    |           |                                                            |
|   |                        | policy to the  |           |                                                            |
|   |                        | server's role" |           |                                                            |
|   |                        | though         |           |                                                            |
|   |                        | Terraform has  |           |                                                            |
|   |                        | none           |           |                                                            |
+---+------------------------+----------------+-----------+------------------------------------------------------------+
| 6 | `deploy/ses/README.md` | "À la carte"   | Nit       | **fix**: reworded to "tenant management is on"; the plan   |
|   |                        | stated as a    |           | name is mentioned only as how it was enabled               |
|   |                        | hard           |           |                                                            |
|   |                        | prerequisite   |           |                                                            |
+---+------------------------+----------------+-----------+------------------------------------------------------------+
