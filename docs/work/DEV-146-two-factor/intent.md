---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-22
branch: feat/dev-146-two-factor
adr: none
implements: []
external_refs: ['#482', 'DEV-146']
---

# Intent: Two-factor sign-in that works

## Problem
The Security page offers two-factor authentication, a switch "MFA is required for all members" and backup codes, but none of it works. Nobody can turn two-factor on, because no page starts the setup. The org switch is saved but nothing reads it, so it enforces nothing. Backup codes always answer "Enable two-factor authentication before generating backup codes". Org Owners who turn the switch on believe their members are protected when they are not.

## Proposed outcome
- Any member can turn on two-factor for their own account: scan a code with an authenticator app, type the first code to confirm, and see their backup codes once.
- Signing in with email and password then asks for a code, and a backup code works once if the device is lost.
- When an Org Owner or Org Admin switches on "required for all members", a member without two-factor is taken to the setup page after signing in and cannot reach the rest of the app until it is done.
- The page wording says exactly what is and is not covered (email and password sign-ins; sign-ins through Google or a company identity provider follow that provider's own rules).

## Affected users and systems
- Users: every member (setup and sign-in), Org Owner and Org Admin (the switch), the owner (support when someone is locked out).
- Systems: api (`api/src/auth.ts` two-factor plugin, `routes/security.ts`, a sign-in rule that reads `orgs.mfa_required`), web (a setup page, the sign-in code page `(auth)/security/mfa`, `settings/security`), `SAAS_PRD.md` MFA sections, tests for each.
- Governing ADRs: 0017 (layering), 0029 (no plan gates: two-factor is open to every customer).

## Constraints
- Better Auth stays (locked stack); use its two-factor plugin, not a new provider.
- Plain language in the UI: say "two-factor", "authenticator app", "backup codes"; no "TOTP" or "MFA".
- Secrets and setup keys never reach logs.
- A new column or setting needs a migration with UP and DOWN (next free number is 0106).
- API and web are released together.

## Open questions
- [x] When the switch is turned on, do people already signed in get a grace period (for example 7 days) or are they stopped at their next sign-in? Owner: owner. Accepted as drafted.
- [x] Does the requirement apply to Org Owners and Org Admins too? Proposal: yes, everyone. Owner: owner. Accepted as drafted.
- [x] If someone loses their device and has no backup codes, who resets them? Proposal: an Org Owner or Org Admin can reset another member's two-factor from the Team page, and it is recorded in the audit log. Owner: owner. Accepted as drafted.
- [x] Authenticator app only, or also email or SMS codes? Proposal: authenticator app and backup codes only. Owner: owner. Accepted as drafted.
- [x] Should people be able to turn two-factor on for themselves when the org does not require it? Proposal: yes. Owner: owner. Accepted as drafted.

## Acceptance
- A new member can set up two-factor, sign out, and sign in again with a code.
- With the org switch on, a member without two-factor cannot reach any page except setup after signing in.
- Backup codes are shown once and each works once.
