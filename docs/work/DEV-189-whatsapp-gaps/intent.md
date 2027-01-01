---
stage: intent
status: draft
author: claude
created: 2027-01-01
branch: feat/dev-189-whatsapp-gaps
adr: none
implements: []
external_refs: ["#903", "SAAS_PRD.md §5.5"]
---

# Intent: Make WhatsApp sending work end to end

## Problem

A review of the WhatsApp connector found that only a plain text message to someone who wrote to the number in the
last 24 hours can work today. A partner who has not written first takes the template path, and that path is broken:

- The template send and the attachment send use the encrypted token as the Bearer token. Only the plain text send
  decrypts it.
- The WhatsApp Business Account ID is never collected or stored. Templates are therefore saved locally as pending and
  never submitted to Meta, and the status sync answers with an error that points to a screen that does not exist.
- The webhook ignores delivery and read statuses, so an operator cannot see whether a message arrived.
- Connecting a number pauses the trial clock and no code resumes it.
- The health check only tests that a token exists, and the Graph API version is fixed at v19.0.

The owner and any operator who connects a WhatsApp number feel this: announcements to partners fail or look sent when
they are not.

## Proposed outcome

- A send to a recipient outside the 24-hour window goes out as an approved template, with the right credentials, and a
  failure from Meta shows on the delivery as a plain-English reason.
- An operator enters the WhatsApp Business Account ID when connecting a number, can submit a template from
  ChannelOps, and sees it move from pending to approved or rejected.
- Delivery and read statuses from Meta update the delivery.
- Connecting a number does not stop the trial clock for good.
- The health check asks Meta whether the token and number still work, and the Graph API version is one setting.
- The setup steps for the platform and for a customer are written down in `deploy/` or the PRD, and match what the code does.

## Affected users and systems

- Users: operator and org admin who connect a number and send announcements; the owner who sets up the Meta app.
- Systems: api (`routes/connectors/whatsapp.ts`, `routes/whatsapp-templates.ts`, `services/whatsapp-connector.ts`,
  `lib/trial-pause.ts`), worker (`processors/channel-dispatch.ts`, `senders/whatsapp.ts`,
  `processors/channel-health.ts`), web (`settings/integrations/whatsapp-connect-form.tsx` and the template screen),
  possibly a migration if the account ID needs its own column, `api/.env.example`, `worker/.env.example`, `deploy/`
  docs, `SAAS_PRD.md` §5.5.
- Governing ADRs: to be listed in the spec (credits per send, ADR 0020 and 0021, and the tenant-scope rules in 0017).

## Constraints

- The locked stack and the repository layers hold: routes handle HTTP, services hold logic, repositories hold queries.
- Secrets stay encrypted at rest and never reach logs.
- Plain language in the UI: "template" and "24-hour window" need a plain explanation or a different word.
- No live Meta calls in tests: `vi.stubGlobal('fetch', ...)`.
- A change to the connect form or the webhook is released with api, worker and web together.
- Whatever Meta's current docs say wins over this intent. The spec must cite them for the API version, the template
  variable rules and which permissions a token needs.

## Open questions

- [ ] Should customers keep bringing their own Meta credentials (today's model), or should ChannelOps become the
  provider as `SAAS_PRD.md` §5.5 describes, so customers need no Meta setup? This intent assumes today's model. The
  provider model is a separate, much larger unit with its own spec. Owner: owner.
- [ ] Is business verification required before a customer can send outside the test number? Owner: owner, from Meta.
- [ ] What should a template look like so a whole announcement fits it? Meta templates have fixed text around
  variables, and variables have format limits. Owner: spec, from Meta's docs.
- [ ] Does the trial clock still need to pause while Meta approval is pending, and if so what resumes it? Owner: owner.

## Acceptance

- With a Meta test number and a test recipient, an announcement reaches someone who has not written first, using an
  approved template, and the delivery shows Sent and then Delivered.
- A template submitted in ChannelOps appears in Meta and its approval status comes back without a manual step.
- The owner can follow the written setup steps from an empty Meta app to a first delivery.
