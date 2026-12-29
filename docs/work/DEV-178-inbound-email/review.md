---
stage: review
status: in-progress
author: Obinna Johnson
created: 2026-12-27
---

# Review: Inbound email replies

## PR 741 (PR 1 of 4: receiving part of the provider interface, migration 0127)

`/code-review high 741`

+---+------------------------------------------------+--------------+--------------------------------------------------+
| # | Finding                                        | Severity     | Disposition                                      |
+===+================================================+==============+==================================================+
| 1 | Resend `from` and `to` passed through with     | Important    | Fixed: both adapters hand over bare lower-case   |
|   | display names (`Ada <ada@…>`), so token and    |              | addresses; contract case with display names      |
|   | sender matching would fail                     |              | added                                            |
+---+------------------------------------------------+--------------+--------------------------------------------------+
| 2 | `downloadAttachment` had no size cap, timeout  | Important    | Fixed: 10 MB cap checked on the announced size,  |
|   | or https check                                 |              | content-length and the bytes; 30 s timeout;      |
|   |                                                |              | https only; tests added                          |
+---+------------------------------------------------+--------------+--------------------------------------------------+
| 3 | No indexes on the nullable                     | Important    | Fixed: partial indexes on space, announcement,   |
|   | `ON DELETE SET NULL` columns of the            |              | reminder, channel (threads) and space (inbound   |
|   | fastest-growing table                          |              | emails)                                          |
+---+------------------------------------------------+--------------+--------------------------------------------------+
| 4 | `from_matches_recipient` and `automatic`       | Nit          | Fixed: NOT NULL with no default, so the writer   |
|   | defaulted to the trusting values               |              | must say                                         |
+---+------------------------------------------------+--------------+--------------------------------------------------+
| 5 | Inbound contract cases returned early without  | Nit          | Fixed: the test asserts the part and the harness |
|   | running when an adapter had no `inbound`       |              | helper are both present or both absent           |
+---+------------------------------------------------+--------------+--------------------------------------------------+
| 6 | ADR 0037 and the spec did not match the built  | Nit          | Fixed: both amended in this PR, before merge     |
|   | interface (`downloadAttachment`, no DNS guide  |              |                                                  |
|   | yet, no `spamFailed`)                          |              |                                                  |
+---+------------------------------------------------+--------------+--------------------------------------------------+
| 7 | Module-level `text` and `addresses` helpers    | Nit          | Fixed: renamed `asString` and `asAddressList`    |
|   | were shadowed by locals                        |              |                                                  |
+---+------------------------------------------------+--------------+--------------------------------------------------+
| 8 | A signed body of `null`, a string or an array  | Pre-existing | Fixed: answered as an invalid payload for both   |
|   | made the webhook throw a TypeError (500)       |              | the events and the receiving webhook; tests      |
|   |                                                |              | added                                            |
+---+------------------------------------------------+--------------+--------------------------------------------------+

## PR 742 (PR 2 of 4: reply address, webhook intake, reply parsing)

`/code-review high 742`

+----+-----------------------------------+-----------+-----------------------------------------------------------------+
| #  | Finding                           | Severity  | Disposition                                                     |
+====+===================================+===========+=================================================================+
| 1  | A retry after a half-finished     | Important | Fixed: the retry finds the conversation the first attempt made; |
|    | attempt marked the reply received |           | test added                                                      |
|    | with no conversation              |           |                                                                 |
+----+-----------------------------------+-----------+-----------------------------------------------------------------+
| 2  | Replies skipped the "see partner  | Important | Fixed: the worker makes a reply address only for such a         |
|    | replies" and connected checks     |           | channel, and a reply on any other channel is kept without a     |
|    | other partner messages get, and   |           | conversation; tests added                                       |
|    | spent AI credits                  |           |                                                                 |
+----+-----------------------------------+-----------+-----------------------------------------------------------------+
| 3  | A reply whose channel was deleted | Nit       | Accepted: the reply is still stored in `inbound_emails`, and    |
|    | was kept as received with no      |           | the settings and admin lists in PR 4 show it                    |
|    | conversation                      |           |                                                                 |
+----+-----------------------------------+-----------+-----------------------------------------------------------------+
| 4  | The same reply address twice in   | Nit       | Fixed: threads de-duplicated by id, at most 5 addresses looked  |
|    | `To` was rejected; unlimited      |           | up; test added                                                  |
|    | token lookups                     |           |                                                                 |
+----+-----------------------------------+-----------+-----------------------------------------------------------------+
| 5  | A message that can never be       | Nit       | Later: #743                                                     |
|    | fetched answers 502 for ever with |           |                                                                 |
|    | no record                         |           |                                                                 |
+----+-----------------------------------+-----------+-----------------------------------------------------------------+
| 6  | Wrapped attribution lines and     | Nit       | Fixed: tests added                                              |
|    | numeric entities were not handled |           |                                                                 |
+----+-----------------------------------+-----------+-----------------------------------------------------------------+
| 7  | Two racing sends could make two   | Nit       | Fixed: unique index (migration 0129) and an insert that yields  |
|    | threads for one recipient         |           | to the winner; tests added                                      |
+----+-----------------------------------+-----------+-----------------------------------------------------------------+
| 8  | `INBOUND_EMAIL_DOMAIN` missing    | Nit       | Fixed                                                           |
|    | from `deploy/backend.env.example` |           |                                                                 |
+----+-----------------------------------+-----------+-----------------------------------------------------------------+
| 9  | The shared send fixture was       | Nit       | Fixed: original formatting restored, one case added             |
|    | reformatted                       |           |                                                                 |
+----+-----------------------------------+-----------+-----------------------------------------------------------------+
| 10 | The test cleanup deleted every    | Nit       | Fixed: deletes only its own message ids                         |
|    | `fake` rejection                  |           |                                                                 |
+----+-----------------------------------+-----------+-----------------------------------------------------------------+

