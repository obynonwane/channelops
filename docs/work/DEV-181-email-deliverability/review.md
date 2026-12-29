---
stage: review
status: open
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-29
---

# Review: Protect email deliverability

One section per pull request, appended in order. Disposition: **fix**, **accept** (reason given), **later** (issue named).

## PR #770: the block list on the email path (2026-12-29)

`/code-review high 770`

+---+---------------------------------------------+---------------------+-----------+----------------------------------+
| # | Where                                       | Finding             | Severity  | Disposition                      |
+===+=============================================+=====================+===========+==================================+
| 1 | `worker/src/processors/announcement.ts`     | The main send       | Important | **fix**: the check sits in the   |
|   |                                             | (immediate and      |           | per-channel loop for email and   |
|   |                                             | scheduled sends)    |           | SMS; test through                |
|   |                                             | never read the      |           | `processAnnouncement`            |
|   |                                             | block list, so the  |           |                                  |
|   |                                             | common case still   |           |                                  |
|   |                                             | reached blocked     |           |                                  |
|   |                                             | addresses           |           |                                  |
+---+---------------------------------------------+---------------------+-----------+----------------------------------+
| 2 | `worker/src/processors/channel-dispatch.ts` | A suppressed        | Important | **fix**: both suppression        |
|   |                                             | delivery returned   |           | returns call `completeIfDone`;   |
|   |                                             | without checking    |           | test                             |
|   |                                             | whether the         |           |                                  |
|   |                                             | announcement was    |           |                                  |
|   |                                             | finished, so it     |           |                                  |
|   |                                             | could stay          |           |                                  |
|   |                                             | `sending`           |           |                                  |
+---+---------------------------------------------+---------------------+-----------+----------------------------------+
| 3 | `worker/src/lib/suppression.ts`             | `lower(identifier)` | Nit       | **accept**: the scan is limited  |
|   |                                             | is not served by    |           | to one organisation's block      |
|   |                                             | the unique index,   |           | list, which is small next to a   |
|   |                                             | so each lookup      |           | send; a functional index can     |
|   |                                             | scans the           |           | come with the limits work if     |
|   |                                             | organisation's      |           | measurements ask for it          |
|   |                                             | block rows          |           |                                  |
+---+---------------------------------------------+---------------------+-----------+----------------------------------+
| 4 | `api/src/repositories/block-list.ts`        | Lower-casing only   | Nit       | **fix**: any identifier with `@` |
|   |                                             | when the platform   |           | is lower-cased; `isEmailBlocked` |
|   |                                             | is `email`; an      |           | also reads no-platform entries;  |
|   |                                             | entry with no       |           | test. Rows stored earlier with   |
|   |                                             | platform and an `@` |           | capitals still match, because    |
|   |                                             | kept its case;      |           | both reads compare lower-case    |
|   |                                             | `isEmailBlocked`    |           |                                  |
|   |                                             | ignored entries     |           |                                  |
|   |                                             | with no platform    |           |                                  |
+---+---------------------------------------------+---------------------+-----------+----------------------------------+
| 5 | `worker/src/processors/channel-dispatch.ts` | The check runs      | Nit       | **accept**: no side effect       |
|   |                                             | after link tracking |           | before the check, the cost is    |
|   |                                             | is prepared         |           | negligible                       |
+---+---------------------------------------------+---------------------+-----------+----------------------------------+
| 6 | `api/src/__tests__/block-list-case.test.ts` | The second test     | Nit       | **fix**: assertions look only at |
|   |                                             | depended on rows    |           | their own addresses              |
|   |                                             | from the first      |           |                                  |
+---+---------------------------------------------+---------------------+-----------+----------------------------------+
| 7 | unit docs                                   | Unit documents      | Nit       | **accept**: same as earlier      |
|   |                                             | travel with the fix |           | units; the gates are recorded by |
|   |                                             | PR                  |           | commits on the branch            |
+---+---------------------------------------------+---------------------+-----------+----------------------------------+

### Process
- Four existing announcement tests got a `blockList` read in their fake database; no assertion changed. Own commit.

