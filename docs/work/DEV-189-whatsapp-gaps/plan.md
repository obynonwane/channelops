---
stage: plan
status: in-progress
spec: ./spec.md
intent: ./intent.md
author: claude
approved_by: Obinna Johnson
created: 2027-01-02
branch: feat/dev-189-whatsapp-gaps
---

# Plan: Make WhatsApp (official route) send end to end

First the api: collect the Business Account ID and each customer's App Secret, make templates really reach Meta behind admin-only
routes, read delivery statuses and replies from the webhook, stop pausing the trial and restore the paused ones, and make the
Graph version one setting. Then the worker: decrypt the token on every call, read Meta's answers into plain reasons, send the
notice template outside the window, hold the delivery as "Waiting for reply", send the full text when the partner replies, and
check health with Meta. Last, the screens and the written setup steps. Each is its own pull request, and the test on Meta's free
test number is yours after the second one.

## Execution detail

### Files that change
- `api/migrations/0149_whatsapp_delivery_marks_and_trial_restore.sql` (new): `delivery_log.delivered_at`, `read_at`, index on `message_id`, partial index on waiting deliveries, restore of paused trials, with DOWN.
- `api/src/db/schema.ts`, `worker/src/db/schema.ts` (modified): the columns and the `waiting` status comment.
- `api/src/lib/whatsapp-graph.ts`, `worker/src/lib/whatsapp-graph.ts` (new): `graphApiBase()` and the Meta error reason table.
- `api/src/services/whatsapp-connector.ts` (modified): take `wabaId` and `appSecret`, check the token reads the account and the number belongs to it.
- `api/src/routes/connectors/whatsapp.ts` (modified): `wabaId` and `appSecret` on connect, `PATCH /connections/:id`, no trial pause, a webhook that picks the secret by connection and hands work to a service.
- `api/src/services/whatsapp-webhook.ts` (new): statuses, replies, waiting lookup and enqueue.
- `api/src/routes/whatsapp-templates.ts`, `api/src/repositories/whatsapp.ts` (modified): admin-only writes, Meta refusal answered, fixed sync, notice template route, status and waiting queries.
- `api/src/lib/trial-pause.ts`, `api/src/routes/sms-registration.ts` (checked): `whatsapp_approval_pending` is no longer set anywhere.
- `worker/src/senders/whatsapp.ts` (modified): one decrypt-and-call helper, `sendWhatsAppTemplate`, `WhatsAppSendError`.
- `worker/src/processors/channel-dispatch.ts` (modified): notice template path, `waiting`, resume, media token fix, completion ignores waiting.
- `worker/src/processors/whatsapp-waiting-sweep.ts` (new) and its registration in the worker start file: hourly 7 day expiry.
- `worker/src/processors/channel-health.ts` (modified): real WhatsApp check.
- `web/src/app/(app)/settings/integrations/whatsapp-connect-form.tsx`, `web/src/app/(app)/settings/whatsapp-templates/page.tsx`, delivery list components, `web/src/lib/api.ts` (modified).
- `api/.env.example`, `worker/.env.example` (modified): `WHATSAPP_GRAPH_VERSION`.
- Tests: `api/src/__tests__/whatsapp-connector.test.ts`, `whatsapp-webhook.test.ts`, `whatsapp-templates.test.ts`, `role-route-matrix-whatsapp-templates.test.ts` (new or modified); `worker/src/__tests__/whatsapp-sender.test.ts`, `whatsapp-dispatch-window.test.ts`, `whatsapp-waiting-sweep.test.ts`, `channel-health-whatsapp.test.ts`; web connect form and templates screen tests.
- Docs: `docs/adr/0045-*.md` (Accepted at plan approval, already in the index as Proposed), `SAAS_PRD.md` §5.5 and regenerated HTML, `deploy/README.md` (customer setup steps, webhook subscriptions, production count query), `CLAUDE.md`.

### Order of work
1. PR 1, api. Migration 0149 and schema; `whatsapp-graph.ts`; connector takes `wabaId` and `appSecret`; `PATCH` route; template routes admin-only, Meta refusal answered, sync fixed, notice template route; remove `pauseTrial` from connect; webhook service for statuses and replies with per-connection secret and platform fallback; `WHATSAPP_GRAPH_VERSION` in the example file. Verify: `cd api && npm run typecheck && npm run lint && npm run format:check && npm run duplicates`; migration up, down and up on a throwaway local Postgres, and the restore proven on a paused organisation row; `npm test` for the new and the whatsapp suites against the local database; the role matrix test passes for every row; a signature made with a connection's own secret is accepted and with a wrong one is 401.
2. PR 2, worker. `whatsapp-graph.ts` and the reason table; sender helper decrypts once for text, template and media; `sendWhatsAppTemplate` and `WhatsAppSendError`; the dispatcher sends the connection's approved notice template, records `waiting`, and handles `resume: 'waiting'` jobs newest first one second apart; `waiting` is not "done"; hourly sweep; health check asks Meta. Verify: `cd worker && npm run typecheck && npm run lint && npm run format:check && npm run duplicates && npm test`; a test that fails if any Meta call carries the encrypted value; tests for each row of the reason table, for a closed window with and without an approved notice, for a reply resuming two waiting announcements newest first, for no repeat of the notice on resume, and for the 7 day expiry. Gate: you run the test on Meta's free test number (notice template approved, recipient who has not written, reply, full text, Delivered and Read) before PR 3 merges.
3. PR 3, screens and docs. Connect form with the two new fields, templates screen with the notice button and Account ID field, delivery list with Waiting for reply, Delivered and Read, PRD, deploy and `CLAUDE.md` notes, ADR 0045 set to Accepted, plan `done`. Verify: web typecheck, lint (<=204), format, all tests; admin unchanged; the connect form and templates screen checked in the browser.

