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