## PR #771: events once, soft bounces, signed unsubscribe (2026-12-29)

`/code-review high 771`

+---+------------------------------------------------+----------------+--------------+---------------------------------+
| # | Where                                          | Finding        | Severity     | Disposition                     |
+===+================================================+================+==============+=================================+
| 1 | `api/migrations/0136_email_events_columns.sql` | The            | Nit          | **accept**: spec 13 puts every  |
|   |                                                | soft-bounce    |              | number on one deliverability    |
|   |                                                | settings       |              | page, built in PR 5, so the     |
|   |                                                | cannot be      |              | generic settings page does not  |
|   |                                                | edited in the  |              | list them. Names follow the     |
|   |                                                | admin app yet, |              | existing flat setting names;    |
|   |                                                | and their      |              | recorded in the plan's          |
|   |                                                | names differ   |              | Deviations log                  |
|   |                                                | from the       |              |                                 |
|   |                                                | spec's         |              |                                 |
+---+------------------------------------------------+----------------+--------------+---------------------------------+
| 2 | `api/src/services/unsubscribe-token.ts`        | Unsigned links | Pre-existing | **accept**: the old body route  |
|   |                                                | are still read |              | had the same hole; the spec     |
|   |                                                | until          |              | accepted 90 days so links in    |
|   |                                                | 2027-03-31, so |              | inboxes keep working (spec risk |
|   |                                                | an unsubscribe |              | 5). The cut-off is a fixed day  |
|   |                                                | can be forged  |              | in code                         |
|   |                                                | for that time  |              |                                 |
+---+------------------------------------------------+----------------+--------------+---------------------------------+
| 3 | `api/src/__tests__/unsubscribe.test.ts`        | A wall-clock   | Nit          | **fix**: removed; the unit test |
|   |                                                | assertion      |              | passes a fixed date             |
|   |                                                | would fail     |              |                                 |
|   |                                                | after the      |              |                                 |
|   |                                                | cut-off day    |              |                                 |
+---+------------------------------------------------+----------------+--------------+---------------------------------+
| 4 | `web/src/app/unsubscribe/[token]/page.tsx`     | An unreadable  | Nit          | **fix**: the page is marked     |
|   |                                                | 200 body       |              | done first and the body is read |
|   |                                                | showed a       |              | defensively                     |
|   |                                                | network error  |              |                                 |
|   |                                                | after the      |              |                                 |
|   |                                                | address was    |              |                                 |
|   |                                                | unsubscribed   |              |                                 |
+---+------------------------------------------------+----------------+--------------+---------------------------------+
| 5 | `worker/src/senders/email.ts`                  | The one-click  | Nit          | **accept**: `APP_URL` is        |
|   |                                                | address falls  |              | documented in                   |
|   |                                                | back to the    |              | `worker/.env.example` and       |
|   |                                                | web address    |              | already builds every            |
|   |                                                | when `APP_URL` |              | confirmation link; a deployment |
|   |                                                | is unset       |              | without it is already broken    |
|   |                                                |                |              | for those                       |
+---+------------------------------------------------+----------------+--------------+---------------------------------+

### Process
- Existing tests changed in their own commit; reasons in the plan's Deviations log.

## PR #774: replies by sending domain, DMARC policy, platform configuration set (2026-12-29)

`/code-review high 774`

