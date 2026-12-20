# Verification

Run on 2026-12-20 against a throwaway local Postgres (never the hosted database).

- PR #379: api 224 files, 2933 tests; web 153 tests; lint api 99, web 212.
- PR #380: api 227 files, 2953 tests, also with `TENANT_RLS=on`; worker 66 files, 525 tests; web 156 tests; lint api 99, worker 61, web 212. Migration `0096_channel_removed_at` up, down, up on a local Postgres.
- All CI checks green on both PRs before merge.

Not verified, so #376 stays open until the owner has run these (owner, with a real Slack workspace after the next release):
1. Connect the same workspace twice: one connection, the "already connected" message.
2. Choose channels: the bot joins only the ticked ones; untick and tick again works.
3. Remove a channel: sends stop, past deliveries still list it, the bot leaves or the page says to remove the app in Slack. Whether `conversations.leave` works with the app's current permissions is unknown.
4. The Integrations page was covered by component tests, not opened in a browser.
