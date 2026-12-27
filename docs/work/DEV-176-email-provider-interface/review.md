---
stage: review
status: in-progress
author: Obinna Johnson
created: 2026-12-27
---

# Review: Email goes through a provider interface

## PR 735 (PR 1 of 4: interface, adapters, migration 0125)

`/code-review high 735`

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | Webhook signature uses the raw secret as the key and never checks the timestamp (copied from the old route) | Pre-existing | Later in this unit: PR 3 (plan step 8 now says so), with a test that signs like Resend does |
| 2 | A bounce for several recipients is attributed to the first only | Pre-existing | Fixed: one event per address; test added first |
| 3 | Every 403 from Resend said the key is wrong, also for a domain limit | Pre-existing | Fixed: only 401 says it; 403 passes the provider's words; test added first |
| 4 | `verify` swallowed every failure, including a missing key | Nit | Fixed: a missing key is reported; a refused request or network failure is not |
| 5 | The fake provider was accepted in any environment but production, and kept every message | Nit | Fixed: only `test` and `development`; keeps the last 200 |
| 6 | SMTP and Mailtrap dropped headers and attachments | Nit | Fixed: both pass them; test added first |
| 7 | New domains before PR 2 get no `provider_domain_id` | Nit | Accepted: nothing reads it until PR 2, which writes both columns; the unit ships in one release (stated in the PR) |
| 8 | The boundary test scanned only `api/src` | Nit | Fixed: it scans the worker too, with its own list shrinking in PR 4 |
| 9 | Docs disagreed: `adr: none`, "Proposed", the CLAUDE.md email row | Nit | Fixed: all three corrected in this PR |

## PR 2 (#736): domain routes through the provider

| # | Finding | Disposition |
|---|---|---|
| 1 | Branding single-domain flow registered with the forced provider but later reads assumed Resend | Fixed: the branding flow always registers with the first provider (`SINGLE_DOMAIN_PROVIDER`) |
| 2 | No tests for `heldBy`, `columnsFor`, `providerNameForNewDomains` | Fixed: `email-domains-service.test.ts`. The Resend DNS lookups and connector routes keep their existing tests (`email-connector.test.ts`), which pass unchanged |
| 3 | A 403 from the provider now shows its own wording | Accepted: the pass-through was decided in PR 1 (a 403 is not always a key problem) |
| 4 | `dnsGuide()` throws for a provider without a guide | Fixed: falls back to the first provider's guide |
| 5 | Registry comment said "active provider" but the default is fixed | Fixed: comment says what it does; the platform setting arrives in PR 4 |
| 6 | Branding removed the old domain before registering the new one (already so before this PR) | Fixed: register first, remove the old after the save |

## PR 3 (#737): webhook route, complaints, own key

| # | Finding | Disposition |
|---|---|---|
| 1 | The new `complaint` reason was missing from the suppression route, web page and admin colouring | Fixed in api, web and admin; `suppression.test.ts` accepts it |
| 2 | No tests for `checkKey` | Fixed: adapter tests for accepted, refused, network failure, empty key |
| 3 | A complaint on a message with several recipients would block them all | Fixed: a complaint counts only when the message had one recipient |
| 4 | A failure part-way through several recipients makes the provider retry and a bounce row repeat | Later: follow-up issue #738 for idempotency on the event id (also covers finding 7) |
| 5 | Env examples still described the old path and secret | Fixed in `api/.env.example` and `deploy/backend.env.example` |
| 6 | Comment in `resend-webhook.ts` narrated history | Fixed |
| 7 | A signed message can be replayed inside the five-minute window (existing) | Later: #738 |

## PR 4 (#739): worker, staff setting, docs

| # | Finding | Disposition |
|---|---|---|
| 1 | `emailConfigured` ignored the staff choice, so mail could be skipped silently after a switch | Fixed in api and worker: in production it is true when any provider that can send there has its key; tests for both |
| 2 | The api sent from an org's own domain without naming the provider that holds it | Fixed: `sendEmail` takes `{ provider }`; invites from the org's own domain pass it (`orgFromProvider`). Replies use the connection address, which follows the platform rule |
| 3 | The worker sent through Resend with a customer key even when another provider holds the domain | Fixed: the key counts only when the domain is held by the first provider or there is no domain; test added; the older worker test was changed to match |
| 4 | The comment on `providerNameForNewDomains` was out of date | Fixed |
| 5 | Nothing kept the api and worker provider lists in step | Fixed: `tools/fixtures/email-provider-names.json`, checked by both apps' tests |
| 6 | No api tests for the staff-setting paths | Fixed: `email-provider-active.test.ts` (setting read, domain provider wins, forced skips the read, new domain follows the setting) |
| 7 | A database error would fail platform mail in the api | Fixed: falls back to the first provider, as the worker does |
