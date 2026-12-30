---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
---

# Spec: Inbound email replies

When a partner replies to an email we sent, the reply lands in the right conversation in ChannelOps, with the quoted history
removed. Every email we send carries a reply address that names the conversation. Mail comes in through whichever email
provider receives for that address, on the customer's own verified reply subdomain or, without one, on our shared inbound
domain. It is checked, scanned and stored, and an operator answers on the same email thread. Each accepted reply costs
credits. Nothing is sent automatically, and no requirement below depends on one provider.

## Requirements

Reply address
1. Every email sent for an announcement or a reminder carries `Reply-To: r+<token>@<reply domain>`. `<token>` is 128 random
   bits, base64url, unique, and stored with the org, Space, recipient address, the reply domain and the announcement or
   reminder it belongs to.
1a. The reply domain is the sending domain's own reply subdomain (for example `replies.theirdomain.com`) when that domain has
   receiving verified, and `INBOUND_EMAIL_DOMAIN` (ours) otherwise. The From address is not affected by this choice.
1b. Receiving on a customer domain is set up apart from sending: the page shows the DNS record to add on the reply
   subdomain, checks it, and says in plain words whether replies on that domain are on. It never asks for a record on the
   domain's root.
2. A reply to an operator answer uses the same token, so the whole exchange is one conversation.
3. If `INBOUND_EMAIL_DOMAIN` is not set, no `Reply-To` is added and Settings → Inbound Email says replies are off.

Receiving
4. `POST /webhooks/email/:provider/inbound` verifies the provider's signature on the raw body (same Svix rules as the events
   webhook, 5-minute window) and answers 401 on a bad one. Nothing is stored before the check passes.
5. The webhook carries metadata only. The body, headers and attachments are fetched through the provider's receiving API
   by the provider's message id. A fetch that fails is retried by the queue and ends as a visible `failed` row after 5 tries.
6. A message id already stored is ignored (same provider message id twice stores once).
7. Receiving is a new optional `inbound` part of `EmailProvider`: `parse` (signature and metadata), `fetch` (full message),
   `downloadAttachment`, and (added when customer reply domains are built) a DNS guide and check for a reply subdomain. Everything after `fetch` (attribution, scanning, storage,
   conversation, credits) is provider-free, and no provider name appears outside the registry and the adapters. A
   contract test run against every adapter that implements `inbound` (and the fake) proves the same cases give the same events.
7a. The receiving provider is chosen per reply domain and may differ from the sending provider. A provider that has no
   `inbound` part is never chosen to receive; a domain whose provider cannot receive falls back to our shared domain.

Attribution
8. A message is attributed only when exactly one thread token matches the `To` address, and the token's org still exists.
   No match, an unknown token or a token for a deleted thread creates nothing in any org. It is kept as a rejection (req. 15).
9. A message from an address other than the thread's recipient is stored, marked "from a different address", and is not
   used to confirm a reminder.
10. Attribution never reads another org's rows: the token lookup returns the org, and every later read and write carries that
    `orgId` and the Space (ADR 0028). A viewer outside the Space gets 404 on the conversation.

Content
11. The visible reply is the text above the quoted history. Quoted lines, `On … wrote:` blocks and signatures are
    kept in a collapsed "Earlier messages" part, never discarded. HTML is turned to text and sanitised; no HTML is rendered.
12. Out-of-office and auto-replies (`Auto-Submitted` not `no`, `X-Autoreply`, `Precedence: bulk|auto_reply`) are stored,
    labelled "Automatic reply", do not mark a reminder confirmed and do not raise an operator alert.
13. Attachments over 10 MB in total or on a blocked type are dropped with a visible note. The rest go to R2 under the org,
    are scanned by the virus scanner already used for uploads, and are downloadable only once clean. An infected one is
    kept out and the reply shows "Attachment removed: virus found".
14. A reply never marks a reminder confirmed by itself. The operator marks it, as for any partner reply today.

Visibility and rejections
15. A rejected message stores only: provider message id, received time, reason (`unknown_address`, `deleted_thread`,
    `too_large`, `signature`, `spam`), no body. Staff see them in the admin app; the org sees nothing from it.
