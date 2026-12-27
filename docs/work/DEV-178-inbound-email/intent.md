---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-27
branch: feat/dev-178-inbound-email
adr: none
implements: []
external_refs: ['#740', 'DEV-178', 'SAAS_PRD.md section 11.3']
---

# Intent: Receive partner replies by email

## Problem
ChannelOps sends email but cannot receive it. When a partner replies to an email announcement, or writes to an address an
organisation monitors, the message reaches nobody: no `Reply-To` is set on what we send, and there is no inbound email route.
The product's north star is "track every response", and email is the one channel where only confirmations are tracked.
Operators who send by email today must check a separate mailbox and cannot see the partner's answer next to the announcement.
`SAAS_PRD.md` section 11.3 describes the design (a reply address tagged with the conversation, quoted history stripped, a
Settings → Inbound Email screen), but none of it is built. This also decides which email providers can be chosen next, since not
every provider receives mail the same way.

## Proposed outcome
- A partner's email reply to an announcement arrives in ChannelOps and appears in the same conversation as the announcement, with
  the partner identified and the message readable (quoted history removed, with a plain notice when that cannot be done reliably).
- An email to an address the organisation monitors, with no matching conversation, creates a new conversation instead of being lost.
- The operator can answer from ChannelOps, and the answer goes out on the partner's own email thread (the headers that make Gmail,
  Outlook and Apple Mail group it).
- The organisation sees where its reply address is, whether it is set up, and can check it, in plain language.
- Mail that should not become a conversation (spam, out-of-office and delivery-failure messages, anything with a virus) is kept
  out or marked, and nothing from one organisation can ever appear in another's conversations.
- The same inbound events work whichever email provider is active; adding a provider later does not change how replies arrive.

## Affected users and systems
- Users: operators (see and answer replies), org admins (set up and check the reply address), partners (reply as they would to any
  email), staff (provider choice stays a staff setting).
- Systems:
  - api: a new inbound email route; the mailer (`Reply-To`, `Message-ID`, `In-Reply-To`, `References` on what we send);
    `services/reply-dispatcher.ts` (answers on the partner's thread); `services/inbound-attribution.ts` and the conversation
    services (matching a message to a partner and a conversation); the email provider interface from DEV-176 (a receiving part).
  - worker: the email sender (headers on every send); possibly the processing of large or slow messages and attachment scanning.
  - web: a Settings → Inbound Email screen; conversation cards showing email replies; the reply box on an email conversation.
  - admin: probably nothing; provider choice already lives there.
  - database: a stored inbound message (provider message id, headers, stripped body, raw body location, attachments); a way to
    match an address tag to a conversation; likely tables for each, with migrations.
  - env and DNS: an inbound address and the DNS records it needs (MX, and whatever the provider requires to verify it); new
    variables in each app's `.env.example`.
  - docs: `SAAS_PRD.md` section 11.3 (update to what is built), `CLAUDE.md` if the stack row changes, `deploy/` notes.
- Governing ADRs: 0036 (email goes through a provider interface; receiving becomes a fourth part or a separate interface, which
  needs a decision), 0017 (layers), 0028 (a Space's rows stay in the Space: a reply must land in the Space of its conversation),
  0030 (lists are paged), and the migration rules.

## Constraints
- A message is attributed to an organisation only when exactly one organisation can own it (the same rule as bounces). An address
  tag that points at no conversation, or at another organisation's, never attaches to anything.
- An inbound request is verified (provider signature, or a mailbox we read ourselves) before anything is stored.
- Raw messages and attachments go to object storage (Cloudflare R2), not the database, and are virus-scanned before an operator
  can open them. Size and rate limits are set and enforced.
- Plain language in the UI ("Replies", not "inbound"; no jargon about MX or SRS in the main flow).
- Apps stay self-contained; every schema change is a migration with a DOWN; tests never call a live provider or a live mailbox.
- Nothing here sends mail on its own. Answers are sent by an operator, as with other channels.

## Open questions
- [ ] **How does mail reach us?** Options: the provider receives and posts it to a webhook (if the provider offers that); we run our
  own receiver or read a mailbox; or customers forward to us. Each changes cost, setup for customers and what we must secure.
  Which providers receive inbound mail today, on what terms, needs confirming for Resend and Amazon SES before the spec. Owner: owner, with research.
- [ ] **Whose domain is the reply address on?** A platform address (`replies+{id}@` on our domain) needs no customer DNS work, but
  partners see a different domain in Reply-To. The customer's own sending domain (needs MX on it) looks better but asks more of
  every customer and can clash with mail they already receive there. Owner: owner.
- [ ] **Forwarding.** If customers can forward a mailbox to us, forwarding breaks SPF and DMARC unless the sender is rewritten
  (SRS), as the owner's note said. Is forwarding in scope for this unit, or only mail sent to an address we own? Owner: owner.
- [ ] **Is receiving part of the provider interface?** It changes what an adapter must do and what the Amazon SES unit costs.
  A decision for the spec, likely with an ADR. Owner: owner (with the spec).
- [ ] **What counts as a reply?** How to treat out-of-office, auto-replies, delivery-failure messages and mailing-list noise; whether
  a reply that only says "confirmed" should mark the confirmation done. Owner: owner.
- [ ] **Attachments.** Keep, scan and show them, or drop them with a notice in the first version? Owner: owner.
- [ ] **Credits and limits.** Does receiving a message cost credits or count against a plan limit, and what size cap applies?
  Owner: owner.
- [ ] **Security of the reply address.** A tagged address can be guessed or forwarded. Is a signed tag needed so only a real
  conversation can be addressed? Owner: owner (with the spec).

## Acceptance
- A partner replies from a normal mailbox to an email announcement and the owner sees the reply in the conversation, readable,
  within a minute, with the right partner and Space.
- The owner answers from ChannelOps and the partner's mail client shows it as one thread.
- An email to an unknown tag, a spoofed sender or a message with a virus does not create or alter another organisation's
  conversation, and the owner can see why it was held.
