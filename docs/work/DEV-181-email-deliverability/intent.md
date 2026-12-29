---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-29
branch: feat/dev-181-email-deliverability
adr: ../../adr/0041-email-sending-limits-pause-and-consent.md
implements: [0036, 0039]
external_refs: ['#769', 'DEV-181', '#764', '#765', '#767']
---

# Intent: Protect email deliverability

## Problem
Email reaches partners only if mailbox providers (Gmail, Yahoo, Microsoft) trust the sending domains. Today a customer can send an
announcement to a large list from a new domain with no ramp-up, no DMARC record, repeated soft bounces still being sent to, and
nobody watching bounce or complaint rates until SES pauses sending. A paused tenant, or a blacklisted domain, stops the customer's
announcements, which is the product. Operators and the owner feel it; partners miss messages.

## Proposed outcome
- A customer is guided to a domain that mailbox providers trust: SPF and DKIM alignment, the return-address records, and a DMARC
  record are shown and checked, and a send from a domain that is not ready says so in plain words.
- Addresses that keep failing stop receiving mail: repeated soft bounces suppress an address; a repeated event counts once (#764);
  every email we send, including conversation replies and platform mail, has its bounces and complaints tracked (#765).
- Sending ramps up: a new domain's daily volume starts small and grows, and a send over the limit is spread over time or held with a
  plain message, per organisation.
- Staff see bounce and complaint rates per organisation and per domain, and are alerted before a limit is reached (providers ask for
  complaints under 0.3%, and under 0.1% is better). A tenant at risk can be paused by staff from the admin app.
- Unsubscribe works as providers require (one-click, honoured at once), and adding partner contacts states consent.
- A reply that fails DMARC under a sender policy of `p=none` is kept and flagged, not dropped (#767).

## Affected users and systems
- Users: operators and org admins (domain setup, send limits, plain messages), staff (rates, alerts, pause), partners (fewer unwanted or missed emails).
- Systems: api (email domains, events, suppression, send checks, SES adapter), worker (email sender, throttling), admin (rates, alerts,
  pause), web (domain setup screens, consent wording); tables for suppression, bounces and sending limits; `deploy/ses/`; `SAAS_PRD.md`
  email sections. Items that are the owner's steps in AWS and DNS (production access, DNS records, Postmaster Tools) are written up, not coded.
- Governing ADRs: 0036 (provider interface), 0037 (receiving), 0039 and 0040 (SES), 0017 (layers), 0028 (Space rows).

## Constraints
- Plain language in the UI; no jargon. Tenant isolation: one organisation's rates and limits never reach another's.
- New settings go in each app's `.env.example`; thresholds and limits are staff-set in the admin app (audited), not in code, as with pricing.
- Works for Resend and SES through the provider interface; provider-specific parts stay in adapters.
- Several PRs; each has tests. No change to what a customer's recipients are sent without the customer's action.

## Open questions
All accepted by the owner on 2026-12-29 with the proposals as written. Every number is a staff setting in the admin app (audited), seeded by migration; the figures are starting values.
- [x] Soft bounce rule: suppress after how many soft bounces in how many days? Proposal: 3 in 7 days. Owner: owner
- [x] Starting daily volume and growth for a new domain? Proposal: 200 a day, doubling each day with no trouble, up to the account limit. Owner: owner
- [x] Alert thresholds? Proposal: warn at 2% bounce or 0.1% complaints, pause at 5% bounce or 0.3% complaints, over the last 1,000 sends. Owner: owner
- [x] Alert how: admin banner and email to staff, or also Slack? Decided: admin banner and email to staff (owner accepted the intent without naming Slack). Owner: owner
- [x] Should a customer be able to override a limit, or only staff? Proposal: only staff. Owner: owner
- [x] Consent: a tick box when importing or adding contacts, stored with who and when? Owner: owner
- [x] Is this one unit with about five PRs (domain readiness, suppression and events, volume limits, monitoring and alerts, unsubscribe and consent)? Owner: owner

## Acceptance
- Each outcome above is true and tested; the new settings are in the admin app; the guide in `deploy/ses/` says what remains for the owner to do in AWS, DNS and Postmaster Tools.
- On a test organisation: a domain without DMARC is flagged; three soft bounces suppress an address; a send over the daily limit is spread or held; the admin app shows the rates.