+---+-----------------------+-----------------+----------+-------------------------------------------------------------+
| # | Where                 | Finding         | Severity | Disposition                                                 |
+===+=======================+=================+==========+=============================================================+
| 1 | `ses-client.ts` (api  | The new         | Nit      | **fix**: each comment sits above its own function           |
|   | and worker)           | function was    |          |                                                             |
|   |                       | inserted        |          |                                                             |
|   |                       | between a doc   |          |                                                             |
|   |                       | comment and its |          |                                                             |
|   |                       | function        |          |                                                             |
+---+-----------------------+-----------------+----------+-------------------------------------------------------------+
| 2 | `ses.ts` (api and     | A configuration | Nit      | **accept**: the variable is optional and empty by default;  |
|   | worker)               | set name that   |          | `deploy/ses/README.md` now says to create the set before    |
|   |                       | does not exist  |          | naming it                                                   |
|   |                       | would make SES  |          |                                                             |
|   |                       | refuse all      |          |                                                             |
|   |                       | platform mail   |          |                                                             |
+---+-----------------------+-----------------+----------+-------------------------------------------------------------+
| 3 | `inbound-email.ts`    | A reply with an | Nit      | **accept**: the spec asks for the reply to be kept with a   |
|   |                       | unconfirmed     |          | note, which it is; the note is on the reply's details where |
|   |                       | sender flows    |          | the sender is read. Holding such replies out of sorting is  |
|   |                       | through sorting |          | a product choice for the owner, not made here               |
|   |                       | and charging    |          |                                                             |
|   |                       | like any other, |          |                                                             |
|   |                       | and the warning |          |                                                             |
|   |                       | shows only in   |          |                                                             |
|   |                       | the email       |          |                                                             |
|   |                       | details         |          |                                                             |
+---+-----------------------+-----------------+----------+-------------------------------------------------------------+
| 4 | `sending-identity.ts` | An address      | Nit      | **fix**: the bare address is read first; test               |
|   |                       | saved with a    |          |                                                             |
|   |                       | name or spaces  |          |                                                             |
|   |                       | would miss its  |          |                                                             |
|   |                       | domain          |          |                                                             |
+---+-----------------------+-----------------+----------+-------------------------------------------------------------+
| 5 | `ses-adapter.test.ts` | Inline          | Nit      | **fix**: removed                                            |
|   |                       | `unstubAllEnvs` |          |                                                             |
|   |                       | calls repeat    |          |                                                             |
|   |                       | the `afterEach` |          |                                                             |
+---+-----------------------+-----------------+----------+-------------------------------------------------------------+

## PR #775: domain checks and consent

`/code-review high 775`, fixed in the commit after 9301f105.

+---+----------------------------+--------------------------+----------+-----------------------------------------------+
| # | File                       | Finding                  | Severity | Disposition                                   |
+===+============================+==========================+==========+===============================================+
| 1 | `repositories/channels.ts` | A contact that already   | Nit      | **accept**: re-importing never changes an     |
|   |                            | exists keeps no consent  |          | existing contact (the plan leaves earlier     |
|   |                            | record when re-imported  |          | lists unchanged); the record belongs to the   |
|   |                            | with the box ticked      |          | import that created the contact               |
+---+----------------------------+--------------------------+----------+-----------------------------------------------+
| 2 | `email-domain-checks.ts`   | SPF was looked up only   | Nit      | **fix**: SPF is read on the sending domain    |
|   |                            | on the sending domain,   |          | and on each name the provider lists for SPF;  |
|   |                            | but the provider's SPF   |          | test                                          |
|   |                            | record sits on the       |          |                                               |
|   |                            | return-address name      |          |                                               |
+---+----------------------------+--------------------------+----------+-----------------------------------------------+
| 3 | `email-domain-checks.ts`   | DMARC looked up only one | Nit      | **fix**: walks up the labels until a record   |
|   |                            | label up                 |          | is found; test                                |
+---+----------------------------+--------------------------+----------+-----------------------------------------------+
| 4 | `routes/email-domains.ts`  | Up to three DNS lookups  | Nit      | **accept**: SPF and DMARC run in parallel, a  |
|   |                            | run before the answer,   |          | failure shows "could not check", and the      |
|   |                            | each with a 3 second     |          | panel is opened by hand                       |
|   |                            | limit                    |          |                                               |
+---+----------------------------+--------------------------+----------+-----------------------------------------------+
| 5 | `web/src/lib/api.ts`       | The helpers always send  | Nit      | **accept**: both buttons are disabled until   |
|   |                            | `consentConfirmed: true` |          | the box is ticked and the api refuses a       |
|   |                            |                          |          | missing field; the helpers have one caller    |
|   |                            |                          |          | each                                          |
+---+----------------------------+--------------------------+----------+-----------------------------------------------+
| 6 | `DomainChecks.tsx`         | Crashes if the api       | Nit      | **fix**: `checks` is optional and the list is |
|   |                            | answers without `checks` |          | hidden when missing                           |
+---+----------------------------+--------------------------+----------+-----------------------------------------------+
| 7 | `dns-lookup.ts`            | No test of its own       | Nit      | **fix**: `dns-lookup.test.ts`                 |
+---+----------------------------+--------------------------+----------+-----------------------------------------------+

