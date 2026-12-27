---
stage: review
status: in-progress
author: Obinna Johnson
created: 2026-12-27
---

# Review: Inbound email replies

## PR 741 (PR 1 of 4: receiving part of the provider interface, migration 0127)

`/code-review high 741`

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | Resend `from` and `to` passed through with display names (`Ada <ada@…>`), so token and sender matching would fail | Important | Fixed: both adapters hand over bare lower-case addresses; contract case with display names added |
| 2 | `downloadAttachment` had no size cap, timeout or https check | Important | Fixed: 10 MB cap checked on the announced size, content-length and the bytes; 30 s timeout; https only; tests added |
| 3 | No indexes on the nullable `ON DELETE SET NULL` columns of the fastest-growing table | Important | Fixed: partial indexes on space, announcement, reminder, channel (threads) and space (inbound emails) |
| 4 | `from_matches_recipient` and `automatic` defaulted to the trusting values | Nit | Fixed: NOT NULL with no default, so the writer must say |
| 5 | Inbound contract cases returned early without running when an adapter had no `inbound` | Nit | Fixed: the test asserts the part and the harness helper are both present or both absent |
| 6 | ADR 0037 and the spec did not match the built interface (`downloadAttachment`, no DNS guide yet, no `spamFailed`) | Nit | Fixed: both amended in this PR, before merge |
| 7 | Module-level `text` and `addresses` helpers were shadowed by locals | Nit | Fixed: renamed `asString` and `asAddressList` |
| 8 | A signed body of `null`, a string or an array made the webhook throw a TypeError (500) | Pre-existing | Fixed: answered as an invalid payload for both the events and the receiving webhook; tests added |

## PR 742 (PR 2 of 4: reply address, webhook intake, reply parsing)

`/code-review high 742`

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | A retry after a half-finished attempt marked the reply received with no conversation | Important | Fixed: the retry finds the conversation the first attempt made; test added |
| 2 | Replies skipped the "see partner replies" and connected checks other partner messages get, and spent AI credits | Important | Fixed: the worker makes a reply address only for such a channel, and a reply on any other channel is kept without a conversation; tests added |
| 3 | A reply whose channel was deleted was kept as received with no conversation | Nit | Accepted: the reply is still stored in `inbound_emails`, and the settings and admin lists in PR 4 show it |
| 4 | The same reply address twice in `To` was rejected; unlimited token lookups | Nit | Fixed: threads de-duplicated by id, at most 5 addresses looked up; test added |
| 5 | A message that can never be fetched answers 502 for ever with no record | Nit | Later: #743 |
| 6 | Wrapped attribution lines and numeric entities were not handled | Nit | Fixed: tests added |
| 7 | Two racing sends could make two threads for one recipient | Nit | Fixed: unique index (migration 0129) and an insert that yields to the winner; tests added |
| 8 | `INBOUND_EMAIL_DOMAIN` missing from `deploy/backend.env.example` | Nit | Fixed |
| 9 | The shared send fixture was reformatted | Nit | Fixed: original formatting restored, one case added |
| 10 | The test cleanup deleted every `fake` rejection | Nit | Fixed: deletes only its own message ids |

## PR 744 (PR 3 of 4: attachments, virus scan, credits, answering by email)

