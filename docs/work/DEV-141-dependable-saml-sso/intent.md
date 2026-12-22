---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-22
branch: feat/dev-141-dependable-saml-sso
adr: none
implements: ["0020"]
external_refs: ["#471", "SAAS_PRD.md sections 16.6 and the SAML setup screen"]
---

# Intent: Make SAML single sign-on dependable

## Problem
An organisation can set up SAML single sign-on, but nobody has proved it works against a real identity provider. The automated tests fake the provider's reply, so a mismatch with Okta, Microsoft Entra or Google Workspace would only show up when a customer tries it. The setup also has gaps that matter for security and for staying signed in over time:
- A captured sign-in reply can be reused during its short validity window, because a reply is not tied to the request that started it.
- The code takes the first certificate in the provider's metadata. A provider that lists more than one (for example one for signing and one for encryption) can make us trust the wrong one, and a certificate the provider rotates later is never picked up, so sign-in stops working until someone re-saves the setup.
- The setup page has no way to check the connection before turning on "SSO only", so an admin can lock their own team out.
- Signing out of ChannelOps does not sign the person out of the provider.

The people who feel it are the company admin who sets SSO up, and every member who then signs in through it.

## Proposed outcome
- SAML sign-in is proved end to end by an automated test against a real test identity provider (a SAML provider run locally for the test), not a faked reply: the sign-in, the return, the session and the first-time account all work, and a tampered or wrong-certificate reply is refused.
- A sign-in reply can be used once. A repeat of the same reply is refused, and a reply that was not asked for by this ChannelOps (for example one made for another service) is refused.
- ChannelOps picks the signing certificate from the provider's metadata, accepts more than one while the provider rotates, and the admin is told on the setup page when the saved certificate is about to expire or has expired.
- The setup page has a "Test connection" step that sends the admin through the provider and back, and tells them in plain words whether it worked, before they can turn on "SSO only". "SSO only" cannot be turned on until a test has succeeded.
- Signing out of ChannelOps ends the ChannelOps session; whether it also ends the provider session is decided below.
- The setup instructions the page shows are complete and in plain language: what to give the provider (reply address, identifier, email as the person's identifier) and what the provider gives back.

## Affected users and systems
- Users: org owners and admins who set up SSO; every member who signs in with it; staff who answer SSO support questions.
- Systems:
  - api: `routes/saml.ts` (sign-in, return, metadata), `routes/security.ts` (setup, domain proof, SSO only), `repositories/sso-configs.ts`, `services/` for the certificate and metadata handling; a table or column for used replies and for the test result (migration, with a DOWN).
  - web: the SSO setup section of `settings/security/page.tsx` (test step, certificate warning, instructions), the SSO sign-in page.
  - tests and tooling: a local test identity provider used only by the automated test, installed from a locked file, never in a production image.
  - docs: `SAAS_PRD.md` SSO sections (also still carrying old tier wording at 8761 and 9490), `deploy/` notes on the SSO address setting.
- Governing ADRs: 0017 (queries carry `orgId`), 0020 (every plan has every feature), 0029 (seats are the only plan). A new ADR is needed only if the spec changes how sessions are created or adds a dependency to the locked stack.

## Constraints
- Plain language in the UI: no "ACS", "NameID" or "assertion" without saying what they mean in the same line.
- Secrets never in code, logs or the image; the test provider's keys are test keys created for the test.
- A migration needs UP and DOWN, a replay on an empty database, and never a destructive change to existing sign-in data.
- The api and web release together. Lint ceilings and the copy-paste threshold are not raised.
- The automated test must run in CI without network access to any outside provider.
- Nothing is run against the live database or a customer's provider.

## Open questions
- [ ] Do you have an account at a real identity provider (Okta developer, Microsoft Entra, Google Workspace) that I can describe the exact clicks for, and that you will use for a manual check after release? Owner: the owner.
- [ ] Sign-out: is ending the ChannelOps session enough, or must signing out also sign the person out of the identity provider (single logout)? Single logout is more work and many providers do not support it. Owner: the owner.
- [ ] A person created by their first SSO sign-in has no role and no Space until they choose one. Should an organisation be able to set the role new SSO people start with, or is "viewer, then choose a Space" enough? Owner: the owner.
- [ ] Certificate expiry: tell the admin on the setup page only, or also email the org owner a few weeks before? Owner: the owner.
- [ ] Should one organisation be able to have more than one identity provider or email domain? Today it is one of each. Owner: the owner.

## Acceptance
- The automated sign-in test against a real test identity provider passes in CI, and so do the refusals (repeated reply, wrong certificate, unasked reply).
- An admin can press "Test connection", sees a plain pass or fail, and cannot turn on "SSO only" before a pass.
- When the saved certificate is within 30 days of expiring, or has expired, the setup page says so.
- The owner follows the setup instructions at a real provider and signs in.
