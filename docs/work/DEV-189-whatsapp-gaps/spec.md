---
stage: spec
status: accepted
intent: ./intent.md
author: claude
created: 2027-01-02
branch: feat/dev-189-whatsapp-gaps
adr: docs/adr/0045-whatsapp-cloud-sends-a-notice-template-then-the-full-text-on-reply.md
external_refs: ["#903", "SAAS_PRD.md §5.5"]
---

# Spec: Make WhatsApp (official route) send end to end

A partner who has not written to the number in the last 24 hours gets a short approved notice ("New announcement from X: title. Reply to read it"). The delivery then shows "Waiting for reply", and when the partner replies the full text is sent. Templates are submitted and their approval comes back without a manual step, delivery and read marks show on each delivery, and connecting a number no longer stops the trial clock.

## What the code does today (checked)
- `worker/src/processors/channel-dispatch.ts` sends the template and the attachment with the **encrypted** token as Bearer; only `senders/whatsapp.ts` decrypts. It ignores the response status, so a Meta refusal records a blank message id as success.
- It picks any approved template of the organisation, not one of the sending number, and fills one variable with the whole announcement text.
- Nothing sends the full text after the partner replies.
- `whatsapp_templates` has a screen (`web/src/app/(app)/settings/whatsapp-templates/page.tsx`) and routes (`api/src/routes/whatsapp-templates.ts`), but the Business Account ID (`meta.wabaId`) is never collected, so a new template is stored as pending and never sent to Meta, and a Meta refusal is swallowed. The sync answer points at an "Edit the connection" screen that does not exist.
- Those template routes need only a login (`orgContext`), not an admin.
- The webhook reads only inbound text. It ignores delivery statuses, and it checks signatures against one platform-wide `WHATSAPP_APP_SECRET` although each customer brings their own Meta app (see the flagged concern).
- The Graph API version `v19.0` is written in six places. Meta's changelog lists v19.0 as available until 2026-05-21 and v27.0 as the latest.
- The health check for WhatsApp only tests that a token is stored.
- `pauseTrial(... 'whatsapp_approval_pending')` sets the trial end to year 9999 and nothing resumes it.