### Pull requests
Three PRs, one per step, each branched from the latest `main` after the one before merges (`feat/dev-189-whatsapp-gaps-N`); the intent, spec, plan and ADR commits on this branch ride in PR 1. Each runs `/code-review`, is recorded in a `## /code-review` comment, and merges when checks are green (ADR 0023). Release: api first, then worker and web together; no tag without your yes. The api only enqueues a resume job when a `waiting` delivery exists, and only the new worker creates one, so an api released first does nothing new until the worker follows.

### Risks and mitigations
- Meta refuses the notice template or re-labels it as marketing -> the test number run decides before PR 3; the template text and category are a constant in one place.
- The webhook reads the payload before it verifies it (to pick the secret) -> only the phone number id is read, nothing is acted on until the signature passes, and a test sends a forged body for a real number.
- An announcement stays "sending" while deliveries wait -> the page says "Waiting for reply" with a count, and the 7 day sweep ends it.
- A reply opens the window but the full text send fails -> the delivery stays `waiting` with the reason and is retried by the normal retry.
- v27.0 is taken from a changelog page -> one setting, confirmed on the test number, lowered without a release.
- Templates routes become admin-only -> a screen shown to a non-admin says who can change it; the list stays open to members.

### Proof
- Tests: requirements 1 and 2 by the sender and graph tests; 3 and 7 by the reason-table and notice tests; 4 to 6 by the connector, template and matrix tests; 8 and 9 by the dispatch window and sweep tests; 10 by the webhook tests; 11 by the migration replay; 12 by the health test; 13 by the signature tests; 14 by the doc check in review.
- Manual (you, on Meta's free test number): connect with Account ID, create the notification message, wait for approval to show without pressing sync, send to a number that has not written, see Waiting for reply, reply from the phone, see the full text, and Delivered then Read on the delivery.

## Deviations log
- PR 1: the indexes are their own migration, `0150_whatsapp_delivery_indexes.sql`, in a `-- NO TRANSACTION` file built `CONCURRENTLY` (ADR 0035), because `delivery_log` grows. Migration 0149 holds the two columns and the trial restore.
- PR 1: Meta's real webhook names the number in `value.metadata.phone_number_id`, not `value.phone_number_id`. The old code read the second, so no connection was ever matched and no inbound message was recorded. The service reads the first and still accepts the second.
- PR 1: the webhook also answers a reply from a number written with or without the leading plus, since Meta sends it without one.
- PR 1: listing templates stays open to every organisation member (the matrix row says `outsider`); changing them needs an Org Owner or Org Admin.
- PR 1: two existing template route tests changed on purpose: a Meta failure used to store the template as pending and now answers 502 and stores nothing; the mocked Meta answers gained `ok: true`.
- PR 1: the api lint ceiling moves from 92 to 90, because rewriting the webhook removed two warnings.
- PR 1 (review): `wabaId` is optional on `POST /connect` until the web connect form sends it (PR 3); the service skips the account check when it is absent, and the templates screen asks for it. An api released alone keeps the old connect form working.
- PR 1 (review): a webhook change can touch only the organisation of the connection whose secret signed it (template updates and delivery marks take an `orgId`); only a change that names no connection, signed by the platform secret, is unscoped as before. The body is read first and only the connections it names are loaded, so an unsigned request cannot make the api decrypt every secret.
- PR 1 (review): the customer sees Meta's own user message for a refused template when it gives one, otherwise the mapped plain reason; the raw text and status go to the log.
- PR 1 (review): the account check follows Meta's paging (five pages, Meta's own address only).
- PR 2 must claim a `waiting` delivery atomically (`waiting` to `pending`) before sending the full text, so two quick replies cannot send it twice. The api's job id is per reply message.
- PR 2: `processAnnouncement` now hands every WhatsApp channel (official and linked) to `channel-dispatch` instead of sending inline. The inline loop read `meta.token`, which a linked connection does not have, so linked sends failed with `no-credentials`; the handoff also puts the notice flow in one place. The old `handleExpiredWhatsAppSession` and `fallbackTemplateId` path is removed.
- PR 2: `expireWaitingWhatsApp` runs inside the existing held-sends worker callback instead of a new queue.
- PR 2: a resume job completes the announcement only when it is not already `sent`.
- PR 2: the WhatsApp health check answers `unknown` for a rate limit, a server error or a timeout and then changes nothing, instead of marking the channel unhealthy (spec 12), so a Meta outage does not show every channel as disconnected. Only a 401 or error code 190 marks it disconnected and revokes the connection.
- PR 2: tests changed on purpose: `whatsapp-dispatch-helpers.test.ts` now covers only the media sender (the helper moved to `senders/whatsapp.ts`); `whatsapp-sender.test.ts` expects Meta's plain reason instead of the raw text.
- Migration 0149 is merged, so it takes no `RAISE NOTICE`; the production count query goes in the deploy notes in PR 3.
- PR 2 (review): a second reply job that loses the claim now ends without sending (the "pending means my own retry" branch is gone); a failed resume send is not retried, so the rate-limit reason no longer promises a retry; the no-notice failure still completes the announcement; a held-sends error no longer stops the waiting expiry; an undecryptable token leaves health unchanged.
- PR 3 (review): the delivery page also refreshes (every 15 s) while a delivery is waiting or a WhatsApp send has no Read mark; waiting deliveries count in the send summary and get their own card, and the "Delivered" card is now "Sent"; the notice panel waits until the templates have loaded; the connect form checks the Account ID (5 to 30 digits) and the App Secret (8 or more characters) before enabling Next.
- PR 3: plan status stays `in-progress` until the owner's test and browser walk-through are done; it is set to `done` after them.
