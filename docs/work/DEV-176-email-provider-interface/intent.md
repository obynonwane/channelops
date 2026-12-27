---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-27
branch: feat/dev-176-email-provider-interface
adr: ../../adr/0036-email-goes-through-a-provider-interface.md
implements: []
external_refs: ['#734', 'DEV-176']
---

# Intent: Email goes through a provider interface, so we can switch provider

## Problem
ChannelOps sends and tracks email through Resend only, and the code names Resend in many places: how a customer's domain is
registered and verified, the DNS records we show, the bounce webhook, a customer's own key, and two database columns. Resend
limits how many domains one team can have (1,000 on its Scale plan, then paid blocks of 100), and a platform that sends for
thousands of customer domains will reach that. Amazon SES allows far more domains at a lower price but needs more work from us
(bounce handling, per-customer reputation, a sandbox approval). Today, changing provider means a rewrite. The owner wants to
change provider when it makes sense, without customers noticing.

## Proposed outcome
- Email sending, domain handling and delivery events each go through one provider interface. A provider is an adapter. Nothing
  outside the adapters names a provider.
- The active provider is a setting that staff change, not a code change. Resend stays as the first adapter and keeps working
  exactly as now; a second adapter (Amazon SES is the candidate) can be added without touching sending, domain screens or
  delivery tracking.
- A customer's domain records which provider holds it, so domains registered with one provider keep sending through it while new
  domains go to the new one. Moving a domain between providers is possible and does not need the customer to change anything
  that the DNS does not already require.
- Bounces and complaints from any provider arrive as the same internal events, so the block list and delivery tracking work the
  same for every provider.
- A customer who brings their own key still works.
- Operators see no change in the app, except that the DNS records shown match the provider that holds the domain.

## Affected users and systems
- Users: operators (sending, domain screens), org admins (adding and verifying domains), staff (choosing the provider), the owner.
- Systems:
  - api: `routes/email-domains.ts`, `routes/connectors/email.ts`, `routes/resend-webhook.ts`, `routes/byok.ts`, `services/mailer.ts`,
    `repositories/orgs.ts`, `db/schema.ts` (`org_email_domains.resend_domain_id`, `orgs.email_domain_resend_id`), and the 29 files
    that import the mailer.
  - worker: `services/mailer.ts`, `senders/email.ts` (an organisation's own key).
  - admin: a setting for the active provider, and the audit of changing it.
  - web: the Email domains and key screens (wording and the DNS records shown); probably small.
  - env: `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_PROVIDER`, and the new provider's credentials, in each app's `.env.example`.
  - docs: `CLAUDE.md` (the locked stack names Resend), `SAAS_PRD.md`, `deploy/` notes.
- Governing ADRs: 0021 (the payment provider interface, the pattern to follow), 0017 (layers), the locked stack row for email in
  `CLAUDE.md` (changing it needs an ADR), and the migration rules.

## Constraints
- Apps stay self-contained: each app has its own copy of the interface and adapters, kept in step by shared test cases, as with
  the mailer today. No imports across app folders.
- Every schema change is a migration with a working DOWN, additive first. A domain's provider and provider id must replay on an
  empty database, and existing Resend rows must be backfilled with provider `resend`.
- Nothing goes down and no customer re-verifies a domain just because a new provider is added. Switching the active provider
  affects new domains at once.
- Secrets stay in environment variables. A provider's own limits and quirks (sandbox, rate limits, tenant features) stay inside
  its adapter, not in the interface.
- Plain language in the UI. Provider names do not appear where a customer does not need them.
- Every adapter passes one contract test suite against a fake provider, and tests never call a live provider.
- Released with api, worker, web and admin together if the contract between them changes.
- Cost: the unit adds code and a second provider to run; the owner accepts that for the freedom to switch.

## Open questions
- [ ] Is Amazon SES the second adapter built in this unit, or only the interface plus a fake provider, with SES as the next unit? Owner: owner.
- [ ] Is the provider chosen for the whole platform, or can an organisation pick its own (for example one that brings its own key)? Owner: owner.
- [ ] How are bounces and complaints from SES brought in (SNS notifications or event publishing), and who runs that infrastructure? Owner: owner and spec.
- [ ] Does SES's per-customer tenant feature belong in the interface (each organisation's reputation kept apart) or stay inside the adapter? Owner: spec.
- [ ] When a domain moves between providers, do we keep it live on both until the new one is verified? Owner: spec.
- [ ] Sending through SMTP and Mailtrap exist for local use. Do they become adapters of the same interface, or stay as they are? Owner: spec.
- [ ] How far do we go for provider-specific features we do not use today (suppression lists, templates, link tracking)? The default is not at all. Owner: owner.

## Acceptance
- With a fake second provider in tests, a domain is added, verified and sent from through each provider, and a bounce from each
  becomes the same internal event.
- Switching the active provider changes where new domains go and nothing else; existing Resend domains keep sending, and the
  app behaves as before.
- No file outside the adapters names a provider, enforced by a lint or test.