16. Spam (the provider reports a DMARC failure on the message, or the sender is suppressed for `complaint`) is rejected with reason `spam`.
16a. Each accepted reply (attributed, not rejected, not a duplicate) charges the org the credits staff set in the admin app
   for receiving (like the credit price of a send, never in code). Rejected mail is not charged. A reply whose org has no
   credits is still stored and shown (a partner's message is never dropped), the org's balance goes below zero, and the
   existing low-credit notices apply. The credit row records the inbound email id.
17. The conversation shows the reply within one minute of the provider receiving it in normal conditions, with the partner's
    name and Space.

Operator answer
18. An operator's answer to an email conversation sends email to the partner's address with `In-Reply-To` and `References`
    taken from the stored `Message-ID`s, the same `Reply-To` token, and the subject `Re: <original>`.
19. It uses the existing send checks (`assertCanSend`, suppression, domain choice from ADR 0036). A suppressed address answers
    in plain words that the partner cannot receive email.

Settings
20. Settings → Inbound Email shows, in plain words: for each sending domain, whether replies come on that domain or on ours,
    the reply address, the DNS record still missing, and the last reply received. Space Admins and above can read and set up
    domains.

## Design

```
partner reply → provider MX → provider webhook (metadata)
   → POST /webhooks/email/:provider/inbound (verify, enqueue)
   → inbound job (fetch full message, attribute, scan, store)
   → conversation (monitored_messages row on the email channel) + ops alert
```

Mail reaches us through a provider's receiving feature, not an SMTP server of our own. A provider needs a receiving record
(usually MX) on the reply domain, always on a subdomain so the root keeps its own mail. Mail to a domain with no verified
receiving record is dropped by the provider, which is why the settings page checks the record. What one provider
needs is only known to its adapter (Resend: an MX record and the `email.received` webhook; SES: a receipt rule that
delivers to storage, notification or a function). The rest of the flow does not change when one is swapped for another.

### Data

Migration `0127_inbound_email.sql`, with DOWN:
- `email_threads`: `id`, `org_id` (cascade), `space_id`, `token` (unique), `recipient_address`, `announcement_id` null,
  `reminder_id` null, `channel_id`, `created_at`. Index on `token`, on `(org_id, recipient_address)`.
- `inbound_emails`: `id`, `org_id` (cascade), `space_id`, `thread_id`, `provider`, `provider_message_id`,
  `message_id` (header), `from_address`, `from_matches_recipient` bool, `automatic` bool, `body_text`, `quoted_text`,
  `subject`, `status` (`received|failed`), `received_at`. Unique `(provider, provider_message_id)`.
- `inbound_email_attachments`: `id`, `org_id`, `inbound_email_id`, `filename`, `content_type`, `size`, `r2_key` null,
  `scan` (`pending|clean|infected|skipped`).
- `inbound_email_rejections`: `id`, `provider`, `provider_message_id`, `reason`, `received_at`. No org column and no body.
- A reply surfaces as a `monitored_messages` row (existing conversation list, assignment, status) pointing at its
  `inbound_emails` row. The plan checks that its `channel_id` can be the email channel; if not, one migration adds a nullable
  `inbound_email_id` and relaxes nothing else.
- `email_domains` gains `receiving_status` (`off|pending|verified`), `receiving_provider` and `reply_subdomain`, all with defaults
  (the plan confirms the table's current columns).
- Credits: a new credit kind `inbound_email`, its price row set in the admin app, and a ledger entry per accepted reply.
- All times UTC. The `env` gate is untouched: a test send has a token like any other, and replies to it are shown as test.

### Interfaces

- Provider interface: `inbound.parse({rawBody, headers})` returns `{providerMessageId, to[], from, subject, messageId, receivedAt}[]` with bare lower-case
  addresses; `inbound.fetch(providerMessageId)` returns `{messageId, inReplyTo, headers, text, html, authentication, attachments[]}`;
  `inbound.downloadAttachment(providerMessageId, attachmentId)` returns the bytes and refuses over 10 MB. Resend implements
  both (`email.received`, Receiving API). The fake provider implements both for tests. The other providers leave it out.
- Env: `INBOUND_EMAIL_DOMAIN` (api and worker; our shared reply domain), documented in each `.env.example`. The webhook secret is the existing one.
- Routes: `POST /webhooks/email/:provider/inbound` (public, signature only); `GET /api/inbound-email/status` (Settings);
  `POST /api/conversations/:id/reply` already exists and gains the email branch (req. 18).
- Queue: `inbound-email` job in the worker; 5 tries, exponential backoff.
- Web: Settings → Inbound Email page and the reply view with an "Earlier messages" fold. Plain language: "Replies", "Reply
  address", "Earlier messages", never "inbound", "MX" or "thread".
- Admin: a Rejected replies list (read only, paged per ADR 0030).

### Role and route matrix

+-------------------------------+-------------+---------------+---------+---------+----------+-------------+-----------+
| Route                         | Needs       | No membership | Viewer  | Drafter | Operator | Space Admin | Org Admin |
+===============================+=============+===============+=========+=========+==========+=============+===========+
| POST                          | signature   | 401           | 401     | 401     | 401      | 401         | 401       |
| /webhooks/email/:provider/    |             |               |         |         |          |             |           |
| inbound                       |             |               |         |         |          |             |           |
+-------------------------------+-------------+---------------+---------+---------+----------+-------------+-----------+
| GET /api/inbound-email/status | Space Admin | 404           | refused | refused | refused  | allowed     | allowed   |
+-------------------------------+-------------+---------------+---------+---------+----------+-------------+-----------+
| POST                          | Space Admin | 404           | refused | refused | refused  | allowed     | allowed   |
| /api/inbound-email/domains/:  |             |               |         |         |          |             |           |
| id/verify                     |             |               |         |         |          |             |           |
+-------------------------------+-------------+---------------+---------+---------+----------+-------------+-----------+
| POST                          | Operator    | 404           | refused | refused | allowed  | allowed     | allowed   |
| /api/conversations/:id/reply  |             |               |         |         |          |             |           |
| (email)                       |             |               |         |         |          |             |           |
+-------------------------------+-------------+---------------+---------+---------+----------+-------------+-----------+
| GET /api/conversations/:id    | Viewer      | 404           | allowed | allowed | allowed  | allowed     | allowed   |
| (email reply)                 |             |               |         |         |          |             |           |
+-------------------------------+-------------+---------------+---------+---------+----------+-------------+-----------+

Becomes a test that calls each route as each role, run before the first PR.

## Policy check
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Policy                            | Result | Note                                                                    |
+===================================+========+=========================================================================+
| Consistent with SAAS_PRD.md (or   | pass   | PRD §11.3 describes this; the unit updates it to the shared inbound     |
| the departure is stated)          |        | domain and token form                                                   |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Locked stack and accepted ADRs    | flag   | Adds a receiving part to the interface ADR 0036 defines: new ADR 0037   |
| not contradicted, or a new ADR    |        | (extends, does not contradict)                                          |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| CLAUDE.md product rules hold      | pass   | Plain wording above; test sends keep `env`                              |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Layering                          | pass   | Routes verify and enqueue; services attribute and parse; repositories   |
|                                   |        | hold queries                                                            |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Migrations have a working DOWN    | pass   | 0127                                                                    |
| and replay on an empty database   |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Tenant isolation                  | pass   | Req. 8 and 10; a test with two orgs and a forged token                  |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Access: role-by-route table       | pass   | Above                                                                   |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Secrets stay out of code, logs,   | pass   | Tokens are not logged in full; bodies are never logged                  |
| images, telemetry                 |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| API contract change: api and web  | pass   | Release api, worker, web and admin together                             |
| released together                 |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| CLAUDE.md, deploy docs and the    | pass   | PRD §11.3, `deploy/` DNS note, env examples                             |
| PRD updated in this unit          |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Decision made or changed (write   | yes    | ADR 0037, written when the owner accepts this spec                      |
| the ADR now)                      |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+

## Flagged concerns
- Real mail on our shared domain needs `INBOUND_EMAIL_DOMAIN` with a verified receiving record at the receiving provider. That
  is the owner's DNS step.
- Provider receiving prices, limits and regions were not confirmed on the vendors' pricing pages. The credit amount is set by
  staff once they are known, and the SES unit's intent confirms them.
- A reply on a customer's subdomain means the customer adds a record at their DNS host. A partner who replies to the From
  address instead of Reply-To reaches the customer's own mailbox, not ChannelOps (see Out of scope: forwarding).
- Credits can go below zero for receiving only (req. 16a). Owner to confirm this is the wanted rule.

## Open questions resolved
1. How mail reaches us -> the provider's receiving feature (Resend first). No own SMTP server.
2. Whose domain -> the customer's own reply subdomain when verified, else our shared inbound domain (req. 1a, 1b).
3. Forwarding and SRS -> out of scope. A forward breaks SPF and often DKIM, and we cannot make the customer's forwarder rewrite the
   sender, so forwarded mail cannot be trusted as authentic. Direct receiving on the customer's reply subdomain replaces it.
4. Receiving in the provider interface -> yes, an optional `inbound` part, with ADR 0037.
5. What counts as a reply -> any human message with a valid token; auto-replies are labelled and inert (req. 12);
   nothing confirms a reminder by itself (req. 14).
6. Attachments -> R2 plus virus scan, 10 MB cap (req. 13).
7. Credits and size limits -> a credit per accepted reply, price set by staff (req. 16a); the 10 MB cap and the per-org rate limit used by webhooks apply.
8. Signed tag -> random 128-bit token looked up in `email_threads`; no signature is needed because it is not guessable.

## Out of scope
- Forwarding and SRS, an own SMTP receiver, an SES adapter (its own unit; this unit only makes the interface ready for it),
  sending replies automatically,
  AI-drafted answers, replies by Teams or Slack to email threads.