## PR 744 (PR 3 of 4: attachments, virus scan, credits, answering by email)

`/code-review high 744`

+----+-----------------------------+-----------+-----------------------------------------------------------------------+
| #  | Finding                     | Severity  | Disposition                                                           |
+====+=============================+===========+=======================================================================+
| 1  | A reply was charged even    | Important | Fixed: charged only for a reply shown as a conversation and written   |
|    | when no conversation was    |           | by a person; tests added                                              |
|    | made (channel not watched   |           |                                                                       |
|    | or disconnected) and for    |           |                                                                       |
|    | automatic answers           |           |                                                                       |
+----+-----------------------------+-----------+-----------------------------------------------------------------------+
| 2  | Dropping the two CHECKs     | Important | Accepted with a reason: spends, holds and transfers test the balance  |
|    | removes the guard for every |           | before they write, so they still refuse; the owner chose "store the   |
|    | credit path, not only       |           | reply and go below zero"; recorded in the plan                        |
|    | replies                     |           |                                                                       |
+----+-----------------------------+-----------+-----------------------------------------------------------------------+
| 3  | Removing a seat with a      | Important | Fixed: the debt moves to the org reserve with ledger rows on both     |
|    | negative top-up balance     |           | sides, and the reserve pays when the payer has left or is             |
|    | made the debt vanish with   |           | deactivated; tests added                                              |
|    | no ledger row; a payer who  |           |                                                                       |
|    | had left was still charged  |           |                                                                       |
+----+-----------------------------+-----------+-----------------------------------------------------------------------+
| 4  | Attachments were kept only  | Important | Fixed: migration 0131 (one row per provider attachment), the work     |
|    | on the first attempt, and a |           | runs again on a retry, and each file is guarded; tests added          |
|    | failing record call escaped |           |                                                                       |
|    | the per-file catch          |           |                                                                       |
+----+-----------------------------+-----------+-----------------------------------------------------------------------+
| 5  | The 10 MB total counted     | Important | Fixed: the total counts downloaded bytes of kept files, at most ten   |
|    | declared sizes of files     |           | files are kept and fifty listed; tests added                          |
|    | never kept, ignored files   |           |                                                                       |
|    | with no size, and the file  |           |                                                                       |
|    | count was unbounded         |           |                                                                       |
+----+-----------------------------+-----------+-----------------------------------------------------------------------+
| 6  | An empty or invalid         | Nit       | Fixed: falls back to 3310                                             |
|    | `CLAMAV_PORT` became port 0 |           |                                                                       |
+----+-----------------------------+-----------+-----------------------------------------------------------------------+
| 7  | A stored copy was left      | Nit       | Fixed: the copy is deleted; test added                                |
|    | behind when recording it    |           |                                                                       |
|    | failed                      |           |                                                                       |
+----+-----------------------------+-----------+-----------------------------------------------------------------------+
| 8  | The 0130 DOWN left wallets  | Nit       | Fixed: debt is set to zero before the check returns, the rate is      |
|    | with negative top-ups and   |           | deleted only while it is still 1, and the ledger check stays NOT      |
|    | deleted a staff-changed     |           | VALID (stated in the file)                                            |
|    | rate                        |           |                                                                       |
+----+-----------------------------+-----------+-----------------------------------------------------------------------+
| 9  | `chargeCreditsAllowingDebt` | Nit       | Fixed: both use one `takeFromWallet` helper                           |
|    | copied the body of          |           |                                                                       |
|    | `spendCredits`              |           |                                                                       |
+----+-----------------------------+-----------+-----------------------------------------------------------------------+
| 10 | No ClamAV service in the    | Nit       | Later: #745 (the runbook has an uncommitted owner edit, so it is not  |
|    | deploy files                |           | touched here)                                                         |
+----+-----------------------------+-----------+-----------------------------------------------------------------------+

## PR 747 (PR 4 of 5: reply subdomains, reply view data, attachment download, refused replies)

`/code-review high 747`

