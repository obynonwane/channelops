---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
branch: feat/dev-178-inbound-email
---

# Plan: Inbound email replies

We make email replies land in the right conversation. First the provider interface learns to receive and the database gets its
tables. Then every email carries a reply address and a worker job turns a received message into a conversation. Then attachments,
credits and the operator's threaded answer. Last, the settings page, customer reply domains and the staff list of rejected mail.
It ships as four pull requests, each safe on its own with replies still off until the reply domain is set.

## Execution detail

### Files that change
- `api/migrations/0127_inbound_email.sql` (new): threads, inbound emails, attachments, rejections, domain receiving columns, credit kind.
- `api/src/services/email-providers/{provider,fake,resend}.ts` and the worker copy (modified): the `inbound` part.
- `api/src/services/inbound-email/{parse-reply,attribute,store,threads}.ts` (new): quote stripping, auto-reply detection, token lookup.
- `api/src/repositories/{email-threads,inbound-emails}.ts` (new): queries, every one carrying `orgId`.
- `api/src/routes/email-inbound-webhook.ts` (new): signature check and enqueue only.
- `api/src/services/{mailer,reply-dispatcher}.ts`, `worker/src/lib/email-sender.ts` (modified): Reply-To, threading headers.
- `worker/src/processors/inbound-email.ts` (new): fetch, attribute, scan, store, charge.
- `api/src/routes/inbound-email.ts` (new): Settings status and domain verify.
- `web/src/app/(app)/settings/inbound-email/page.tsx` and the conversation reply view (new, modified).
- `admin/src/app/inbound-rejections/page.tsx` and the credit price row (new).
- `api/.env.example`, `worker/.env.example`, `SAAS_PRD.md` §11.3 and §47.10, `deploy/` DNS note, `CLAUDE.md` (modified).
- Tests: `email-provider-contract`, `inbound-email-attribution`, `inbound-email-webhook`, `inbound-email-parse`, `inbound-email-credits`, `inbound-email-routes` (new).

### Order of work
1. ADR 0037 accepted, plan approved (this commit). Verify: ADR index lists 0037.
2. Migration 0127 with DOWN. Verify: apply up, down, up on a throwaway Postgres.
3. Provider `inbound` part on the interface, fake and Resend adapters, shared contract cases. Verify: contract suite green for every adapter.
4. Thread rows and Reply-To on every email sent from api and worker, only when a reply domain is set. Verify: sender tests show the header, and none without a domain.
5. Webhook route, then the worker job: fetch, attribute, store, reject. Verify: two-org forged-token test, duplicate message stores once, bad signature 401.
6. Reply parsing: quote fold, auto-reply label, different-sender mark. Verify: parse fixtures.
7. Attachments to R2 with virus scan and the 10 MB cap. Verify: clean, infected and oversize cases.
8. Credit kind, staff price, charge per accepted reply, balance may go below zero, never charged when rejected. Verify: credits tests.
9. Operator answer sends `Re:` with `In-Reply-To` and `References`, suppression and send checks apply. Verify: reply tests.
10. Settings page, customer reply subdomain setup and check, admin rejected list, role-by-route test. Verify: role matrix test; browser walk in light mode with the fake provider.
11. PRD, deploy DNS note, env examples, `CLAUDE.md`. Plan `done`. Verify: `env-example` check and PRD HTML rebuilt.

### Pull requests
1. Steps 1 to 3: ADR, migration, provider part, contract tests. No behaviour change.
2. Steps 4 to 6: reply address, webhook, worker job, parsing. Needs `INBOUND_EMAIL_DOMAIN` before it does anything.
3. Steps 7 to 9: attachments, credits, threaded answers.
4. Step 10, backend half (PR 4): customer reply subdomains, the status and verify routes, the reply view data, the attachment download, the staff list of refused replies. Step 10 UI and step 11 (PR 5): the Settings page, the reply view, the admin page, docs.

### Risks and mitigations
- Forged or guessed token reads another org's conversation -> 128-bit random token, org taken only from the token row, two-org test.
- Unbilled junk mail costs us -> spam verdict check, per-org and global rate limits, charge only accepted replies.
- Resend-shaped code leaks past the adapter -> contract test on the fake, and the existing lint that forbids provider names outside the adapters.
- Reply in a Space the caller cannot see -> Space-aware loader and 404, in the role matrix test.
- Negative balances surprise customers -> existing low-credit notices; shown in the credit screens.
- Real mail untested end to end -> needs a verified receiving record and a real provider key (owner step); tests use the fake provider.

### Proof
- Tests: attribution and isolation (reqs 8, 10), duplicate (6), signature (4), parsing (11, 12), attachments (13), credits (16a), threading (18, 19), role matrix.
- Manual: send an announcement to a Mailpit address with Reply-To, post a fake inbound event, see the reply in the conversation within a minute.

