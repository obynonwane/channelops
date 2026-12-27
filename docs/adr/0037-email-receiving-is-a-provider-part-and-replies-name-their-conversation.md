# 0037. Email receiving is an optional provider part, and a reply address names its conversation

- Status: Accepted
- Date: 2026-12-27
- Issue: #740

## Context
ADR 0036 put sending behind a provider interface. We still cannot receive: an email to a partner has no reply path, and a
reply lands in whatever mailbox the From address points at. Receiving works differently at each email company (Resend
delivers a webhook with metadata and a fetch for the body, SES delivers to storage, a topic or a function, some companies do not
receive at all). The owner wants to change company without a rewrite, and a customer with a verified domain to receive on it.

## Decision
- `EmailProvider` gains an optional `inbound` part: `parse` (check the signature, return metadata), `fetch` (the full message,
  with the company's SPF, DKIM and DMARC results) and `downloadAttachment`. A company without it never receives. A DNS guide
  and check for a customer's reply subdomain is added to the interface when customer reply domains are built, because a
  company can show its receiving record only per domain.
- Everything after `fetch` is ours and has no provider in it: attribution, spam and virus checks, storage, the conversation,
  credits. A contract test runs every adapter and the fake through the same cases.
- A reply address is `r+<token>@<reply domain>`. The token is 128 random bits stored with the org, Space and recipient. A
  message is attributed only when exactly one token matches. An unknown token creates nothing in any org.
- The reply domain is the customer's own reply subdomain when receiving is verified for it, and our shared inbound domain
  otherwise. The receiving provider is chosen per reply domain and can differ from the sending provider.
- Forwarded mail is not supported: a forward breaks SPF and often DKIM, so its sender cannot be trusted.
- An accepted reply costs credits, set by staff. A reply is stored even when the org has none left.

## Consequences
- A new company that can receive is one adapter and a DNS guide. Nothing after `fetch` changes.
- Customers add one DNS record on a subdomain to receive on their own domain; without it replies still work on ours.
- Receiving can send an org's balance below zero. Staff see it in the existing credit screens.
- A partner who replies to the From address, not Reply-To, reaches the customer's own mailbox.
- We store partner mail, so it falls under the same retention and deletion rules as other messages.

## Alternatives considered
- **Our own SMTP receiver:** no provider lock-in, but we would run, secure and patch a mail server. Rejected for now.
- **Provider-specific receiving code:** quickest for Resend, and the lock-in ADR 0036 removed would return.
- **Support forwarding:** lets a customer keep their mailbox, but authenticity cannot be established. Rejected.
- **Hold a reply until credits are topped up:** protects the balance but can lose a partner's message. Rejected.