## Requirements
1. **One version setting.** A single `graphApiBase()` in each of api and worker reads `WHATSAPP_GRAPH_VERSION` (default `v27.0`), and no other file contains a Graph version literal.
2. **Right credentials.** Every call the worker makes to Meta (text, template, media, health) decrypts the token first. A test fails if any call sends the stored encrypted value.
3. **Meta's answer is read.** A non-2xx answer from Meta fails the delivery with a plain-English reason from a fixed table (below), never a blank success. The raw Meta text is kept in a log line without the token, not shown to customers.
4. **Account ID collected.** The connect form asks for the WhatsApp Business Account ID. The api checks that the token can read that account and that the number belongs to it. An existing connection without one gets a field on the templates screen and `PATCH /api/connectors/whatsapp/connections/:id` (Org Owner or Org Admin) to add it.
5. **Templates reach Meta.** Creating a template sends it to Meta. If Meta refuses, the api answers 502 with Meta's reason in plain words and stores nothing. Sync is fixed to pull every status and to say "Add your Business Account ID first" when there is none. Create, sync and delete need Org Owner or Org Admin.
6. **The notice template.** The templates screen has one button, "Create the notification message", that submits the template `channelops_announcement_notice` (language `en_US`, category `UTILITY`, body `New announcement from {{1}}: {{2}}. Reply to read it.`, with example values). A number with no approved notice template gives the delivery the reason "WhatsApp needs an approved notification message before it can reach people who have not written first. Create one in Settings → WhatsApp templates."
7. **Template choice.** The worker uses only the approved notice template of the sending connection (not other templates, not other numbers'). `{{1}}` is the sender name (organisation or brand name); `{{2}}` is the title cleaned to one line: line breaks and tabs become a space, runs of spaces collapse, `#`, `$` and `%` are removed, at most 60 characters, and an empty result is replaced by "an update". Because the cleaned value never holds a line break, the open question on line breaks needs no answer.
8. **Waiting, then the full text.** After a template send the delivery is `waiting` ("Waiting for reply"), with the Meta message id kept. When the partner's next inbound message of any kind arrives, the window opens (24 hours from that message) and the full text and first attachment are sent for every `waiting` delivery of that channel, newest announcement first, one second apart. The delivery then becomes `sent`. A `waiting` delivery with no reply after 7 days becomes `failed` with "No reply within 7 days, so the full message was not sent."
9. **Credits.** The notice template is the charged send (`pay()` as today). The full text inside the open window is not charged again.
10. **Statuses.** The webhook reads `statuses` entries: `sent`, `delivered`, `read` update the delivery's `delivered_at` and `read_at` (migration 0149), and `failed` fails the delivery with the mapped reason. A status for an unknown message id is ignored. Statuses never move a delivery backward (`read` is not overwritten by a late `delivered`).
11. **Trial.** Connecting a number no longer pauses the trial. Migration 0149 restores every organisation paused with reason `whatsapp_approval_pending`: `trial_ends_at = now() + trial_days_remaining_at_pause days` (14 when null), and the three pause columns cleared. The count on the development database is 0; the owner runs the same `SELECT` on production before release (in `deploy/README.md`).
12. **Health.** The worker's WhatsApp health check calls `GET /{phoneNumberId}?fields=id` with the decrypted token. 200 is healthy, error code 190 or HTTP 401 marks the connection revoked, anything else is unhealthy for now.
13. **Webhook secret.** See the flagged concern; with the recommendation, each connection may hold its own App Secret, encrypted, and the webhook verifies the signature with the secret of the connection named in the payload (falling back to `WHATSAPP_APP_SECRET`).
14. **Docs.** `SAAS_PRD.md` §5.5, `deploy/README.md` (platform setup and customer setup steps from an empty Meta app to a first delivery, including the two webhook subscriptions `messages` and `message_template_status_update`) and `CLAUDE.md` data model are updated.

## Design

### Reason table (requirement 3)
+--------------------+---------------------------------------------------------------------------------------------+
| Meta code          | Shown to the customer                                                                       |
+====================+=============================================================================================+
| 131047             | "This person has not written in the last 24 hours, so only the notification message can be  |
|                    | sent." (handled by the template path, shown only if the notice cannot be used)              |
+--------------------+---------------------------------------------------------------------------------------------+
| 132001, 132015,    | "The notification message is not approved, or was paused by WhatsApp. Create a new one in   |
| 132016             | Settings → WhatsApp templates."                                                             |
+--------------------+---------------------------------------------------------------------------------------------+
| 132000, 132012     | "The notification message did not match its template. Create it again from the button."     |
+--------------------+---------------------------------------------------------------------------------------------+
| 190, 401           | "WhatsApp no longer accepts the saved access. Reconnect the number."                        |
+--------------------+---------------------------------------------------------------------------------------------+
| 130429, 131056     | "WhatsApp is slowing sends down. It will be tried again."  (retry, not a failure)           |
+--------------------+---------------------------------------------------------------------------------------------+
| 131026             | "This number cannot receive WhatsApp messages."                                             |
+--------------------+---------------------------------------------------------------------------------------------+
| any other          | "WhatsApp refused the message. Try again, or check the number's status in Meta."            |
+--------------------+---------------------------------------------------------------------------------------------+

### Data (migration 0149, with a DOWN)
- `delivery_log`: `delivered_at timestamptz`, `read_at timestamptz` (both nullable), and an index on `message_id` for the status lookup. `status` is text already; `waiting` is a new value (comment in the schema updated).
- The connection's `meta` (jsonb) already holds `wabaId`; it gains `appSecret` (encrypted) when given. No column.
- Data step: the trial restore in requirement 11. Its DOWN does nothing (the old state was a bug); the DOWN still drops the columns and index, so the file has a working DOWN.
- Partial index on `delivery_log (channel_id) WHERE status = 'waiting'` for the reply lookup and the 7-day sweep.

### Interfaces
- api: `POST /api/connectors/whatsapp/connect` gains `wabaId` (required) and `appSecret` (optional). New `PATCH /api/connectors/whatsapp/connections/:id` `{ wabaId?, appSecret? }`. `POST /api/whatsapp/:connectionId/templates/notice` creates the notice template. Webhook: reads `statuses` and every inbound message type; enqueues `channel-dispatch` (`{announcementId, channelId, env, manual: true, resume: 'waiting'}`) for waiting deliveries via `channelDispatchQueue`.
- worker: `senders/whatsapp.ts` gains `sendWhatsAppTemplate`, shares one decrypt-and-call helper with the text and media senders, and returns `{ messageId }` or throws a `WhatsAppSendError` with the Meta code. `channel-dispatch.ts` loses its inline template call. A repeatable job (hourly) fails `waiting` deliveries older than 7 days and then runs the announcement's completion check.
- A delivery `waiting` does not count as done for announcement completion (like `pending` and `held`), so the announcement stays "sending" until the partner replies or 7 days pass. The announcement page shows "Waiting for reply" with a count.
- web: connect form (two new fields with a "Where do I find this?" line), templates screen (notice button, Account ID field), delivery list (Waiting for reply, Delivered, Read). Plain words: "notification message", not "template", on the new screens; the existing screen keeps "template" because Meta shows that word in its own screens (explained in one line).
- env: `WHATSAPP_GRAPH_VERSION` in `api/.env.example` and `worker/.env.example`.

### Role and route matrix
+------------------------------------------------+-------------+---------------+--------+---------+----------+-------------+-----------+
| Route                                          | Needs       | No membership | Viewer | Drafter | Operator | Space Admin | Org Admin |
+================================================+=============+===============+========+=========+==========+=============+===========+
| POST /connectors/whatsapp/connect              | Org Admin   | refused       | refused| refused | refused  | refused     | allowed   |
+------------------------------------------------+-------------+---------------+--------+---------+----------+-------------+-----------+
| PATCH /connectors/whatsapp/connections/:id     | Org Admin   | refused       | refused| refused | refused  | refused     | allowed   |
+------------------------------------------------+-------------+---------------+--------+---------+----------+-------------+-----------+
| POST /whatsapp/:id/templates, /templates/notice| Org Admin   | refused       | refused| refused | refused  | refused     | allowed   |
+------------------------------------------------+-------------+---------------+--------+---------+----------+-------------+-----------+
| POST /whatsapp/:id/templates/sync, DELETE      | Org Admin   | refused       | refused| refused | refused  | refused     | allowed   |
+------------------------------------------------+-------------+---------------+--------+---------+----------+-------------+-----------+
| GET /whatsapp/:id/templates                    | any member  | refused       | allowed| allowed | allowed  | allowed     | allowed   |
+------------------------------------------------+-------------+---------------+--------+---------+----------+-------------+-----------+

Proven by a new test in `role-route-matrix*.test.ts`, as the spec requires. A connection or template of another organisation answers 404.

## Policy check
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| Policy                                                                                 | Result            | Note                                                        |
+========================================================================================+===================+=============================================================+
| Consistent with SAAS_PRD.md (or the departure is stated)                               | pass              | §5.5 updated; the PRD's provider model stays a later unit   |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR                          | pass              | ADR 0045 (new delivery state and reply flow)                |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per platform) | pass              | One notice per platform send; env gate untouched            |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| Layering: routes HTTP only, services logic, repositories queries                       | pass              | Webhook logic moves to a service; queries to repositories   |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| Migrations have a working DOWN and replay on an empty database                         | pass              | 0149; up, down, up on a throwaway database                  |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| Tenant isolation: no query can return another org's rows                               | pass              | Status lookup by message id is the one cross-org read; it   |
|                                                                                        |                   | only updates the matching row, like the template webhook    |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| Access: a role-by-route table names the role every changing route needs                | pass              | Table above; closes today's gap on the template routes      |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example        | pass              | App Secret encrypted at rest; token never logged            |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| API contract change: api and web released together                                     | pass              | Release order: api, then worker and web together           |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                                | pass              | Requirement 14                                              |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+
| Decision made or changed (write the ADR now)                                           | yes               | ADR 0045, Proposed                                          |
+----------------------------------------------------------------------------------------+-------------------+-------------------------------------------------------------+

## Flagged concerns (need the owner before build)
1. **Webhook signature and customers' own Meta apps.** Today one `WHATSAPP_APP_SECRET` checks every webhook, but a customer who brings their own Meta app signs with their own secret, so their statuses, replies and template updates are rejected with 401. Recommendation: the connect form takes the customer's App Secret (optional, encrypted), and the webhook verifies with the secret of the connection it names, falling back to the platform secret. The alternative is to require every customer to use a Meta app ChannelOps owns (the later provider unit), which this unit excludes.
2. **Credits for the second message.** Recommendation: charge once, for the notice (the paid, business-started message), not for the full text sent inside the window the partner opened. Meta's own pricing for both is the customer's Meta bill and is not ChannelOps credits.
3. **Meta classifies the template.** We submit it as `UTILITY`, but Meta may re-label it as marketing, which changes Meta's price and can make it slower to approve. The spec cannot promise the category; the test on Meta's free test number shows what Meta decides.
4. **Graph version.** The default `v27.0` comes from Meta's changelog page; it is confirmed by the same test-number run, and can be lowered by the setting without a release.

## Open questions resolved
- Does Meta accept a line break inside a variable? -> Not found in Meta's docs (body, fundamentals and error pages checked). The design avoids it: variables are one line (requirement 7).
- How many organisations are paused with `whatsapp_approval_pending`? -> 0 on the development database. The production count is the owner's read-only query; the migration restores whichever it finds.
- Which announcement goes first when several wait? -> Newest first, all of them, one second apart, and none older than 7 days.

## Out of scope
- Becoming the WhatsApp provider with ChannelOps-owned Meta apps (`SAAS_PRD.md` §5.5), and Meta coexistence.
- Business verification flows and display-name approval.
- Media templates, buttons and marketing campaigns.
- A reply that is itself a command (quick replies).
- Reading templates other than the notice template for sending.

## Sources (Meta, read 2027-01-02)
- Template fundamentals and components: developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview and /components (variables numbered in order, none at the start or end, example value needed, body up to 1024 characters)
- Status webhook: .../whatsapp/webhooks/reference/messages/status (`sent`, `delivered`, `read`, `failed`, `played`; `errors[]` with `code`)
- Error codes: .../whatsapp/support/error-codes (131047, 132000, 132001, 132012, 132015, 132016)
- Messaging limits: .../whatsapp/messaging-limits (new portfolios start at 250 unique recipients per 24 hours; verification is one scaling path to 2,000)
- Graph changelog: developers.facebook.com/docs/graph-api/changelog (v27.0 latest; v19.0 available until 2026-05-21)
