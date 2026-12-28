---
stage: intent
status: draft
author: Obinna Johnson
created: 2026-12-28
branch: feat/dev-180-ses-email-provider
adr: none
implements: [0036]
external_refs: ['#761', 'DEV-180']
---

# Intent: Amazon SES as an email provider

## Problem
Resend is the only email company the platform can use to send for a customer's own domain. Resend limits a team to a fixed
number of domains, and a platform that sends for many customers will reach that limit and pay for more blocks. ADR 0036 made
the email company swappable and named Amazon SES as the next one, but no SES adapter exists. Staff cannot choose SES, a customer
domain cannot be set up on it, and nothing reads its bounce and complaint reports. The owner needs SES working.

## Proposed outcome
- Staff can make Amazon SES the active email provider in the admin app. Resend keeps working, and domains already on Resend stay
  there (ADR 0036).
- A customer who adds a sending domain while SES is active gets the DNS records to add, sees the domain become verified in plain
  language, and can then send announcement and platform email from it through SES, with attachments and the designed emails from
  DEV-179 arriving intact.
- A bounce or complaint reported by SES blocks the address in the same way as one from Resend, and the same delivery screens show it.
- A customer cannot tell which company sends. A message from a domain uses the company that holds that domain; other mail uses
  the active provider.
- Setup of the SES account (production access, region, credentials) is written down in `deploy/` so it can be done without help,
  and a wrong or missing setting shows a plain message rather than failing silently.
- One shared contract test suite passes for the SES adapter, as it does for the others, with no live AWS call in any test.

## Affected users and systems
- Users: the owner and staff (choose SES, set it up in AWS), customers' org admins (add and verify a domain), operators (send;
  see bounces), partners (receive mail from the customer's domain).
- Systems:
  - api: a new SES adapter in `services/email-providers/` (send, domain register/read/verify/remove, bounce and complaint
    parsing), the registry, the webhook route for events, the domain routes and services (provider-neutral already, to be checked).
  - worker: its own copy of the adapter and registry (the two are kept in step by shared test cases) so scheduled sends can use SES.
  - admin: the Email providers setting lists SES as a choice.
  - web: probably nothing; the domain screens already speak plain language and take records from the provider.
  - database: probably nothing (a domain already records its provider and the provider's id); to be confirmed in the spec.
  - env and AWS: new variables in each app's `.env.example` (credentials, region, and the secret or address for AWS's event
    notices); the AWS side (verified sending, production access, an event destination for bounces and complaints) is described
    in `deploy/`.
  - docs: `CLAUDE.md` email row, `SAAS_PRD.md` email sections, the `deploy/` notes.
- Governing ADRs: 0036 (provider interface; this unit carries it out and needs no change to it), 0017 (layers), 0037 (receiving
  is a provider part; whether SES receives is an open question below).

## Constraints
- Nothing outside the adapter folders imports the AWS library, calls an AWS address or names SES; the existing test enforces it.
- Secrets only from environment variables; tests never call AWS; every new variable is in `.env.example`.
- An event from AWS is verified (AWS's signature on the notice) before it blocks an address, and one organisation's event can never
  block another's address (the same rule as Resend's).
- Plain language everywhere a customer sees it; no mention of SES, DKIM or SNS in the customer's main flow.
- A new SES account starts with limits (it may only send to verified addresses and to a small daily volume until AWS grants
  production access). The unit must say so and not claim sending works at scale before that is granted.
- Release rule: api, worker and admin together. No release or deploy without the owner's approval.

## Open questions
- [ ] Is there an AWS account with SES set up, in which region, and has production access been requested? Owner: owner
- [ ] Are replies by email (receiving through SES) in this unit, or a second unit after sending works? Proposed: second unit. Owner: owner
- [ ] Credentials: an access key kept in the environment (simplest on Railway), or a role? Proposed: access key. Owner: owner
- [ ] Does a customer ever bring their own SES key, as the interface allows for their own Resend key? Proposed: no. Owner: owner
- [ ] One AWS account for all customers' domains. Does the owner want each customer's sending reputation kept apart (a separate
      sending setup per customer), or is one shared setup enough at the start? Owner: owner

## Acceptance
- With SES made the active provider, a test domain is registered, verified and used to send a designed email with an attachment
  to a verified address in the AWS sandbox, and the email arrives intact.
- A simulated bounce and a simulated complaint from AWS block the address and show in delivery tracking.
- Switching the active provider back to Resend changes nothing for domains already on Resend.