`/code-review high 744`

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | A reply was charged even when no conversation was made (channel not watched or disconnected) and for automatic answers | Important | Fixed: charged only for a reply shown as a conversation and written by a person; tests added |
| 2 | Dropping the two CHECKs removes the guard for every credit path, not only replies | Important | Accepted with a reason: spends, holds and transfers test the balance before they write, so they still refuse; the owner chose "store the reply and go below zero"; recorded in the plan |
| 3 | Removing a seat with a negative top-up balance made the debt vanish with no ledger row; a payer who had left was still charged | Important | Fixed: the debt moves to the org reserve with ledger rows on both sides, and the reserve pays when the payer has left or is deactivated; tests added |
| 4 | Attachments were kept only on the first attempt, and a failing record call escaped the per-file catch | Important | Fixed: migration 0131 (one row per provider attachment), the work runs again on a retry, and each file is guarded; tests added |
| 5 | The 10 MB total counted declared sizes of files never kept, ignored files with no size, and the file count was unbounded | Important | Fixed: the total counts downloaded bytes of kept files, at most ten files are kept and fifty listed; tests added |
| 6 | An empty or invalid `CLAMAV_PORT` became port 0 | Nit | Fixed: falls back to 3310 |
| 7 | A stored copy was left behind when recording it failed | Nit | Fixed: the copy is deleted; test added |
| 8 | The 0130 DOWN left wallets with negative top-ups and deleted a staff-changed rate | Nit | Fixed: debt is set to zero before the check returns, the rate is deleted only while it is still 1, and the ledger check stays NOT VALID (stated in the file) |
| 9 | `chargeCreditsAllowingDebt` copied the body of `spendCredits` | Nit | Fixed: both use one `takeFromWallet` helper |
| 10 | No ClamAV service in the deploy files | Nit | Later: #745 (the runbook has an uncommitted owner edit, so it is not touched here) |

## PR 747 (PR 4 of 5: reply subdomains, reply view data, attachment download, refused replies)

`/code-review high 747`

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | A database error picking the reply domain failed the email send | Important | Fixed: the lookup is inside the guarded block, the email goes without a reply address; test added |
| 2 | A Space Admin of one Space could change organisation-wide domain settings, which `/api/email-domains` keeps for Org Owners and Org Admins | Important | Fixed: the three `/domains/*` routes are for Org Owners and Org Admins; a Space Admin may still read the status. This narrows the spec's role matrix; recorded in the plan; test added with a real Space Admin |
| 3 | The reply subdomain was registered before its id was saved, so a failed save or two clicks left it stuck | Important | Fixed: a conditional save, the provider domain removed again when the save fails or loses; tests added |
| 4 | Replies switched on when the provider's overall status was verified, without the receiving record | Important | Fixed: on only when every returned record, a receiving MX included, is verified. If Resend does not return that record the domain stays on our address (safe), see Not verified |
| 5 | Deleting the sending domain left the reply subdomain registered at the provider | Important | Fixed: the delete route removes it too; test added |
| 6 | The download and the reply view had no error handling | Nit | Fixed: a plain 502 message for a file that cannot be loaded; a failing reply view degrades to no email part |
| 7 | The same last-reply time was shown for every sending domain on the shared domain | Nit | Fixed: shown per own domain, and once for the shared domain |
| 8 | The "off" test could not reach `off`; the 409 and 502 paths had no test | Nit | Fixed |
| 9 | A repeat set-up call answered 201 | Nit | Fixed: 201 only when something was registered |
| 10 | A duplicate import | Nit | Fixed |

## PR 748 (PR 5 of 5: screens and docs)

`/code-review high 748`

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | The admin page and the PRD named refusals the api never records (oversize, repeat, bad signature) | Important | Fixed: the page lists only the two reasons that exist, the PRD says what is and is not listed |
| 2 | A file link navigated the tab to raw JSON when the api answered an error | Nit | Fixed: the link opens in a new tab |
| 3 | The deploy README did not say where an Ansible deployment sets `INBOUND_EMAIL_DOMAIN` and `CLAMAV_HOST` | Nit | Fixed: it names `channelops_api_env` and `channelops_worker_env` |
| 4 | A failed records load showed instructions with no table and no message | Nit | Fixed: a plain message |
| 5 | The button style and records table repeat the sending domains page | Nit | Accepted: `npm run duplicates` in web still passes; a shared component is a refactor of a page this PR does not change |
| 6 | The stable-order change to the domain list had no test | Nit | Fixed: test added |
| 7 | The conversation page kept the earlier conversation's email panel when the next load failed, and has no test of the panel | Nit | Fixed: cleared when the id changes. The panel has its own tests; a page-level render test is not added (the page has no existing test harness) |
