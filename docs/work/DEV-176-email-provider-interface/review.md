---
stage: review
status: in-progress
author: Obinna Johnson
created: 2026-12-27
---

# Review: Email goes through a provider interface

## PR 735 (PR 1 of 4: interface, adapters, migration 0125)

`/code-review high 735`

+---+----------------------------------------------+--------------+----------------------------------------------------+
| # | Finding                                      | Severity     | Disposition                                        |
+===+==============================================+==============+====================================================+
| 1 | Webhook signature uses the raw secret as the | Pre-existing | Later in this unit: PR 3 (plan step 8 now says     |
|   | key and never checks the timestamp (copied   |              | so), with a test that signs like Resend does       |
|   | from the old route)                          |              |                                                    |
+---+----------------------------------------------+--------------+----------------------------------------------------+
| 2 | A bounce for several recipients is           | Pre-existing | Fixed: one event per address; test added first     |
|   | attributed to the first only                 |              |                                                    |
+---+----------------------------------------------+--------------+----------------------------------------------------+
| 3 | Every 403 from Resend said the key is wrong, | Pre-existing | Fixed: only 401 says it; 403 passes the provider's |
|   | also for a domain limit                      |              | words; test added first                            |
+---+----------------------------------------------+--------------+----------------------------------------------------+
| 4 | `verify` swallowed every failure, including  | Nit          | Fixed: a missing key is reported; a refused        |
|   | a missing key                                |              | request or network failure is not                  |
+---+----------------------------------------------+--------------+----------------------------------------------------+
| 5 | The fake provider was accepted in any        | Nit          | Fixed: only `test` and `development`; keeps the    |
|   | environment but production, and kept every   |              | last 200                                           |
|   | message                                      |              |                                                    |
+---+----------------------------------------------+--------------+----------------------------------------------------+
| 6 | SMTP and Mailtrap dropped headers and        | Nit          | Fixed: both pass them; test added first            |
|   | attachments                                  |              |                                                    |
+---+----------------------------------------------+--------------+----------------------------------------------------+
| 7 | New domains before PR 2 get no               | Nit          | Accepted: nothing reads it until PR 2, which       |
|   | `provider_domain_id`                         |              | writes both columns; the unit ships in one release |
|   |                                              |              | (stated in the PR)                                 |
+---+----------------------------------------------+--------------+----------------------------------------------------+
| 8 | The boundary test scanned only `api/src`     | Nit          | Fixed: it scans the worker too, with its own list  |
|   |                                              |              | shrinking in PR 4                                  |
+---+----------------------------------------------+--------------+----------------------------------------------------+
| 9 | Docs disagreed: `adr: none`, "Proposed", the | Nit          | Fixed: all three corrected in this PR              |
|   | CLAUDE.md email row                          |              |                                                    |
+---+----------------------------------------------+--------------+----------------------------------------------------+

## PR 2 (#736): domain routes through the provider

+---+-----------------------------+------------------------------------------------------------------------------------+
| # | Finding                     | Disposition                                                                        |
+===+=============================+====================================================================================+
| 1 | Branding single-domain flow | Fixed: the branding flow always registers with the first provider                  |
|   | registered with the forced  | (`SINGLE_DOMAIN_PROVIDER`)                                                         |
|   | provider but later reads    |                                                                                    |
|   | assumed Resend              |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 2 | No tests for `heldBy`,      | Fixed: `email-domains-service.test.ts`. The Resend DNS lookups and connector       |
|   | `columnsFor`,               | routes keep their existing tests (`email-connector.test.ts`), which pass unchanged |
|   | `providerNameForNewDomains` |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 3 | A 403 from the provider now | Accepted: the pass-through was decided in PR 1 (a 403 is not always a key problem) |
|   | shows its own wording       |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 4 | `dnsGuide()` throws for a   | Fixed: falls back to the first provider's guide                                    |
|   | provider without a guide    |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 5 | Registry comment said       | Fixed: comment says what it does; the platform setting arrives in PR 4             |
|   | "active provider" but the   |                                                                                    |
|   | default is fixed            |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 6 | Branding removed the old    | Fixed: register first, remove the old after the save                               |
|   | domain before registering   |                                                                                    |
|   | the new one (already so     |                                                                                    |
|   | before this PR)             |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+

## PR 3 (#737): webhook route, complaints, own key

+---+---------------------------------------------------------------+--------------------------------------------------+
| # | Finding                                                       | Disposition                                      |
+===+===============================================================+==================================================+
| 1 | The new `complaint` reason was missing from the suppression   | Fixed in api, web and admin;                     |
|   | route, web page and admin colouring                           | `suppression.test.ts` accepts it                 |
+---+---------------------------------------------------------------+--------------------------------------------------+
| 2 | No tests for `checkKey`                                       | Fixed: adapter tests for accepted, refused,      |
|   |                                                               | network failure, empty key                       |
+---+---------------------------------------------------------------+--------------------------------------------------+
| 3 | A complaint on a message with several recipients would block  | Fixed: a complaint counts only when the message  |
|   | them all                                                      | had one recipient                                |
+---+---------------------------------------------------------------+--------------------------------------------------+
| 4 | A failure part-way through several recipients makes the       | Later: follow-up issue #738 for idempotency on   |
|   | provider retry and a bounce row repeat                        | the event id (also covers finding 7)             |
+---+---------------------------------------------------------------+--------------------------------------------------+
| 5 | Env examples still described the old path and secret          | Fixed in `api/.env.example` and                  |
|   |                                                               | `deploy/backend.env.example`                     |
+---+---------------------------------------------------------------+--------------------------------------------------+
| 6 | Comment in `resend-webhook.ts` narrated history               | Fixed                                            |
+---+---------------------------------------------------------------+--------------------------------------------------+
| 7 | A signed message can be replayed inside the five-minute       | Later: #738                                      |
|   | window (existing)                                             |                                                  |
+---+---------------------------------------------------------------+--------------------------------------------------+

## PR 4 (#739): worker, staff setting, docs

+---+-----------------------------+------------------------------------------------------------------------------------+
| # | Finding                     | Disposition                                                                        |
+===+=============================+====================================================================================+
| 1 | `emailConfigured` ignored   | Fixed in api and worker: in production it is true when any provider that can send  |
|   | the staff choice, so mail   | there has its key; tests for both                                                  |
|   | could be skipped silently   |                                                                                    |
|   | after a switch              |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 2 | The api sent from an org's  | Fixed: `sendEmail` takes `{ provider }`; invites from the org's own domain pass it |
|   | own domain without naming   | (`orgFromProvider`). Replies use the connection address, which follows the         |
|   | the provider that holds it  | platform rule                                                                      |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 3 | The worker sent through     | Fixed: the key counts only when the domain is held by the first provider or there  |
|   | Resend with a customer key  | is no domain; test added; the older worker test was changed to match               |
|   | even when another provider  |                                                                                    |
|   | holds the domain            |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 4 | The comment on              | Fixed                                                                              |
|   | `providerNameForNewDomains` |                                                                                    |
|   | was out of date             |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 5 | Nothing kept the api and    | Fixed: `tools/fixtures/email-provider-names.json`, checked by both apps' tests     |
|   | worker provider lists in    |                                                                                    |
|   | step                        |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 6 | No api tests for the        | Fixed: `email-provider-active.test.ts` (setting read, domain provider wins, forced |
|   | staff-setting paths         | skips the read, new domain follows the setting)                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
| 7 | A database error would fail | Fixed: falls back to the first provider, as the worker does                        |
|   | platform mail in the api    |                                                                                    |
+---+-----------------------------+------------------------------------------------------------------------------------+