## Deviations log
- 2026-12-27: The provider's receiving part also has `downloadAttachment` and carries the provider's SPF/DKIM/DMARC results on the fetched message. Resend's webhook has no spam verdict, so requirement 16 ("provider spam verdict") is met by a DMARC failure reported on the message plus the complaint block list; the policy lives after `fetch`, not in the adapter.
- 2026-12-27: Resend shows the receiving MX record per domain in its dashboard (it can be a regional host), so the interface's DNS guide for a customer reply subdomain cannot hardcode it. The reply-domain DNS guide moves out of PR 1 and is designed in PR 4.
- 2026-12-27: Receiving credits will use the existing `email` credit type with a new `inbound` rate category, not a new credit kind. A new kind would change a CHECK constraint on two tables and every screen that lists credit types; the rate table already has a category column. Confirmed against the code in PR 3 before building.
- 2026-12-27: The worker's schema and provider copies get the receiving part in PR 2, where the worker job first uses it.
- 2026-12-27 (PR 2): A received message is taken in inside the api webhook, not by a worker job. The api already holds the sorting, AI-credit and conversation code for partner messages, and the worker would need a second copy of the provider's receiving part and of that code. The provider's own webhook retry is the retry: a message that cannot be fetched answers 502 and is delivered again. A row left unfinished stays `failed` (requirement 5 as built; there is no five-try queue). The worker only makes the reply address when it sends.
- 2026-12-27 (PR 2): One webhook address serves every kind of event, `POST /webhooks/email/:provider`, not a second `/inbound` address, so the provider is set up once. Requirement 4 holds: the signature is checked before anything is stored.
- 2026-12-27 (PR 2): Spam is a DMARC failure only. Blocking by a past complaint is left out: the partner who complained is the one whose reply we would drop.
- 2026-12-27 (PR 2): Migration 0128 links an inbound email to its conversation (`inbound_emails.monitored_message_id`). A reply is a `monitored_messages` row on the email channel, as planned; an automatic reply is stored as ignored with no model call.
- 2026-12-27 (PR 2): Reminders do not email partner channels today (the reminder job sends to Slack, Telegram and Discord only), so the reply address is added to announcement email only. Requirement 1's "reminder" part has nothing to attach to until reminders can email; it moves to a follow-up if that is built.
- 2026-12-27 (PR 2, review): A reply is shown as a conversation only for a channel that is set to see partner replies and is connected, and the worker makes a reply address only for such a channel. Without that, a reply would spend AI credits on a channel the team never opted into. A reply on any other channel is kept as an inbound email. Migration 0129 adds a unique index on a thread per send so two racing sends share one address.
- 2026-12-27 (PR 3): The spec said received files go through "the virus scanner already used for uploads". There is none in the code, so this PR adds a ClamAV client (`CLAMAV_HOST`, `CLAMAV_PORT`) and the owner must run a daemon next to the api. Without one no received file is kept (it is recorded as skipped) and the reply itself is still stored. Files are scanned and stored while the webhook is answered. Downloading a kept file is built with the reply view in PR 4.
- 2026-12-27 (PR 3): "Goes below zero" is done by dropping two database CHECKs (migration 0130): the top-up balance and the ledger's balance-after may be negative. Only `chargeCreditsAllowingDebt` can take a balance below zero; spends, holds and transfers still refuse. The allowance cannot go below zero. One existing test that asserted the top-up check was changed in its own commit to assert the allowance check. ADR 0020 gets a "Later changes" note.
- 2026-12-27 (PR 3): The price is the existing `email` credit type with an `inbound` rate category, seeded at 1 credit in 0130 (staff change it in the admin credit settings). Charged to the payer of the announcement the thread belongs to, once per received email, and only once staff have switched credits on. An operator answer to an email conversation also stops with a plain message when the address is on the block list.
- 2026-12-27 (PR 3 review): A reply is charged only when it is shown as a conversation and was written by a person: a reply on a channel that is not set to see partner replies, a disconnected channel, or an automatic answer costs nothing. The payer's reserve is charged when the payer has left or is deactivated. Removing a seat with a negative top-up balance moves the debt to the org reserve with ledger rows on both sides. Dropping the two CHECKs also lets other credit paths go negative; the spend paths still refuse because they test the balance first, and the owner accepted this guard move (worker spends are checked against `allowance + topup`).
- 2026-12-27 (PR 3 review): Attachments are recorded one row per provider attachment (migration 0131, unique on the email and the provider's attachment id), run again on a retried delivery, count the 10 MB total from downloaded bytes of kept files only, keep at most ten files, and remove the stored copy when recording fails. No ClamAV service is in the deploy files yet: a follow-up issue covers the compose and ansible entries.
- 2026-12-27 (PR 4): Step 10 and 11 are split in two pull requests, backend first, so each stays reviewable. PR 4 has no screen; PR 5 has the Settings page, the reply view with its "Earlier messages" fold and files, the admin list page and the docs (PRD, deploy DNS note, `CLAUDE.md`).
- 2026-12-27 (PR 4): Resend's documentation shows receiving as `capabilities.receiving` on a domain at creation, a receiving MX value that is shown in its dashboard (not in the API examples), and no call to turn receiving on for an existing domain or to start a re-check. A customer's reply subdomain is therefore registered as its own provider domain (`replies.<domain>`) with receiving on, stored in `reply_provider_domain_id` (migration 0132), and checked with the same `verify` and `read` calls as a sending domain. The interface change is one option, `register(name, { receiving })`, instead of a separate DNS guide. Not verified against a real Resend account: whether the receiving MX appears in the returned `records`, and whether a subdomain can be registered with receiving on.
- 2026-12-27 (PR 4): The staff list of refused replies is `GET /admin/inbound-rejections` (paged, newest first), served from the existing email provider admin route file; its page is in PR 5.
- 2026-12-27 (PR 4 review): Setting up and checking a reply subdomain (`POST/GET /api/inbound-email/domains/:id/...`) is for Org Owners and Org Admins, not Space Admins as the spec's matrix says, because sending domains belong to the whole organisation and `/api/email-domains` already keeps their changes there. `GET /api/inbound-email/status` stays open to Space Admins. Replies on the customer's domain switch on only when every record the provider returns, a receiving MX included, is verified.
- 2026-12-27 (PR 5): The Settings page is named "Email replies" in the screens (plain language) and is for Org Owners and Org Admins only, matching the narrowed routes from PR 4; it is not in the Space Admin page list, so a Space Admin is sent back to the settings home. A Space Admin still sees the reply view in a conversation. Walked in the browser with the fake provider; the file download link was not walked (no storage locally), it is covered by the api tests.
