---
stage: intent
status: accepted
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
- A partner's email reply to a customer's domain arrives through SES and becomes a conversation, as it does with Resend today
  (DEV-178, ADR 0037): the same attribution, scanning and limits, whichever company delivered it.
- A bounce or complaint reported by SES blocks the address in the same way as one from Resend, and the same delivery screens show it.
- One customer's bounces and complaints can never lower another customer's ability to send; a customer whose reputation falls
  can be paused alone, and staff can see it.
- A customer cannot tell which company sends. A message from a domain uses the company that holds that domain; other mail uses
  the active provider.
- Setup of the SES account (production access, region, permissions, receiving) is written down in `deploy/` so it can be done without help,
  and a wrong or missing setting shows a plain message rather than failing silently.
- One shared contract test suite passes for the SES adapter, as it does for the others, with no live AWS call in any test.

## Affected users and systems
- Users: the owner and staff (choose SES, set it up in AWS), customers' org admins (add and verify a domain), operators (send;
  see bounces), partners (receive mail from the customer's domain).
- Systems:
  - api: a new SES adapter in `services/email-providers/` (send, domain register/read/verify/remove, bounce and complaint
    parsing, and the receiving part: a notice that mail arrived, fetch of the stored message, its attachments), the registry, the webhook route for events, the domain routes and services (provider-neutral already, to be checked).
  - worker: its own copy of the adapter and registry (the two are kept in step by shared test cases) so scheduled sends can use SES.
  - admin: the Email providers setting lists SES as a choice.
  - web: probably nothing; the domain screens already speak plain language and take records from the provider.
  - database: probably nothing (a domain already records its provider and the provider's id); to be confirmed in the spec.
  - env and AWS: new variables in each app's `.env.example` (region, the names of the AWS pieces, and an access key only as a
    fallback); the AWS side (verified sending, production access, an event destination for bounces and complaints, receiving
    rules that store mail in S3 and announce it) is described in `deploy/`. The apps run as Docker images on an AWS instance, so
    they use the instance's own AWS role.
  - docs: `CLAUDE.md` email row, `SAAS_PRD.md` email sections, the `deploy/` notes.
- Governing ADRs: 0036 (provider interface; this unit carries it out and needs no change to it), 0017 (layers), 0037 (receiving
  is a provider part; this unit adds SES's). Deploy docs and `CLAUDE.md` still say Railway; the deployment is Docker images on an
  AWS instance, so those lines are corrected here.

## Constraints
- Nothing outside the adapter folders imports the AWS library, calls an AWS address or names SES; the existing test enforces it.
- Everything kept is stored in Cloudflare R2. SES can deliver received mail only to Amazon S3 (or small notices to SNS), so S3 is a
  short-lived landing place: the api copies each message to R2, scans it there, and deletes it from S3; a bucket rule removes any
  leftover after a few days. Nothing permanent lives in S3.
- AWS access is by the instance's role where possible; secrets only from environment variables; tests never call AWS; every new variable is in `.env.example`.
- An event from AWS is verified (AWS's signature on the notice) before it blocks an address, and one organisation's event can never
  block another's address (the same rule as Resend's).
- Plain language everywhere a customer sees it; no mention of SES, DKIM or SNS in the customer's main flow.
- A new SES account starts with limits (it may only send to verified addresses and to a small daily volume until AWS grants
  production access). The unit must say so and not claim sending works at scale before that is granted.
- Release rule: api, worker and admin together. No release or deploy without the owner's approval.

## Open questions
Answered by the owner on 2026-12-28:
- AWS is available but SES is not set up. The unit includes writing the setup steps; production access must be requested early
  because AWS can take days, and until then sending is limited to verified addresses.
- Replies received through SES are in this unit.
- Deployment is Docker images on an AWS instance, not Railway. Access by the instance role is the default; a key is a fallback.
- No customer brings their own SES key.
- Sending reputation is kept apart for each customer, so one customer's bad list can be paused without stopping the others.
  SES offers tenants for this; the spec confirms the current feature and its limits.
- AWS region (decided 2026-12-28: `us-east-1`, no data-residency need was raised). AWS's price list (2026-12-18) shows the same SES prices in every region ($0.10 per 1,000 sent, $0.12 per GB of
      attachments, $0.09 per 1,000 received chunks, $0.005 per tenant a month), so cost does not decide it. Proposed: US East
      (N. Virginia, `us-east-1`), which supports receiving. A region in the EU or elsewhere is chosen instead if customers need their
      data kept there. Production access is requested in the chosen region.

## Acceptance
- With SES made the active provider, a test domain is registered, verified and used to send a designed email with an attachment
  to a verified address in the AWS sandbox, and the email arrives intact.
- A reply sent to the customer's domain arrives as a conversation, scanned and attributed as a Resend reply is.
- A simulated bounce and a simulated complaint from AWS block the address and show in delivery tracking.
- Switching the active provider back to Resend changes nothing for domains already on Resend.
