# Verification

Run on 2026-12-20 against a throwaway local Postgres (never the hosted database).

- PR #387: api 228 files, 2968 tests (also `TENANT_RLS=on`); worker 68 files, 528 tests; web 160 tests; lint api 99, worker 61, web 212. Migration `0097_channel_is_shared` up, down, up.
- PR #388: api 229 files, 2976 tests (also `TENANT_RLS=on`); lint api 98 (ceiling lowered); jscpd 0.48% unchanged.
- All CI checks green on both PRs before merge.

Not verified, so #383 stays open until the owner has run these (real accounts, after the next release, migrations `0096_channel_removed_at` from DEV-096 and `0097_channel_is_shared` from this unit first):
1. A Telegram group linked by two customers: the second sees "another company also uses this group"; both get the "Shared" tag.
2. A reply in that group appears in both customers' inboxes, once each.
3. A Slack Connect channel in the picker shows "Shared with another company" and the warning when ticked.
4. A message to a shared channel names the sending company.
5. The Integrations and Channels pages were covered by component tests, not opened in a browser.
