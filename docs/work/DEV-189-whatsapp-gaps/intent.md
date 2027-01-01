---
stage: intent
status: accepted
author: claude
created: 2027-01-01
amended: 2027-01-01 (owner chose the recommended answers to the four open questions)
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

- A send to a recipient outside the 24-hour window goes out as an approved notification template, with the right
  credentials, and a failure from Meta shows on the delivery as a plain-English reason. The full text is sent when
  the partner replies and the window opens.
- An operator enters the WhatsApp Business Account ID when connecting a number, can submit a template from
  ChannelOps, and sees it move from pending to approved or rejected.
- Delivery and read statuses from Meta update the delivery.
- Connecting a number does not pause the trial, and organisations already paused for this reason have their trial
  clock restored.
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

## Decisions taken with the owner

The owner chose to go with the assistant's recommendations on each question:

- **Whose Meta setup.** Customers keep bringing their own Meta credentials. Becoming the provider described in
  `SAAS_PRD.md` §5.5 is a separate, later unit. Meta's coexistence feature (keeping the WhatsApp Business app on the
  phone while the Cloud API runs on the same number) is not part of this unit either.
- **Business verification.** It is not a gate. Per Meta's documentation a new business portfolio can message 250
  unique recipients per 24 hours outside the customer service window, and verification is one route to a higher limit
  and to more templates (250 unverified against 6,000 verified). A customer can connect without it, and the product
  says so in plain words with a way to learn how to verify. Edge cases such as display-name approval were not
  confirmed.
- **Template shape.** A whole announcement does not go into one template variable. Meta's rules say variables are
  numbered in order, a template cannot start or end with a variable, and variables containing `#`, `$` or `%` are
  rejected. The rule for line breaks was not found. So the template is a short notification with the sender and a
  cleaned one-line title, for example "New announcement from {{1}}: {{2}}. Reply to read it". When the partner replies
  the 24-hour window opens and the full text is sent. The spec confirms the rules, and the template is tried on Meta's
  free test number before it is relied on.
- **Trial clock.** Connecting a WhatsApp number no longer pauses the trial. Today it sets the trial end to the year
  9999 and nothing resumes it. Organisations already paused for this reason get their trial clock restored, and the
  spec checks how many there are before a migration is written.

## Open questions

- [ ] Does Meta accept a line break inside a variable or the body of a template? Owner: spec, by trying it on the test
  number.
- [ ] How many organisations are paused today with the reason `whatsapp_approval_pending`, and what should their
  trial end be? Owner: spec, from a read-only count.
- [ ] Which announcement should be sent when a partner replies while several are waiting? Owner: spec, proposing the
  newest first.

## Acceptance

- With a Meta test number and a test recipient, an announcement reaches someone who has not written first, using an
  approved template, and the delivery shows Sent and then Delivered.
- A template submitted in ChannelOps appears in Meta and its approval status comes back without a manual step.
- A partner who has not written first gets the notification template, and after they reply receives the full text.
- Connecting a number leaves the trial end date unchanged.
- The owner can follow the written setup steps from an empty Meta app to a first delivery.