+----+----------------------+-----------+------------------------------------------------------------------------------+
| #  | Finding              | Severity  | Disposition                                                                  |
+====+======================+===========+==============================================================================+
| 1  | A database error     | Important | Fixed: the lookup is inside the guarded block, the email goes without a      |
|    | picking the reply    |           | reply address; test added                                                    |
|    | domain failed the    |           |                                                                              |
|    | email send           |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 2  | A Space Admin of one | Important | Fixed: the three `/domains/*` routes are for Org Owners and Org Admins; a    |
|    | Space could change   |           | Space Admin may still read the status. This narrows the spec's role matrix;  |
|    | organisation-wide    |           | recorded in the plan; test added with a real Space Admin                     |
|    | domain settings,     |           |                                                                              |
|    | which                |           |                                                                              |
|    | `/api/email-domains` |           |                                                                              |
|    | keeps for Org Owners |           |                                                                              |
|    | and Org Admins       |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 3  | The reply subdomain  | Important | Fixed: a conditional save, the provider domain removed again when the save   |
|    | was registered       |           | fails or loses; tests added                                                  |
|    | before its id was    |           |                                                                              |
|    | saved, so a failed   |           |                                                                              |
|    | save or two clicks   |           |                                                                              |
|    | left it stuck        |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 4  | Replies switched on  | Important | Fixed: on only when every returned record, a receiving MX included, is       |
|    | when the provider's  |           | verified. If Resend does not return that record the domain stays on our      |
|    | overall status was   |           | address (safe), see Not verified                                             |
|    | verified, without    |           |                                                                              |
|    | the receiving record |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 5  | Deleting the sending | Important | Fixed: the delete route removes it too; test added                           |
|    | domain left the      |           |                                                                              |
|    | reply subdomain      |           |                                                                              |
|    | registered at the    |           |                                                                              |
|    | provider             |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 6  | The download and the | Nit       | Fixed: a plain 502 message for a file that cannot be loaded; a failing reply |
|    | reply view had no    |           | view degrades to no email part                                               |
|    | error handling       |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 7  | The same last-reply  | Nit       | Fixed: shown per own domain, and once for the shared domain                  |
|    | time was shown for   |           |                                                                              |
|    | every sending domain |           |                                                                              |
|    | on the shared domain |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 8  | The "off" test could | Nit       | Fixed                                                                        |
|    | not reach `off`; the |           |                                                                              |
|    | 409 and 502 paths    |           |                                                                              |
|    | had no test          |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 9  | A repeat set-up call | Nit       | Fixed: 201 only when something was registered                                |
|    | answered 201         |           |                                                                              |
+----+----------------------+-----------+------------------------------------------------------------------------------+
| 10 | A duplicate import   | Nit       | Fixed                                                                        |
+----+----------------------+-----------+------------------------------------------------------------------------------+

## PR 748 (PR 5 of 5: screens and docs)

`/code-review high 748`

+---+----------------------------------------+-----------+-------------------------------------------------------------+
| # | Finding                                | Severity  | Disposition                                                 |
+===+========================================+===========+=============================================================+
| 1 | The admin page and the PRD named       | Important | Fixed: the page lists only the two reasons that exist, the  |
|   | refusals the api never records         |           | PRD says what is and is not listed                          |
|   | (oversize, repeat, bad signature)      |           |                                                             |
+---+----------------------------------------+-----------+-------------------------------------------------------------+
| 2 | A file link navigated the tab to raw   | Nit       | Fixed: the link opens in a new tab                          |
|   | JSON when the api answered an error    |           |                                                             |
+---+----------------------------------------+-----------+-------------------------------------------------------------+
| 3 | The deploy README did not say where an | Nit       | Fixed: it names `channelops_api_env` and                    |
|   | Ansible deployment sets                |           | `channelops_worker_env`                                     |
|   | `INBOUND_EMAIL_DOMAIN` and             |           |                                                             |
|   | `CLAMAV_HOST`                          |           |                                                             |
+---+----------------------------------------+-----------+-------------------------------------------------------------+
| 4 | A failed records load showed           | Nit       | Fixed: a plain message                                      |
|   | instructions with no table and no      |           |                                                             |
|   | message                                |           |                                                             |
+---+----------------------------------------+-----------+-------------------------------------------------------------+
| 5 | The button style and records table     | Nit       | Accepted: `npm run duplicates` in web still passes; a       |
|   | repeat the sending domains page        |           | shared component is a refactor of a page this PR does not   |
|   |                                        |           | change                                                      |
+---+----------------------------------------+-----------+-------------------------------------------------------------+
| 6 | The stable-order change to the domain  | Nit       | Fixed: test added                                           |
|   | list had no test                       |           |                                                             |
+---+----------------------------------------+-----------+-------------------------------------------------------------+
| 7 | The conversation page kept the earlier | Nit       | Fixed: cleared when the id changes. The panel has its own   |
|   | conversation's email panel when the    |           | tests; a page-level render test is not added (the page has  |
|   | next load failed, and has no test of   |           | no existing test harness)                                   |
|   | the panel                              |           |                                                             |
+---+----------------------------------------+-----------+-------------------------------------------------------------+