## PR #776: daily limits and the settings page

`/code-review high 776`, fixed in the commit after 98907248.

+---+---------------------------------+----------------+-----------+---------------------------------------------------+
| # | File                            | Finding        | Severity  | Disposition                                       |
+===+=================================+================+===========+===================================================+
| 1 | `channel-dispatch.ts`,          | An email held  | Important | **fix**: email pays after its place under the     |
|   | `announcement.ts`               | for the limit  |           | limit is taken, inside the limit call, so a held  |
|   |                                 | was charged    |           | delivery charges nothing. The sweep still runs    |
|   |                                 | and refunded   |           | the setup queries for each held row; accepted,    |
|   |                                 | again on every |           | bounded by one send per row every 15 minutes      |
|   |                                 | sweep          |           |                                                   |
+---+---------------------------------+----------------+-----------+---------------------------------------------------+
| 2 | `email-limit.ts`                | The limit grew | Important | **fix**: only earlier days with `sent > 0` count  |
|   |                                 | on days where  |           |                                                   |
|   |                                 | every send     |           |                                                   |
|   |                                 | failed         |           |                                                   |
+---+---------------------------------+----------------+-----------+---------------------------------------------------+
| 3 | `held-sends.ts`                 | A delivery     | Important | **fix**: every held delivery ages from its send   |
|   |                                 | held for the   |           | time or, for an immediate send, its creation;     |
|   |                                 | limit never    |           | after 7 days it fails with the reason (the daily  |
|   |                                 | expired and    |           | email limit) and the payer and admins are told;   |
|   |                                 | was exempt     |           | test                                              |
|   |                                 | from the 7-day |           |                                                   |
|   |                                 | give-up        |           |                                                   |
+---+---------------------------------+----------------+-----------+---------------------------------------------------+
| 4 | `worker/src/__tests__/setup.ts` | The global     | Important | **fix**: tests for the refund-and-hold branch     |
|   |                                 | mock hid the   |           | (`email-limit-hold.test.ts`) and the give-up      |
|   |                                 | hold path      |           | reason (`held-sends.test.ts`); the mock stays     |
|   |                                 |                |           | global because every send test would otherwise    |
|   |                                 |                |           | need a limit table                                |
+---+---------------------------------+----------------+-----------+---------------------------------------------------+
| 5 | `email-limit.ts`                | A failed       | Nit       | **fix**: the read goes through the database       |
|   |                                 | settings read  |           | handle and throws, so the send is retried         |
|   |                                 | fell back to   |           |                                                   |
|   |                                 | the defaults,  |           |                                                   |
|   |                                 | so a throttled |           |                                                   |
|   |                                 | organisation   |           |                                                   |
|   |                                 | could send     |           |                                                   |
|   |                                 | past its cap   |           |                                                   |
+---+---------------------------------+----------------+-----------+---------------------------------------------------+
| 6 | `email-limit.ts`                | The count is   | Nit       | **accept**: sending domains belong to one         |
|   |                                 | per            |           | organisation (ADR 0036); platform mail has its    |
|   |                                 | organisation   |           | own set                                           |
|   |                                 | and domain,    |           |                                                   |
|   |                                 | not per domain |           |                                                   |
+---+---------------------------------+----------------+-----------+---------------------------------------------------+
| 7 | `email-limits.ts`               | A limit could  | Nit       | **fix**: 404 when the organisation does not       |
|   |                                 | be saved for   |           | exist; test                                       |
|   |                                 | an id that is  |           |                                                   |
|   |                                 | not an         |           |                                                   |
|   |                                 | organisation   |           |                                                   |
+---+---------------------------------+----------------+-----------+---------------------------------------------------+
| 8 | `email-limit.ts`                | Fallback       | Nit       | **accept** the fallbacks (the migration seeds the |
|   |                                 | numbers        |           | same numbers and the page edits them); the        |
|   |                                 | repeated from  |           | restating comments are removed                    |
|   |                                 | the migration; |           |                                                   |
|   |                                 | restating      |           |                                                   |
|   |                                 | comments       |           |                                                   |
+---+---------------------------------+----------------+-----------+---------------------------------------------------+

