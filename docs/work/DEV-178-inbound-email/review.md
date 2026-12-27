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