## PR #777: monitoring, alerts, pause and docs

`/code-review high 777`, fixed in the commit after a2f91fcf.

+---+--------------------------------------+----------------+-----------+----------------------------------------------+
| # | File                                 | Finding        | Severity  | Disposition                                  |
+===+======================================+================+===========+==============================================+
| 1 | `admin/email-deliverability.ts`      | A manual       | Important | **fix**: resume leaves the pause alert open, |
|   |                                      | resume was     |           | so the job does not pause again; the alert   |
|   |                                      | undone by the  |           | clears when the rate recovers; test          |
|   |                                      | next hourly    |           |                                              |
|   |                                      | run while the  |           |                                              |
|   |                                      | rate was still |           |                                              |
|   |                                      | high           |           |                                              |
+---+--------------------------------------+----------------+-----------+----------------------------------------------+
| 2 | `processors/email-deliverability.ts` | Alerts of an   | Important | **fix**: organisations with an open alert    |
|   |                                      | organisation   |           | are judged too (zero sends clears it); test  |
|   |                                      | that stopped   |           |                                              |
|   |                                      | sending stayed |           |                                              |
|   |                                      | open forever   |           |                                              |
+---+--------------------------------------+----------------+-----------+----------------------------------------------+
| 3 | `processors/email-deliverability.ts` | The alert was  | Important | **fix**: the alert and the pause are one     |
|   |                                      | stored before  |           | transaction                                  |
|   |                                      | the pause in   |           |                                              |
|   |                                      | separate       |           |                                              |
|   |                                      | statements, so |           |                                              |
|   |                                      | a failed pause |           |                                              |
|   |                                      | was never      |           |                                              |
|   |                                      | retried        |           |                                              |
+---+--------------------------------------+----------------+-----------+----------------------------------------------+
| 4 | `processors/email-deliverability.ts` | A warning that | Nit       | **fix**: opening an alert resolves the open  |
|   |                                      | grew into a    |           | alerts of the other level; test              |
|   |                                      | pause left two |           |                                              |
|   |                                      | open alerts    |           |                                              |
+---+--------------------------------------+----------------+-----------+----------------------------------------------+
| 5 | job and `email-deliverability.ts`    | Sends counted  | Nit       | **fix**: both start at the beginning of the  |
|   |                                      | whole UTC      |           | same UTC day                                 |
|   |                                      | days, bounces  |           |                                              |
|   |                                      | an exact 7 x   |           |                                              |
|   |                                      | 24 hours       |           |                                              |
+---+--------------------------------------+----------------+-----------+----------------------------------------------+
| 6 | `services/email-deliverability.ts`   | The overview   | Nit       | **accept**: staff-only, one row per          |
|   |                                      | is not paged   |           | organisation that sent this week; a paged    |
|   |                                      | and the banner |           | list and a count endpoint are worth doing    |
|   |                                      | reads all of   |           | when the number of organisations makes it    |
|   |                                      | it             |           | slow                                         |
+---+--------------------------------------+----------------+-----------+----------------------------------------------+
| 7 | `processors/email-deliverability.ts` | A failed staff | Nit       | **accept**: the banner and the page show     |
|   |                                      | email is not   |           | every open alert; the failure is logged      |
|   |                                      | retried        |           |                                              |
+---+--------------------------------------+----------------+-----------+----------------------------------------------+
