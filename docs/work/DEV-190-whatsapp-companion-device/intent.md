---
stage: intent
status: draft
author: claude
created: 2027-01-01
branch: feat/dev-190-whatsapp-companion-device
adr: none
implements: []
external_refs: ["#904", "DEV-189", "SAAS_PRD.md §5.5"]
---

# Intent: Connect WhatsApp by linking a phone as a companion device

## Problem

The only way to send WhatsApp messages today is the official WhatsApp Business Platform. It needs a Meta business
account, an approved template for anyone who has not written in the last 24 hours, and (for real volume) business
verification. Many operators cannot or will not do that setup, so they have no WhatsApp at all.

WhatsApp also lets a person link extra devices to their own account by scanning a QR code ("Linked devices"). Open
source libraries use the same mechanism to send and receive as that account without the official platform.

The owner has decided to offer both methods and let the operator choose. WhatsApp's own pages say unofficial clients
and automated bulk sending break its rules, that accounts doing it get restricted or banned, and that it may take
legal action against people who assist. So the companion-device method must ship with guardrails and must not be
presented as equivalent to the official route.

## Proposed outcome

- When an operator adds WhatsApp they choose between two methods, described in plain words:
  "Official WhatsApp Business" and "Link my phone". The second carries a clear risk notice.
- "Link my phone": the operator scans a QR code in ChannelOps with WhatsApp on the phone. The number then appears as a
  WhatsApp connection and can be used as a channel like any other.
- An announcement sent to that connection goes through the same pipeline as every other platform: the env gate,
  credits, the delivery log with a plain-English reason when a send fails, and a skip when the connection is
  disconnected.
- A reply to a sent announcement arrives in Conversations.
- Guardrails hold without the operator doing anything:
  - the operator must accept the risk notice, and who accepted it and when is recorded;
  - sends are paced and capped per connection per day;
  - the connection pauses itself when WhatsApp logs the device out or shows signs of restriction, and shows
    Disconnected with a one-tap way to link again;
  - a platform setting, managed by staff in the admin app, switches the method off for everyone or for one
    organisation, and switching it off stops the sends;
  - the session secrets are encrypted at rest and deleted when the connection is removed.
- Method 1, the official route, keeps working as DEV-189 defines it. Neither method changes the other.

## Affected users and systems

- Users: operator and org admin who connect a number and send; partners who receive and reply; the owner and staff
  who switch the method on or off.
- Systems: worker (a long-running process that holds one WhatsApp session per linked number, in the way the Discord
  Gateway does, ADR 0042), api (connect and pair routes, status, the send and reply paths), web (the method choice, the
  QR screen, the risk notice, the status), admin (the platform switch and a view of linked numbers), new tables
  (linked sessions, the recorded risk acceptance, a daily send count), new env vars in each app's `.env.example`,
  `deploy/` (one more process or a setting on an existing one), `SAAS_PRD.md` §5.5 and §8.
- Governing ADRs: 0042 (a long-running process for a live connection), 0017 (tenant scope), 0020 and 0021 (credits and
  seats), 0029 (no feature is held back by plan). The spec decides whether a new ADR is needed; a new runtime
  dependency and a new kind of stored credential probably need one.

## Constraints

- The locked stack and the repository layers hold. The send goes through the existing dispatcher, not around it.
- Plain language in the UI. The risk notice says in ordinary words that WhatsApp can ban the number and that this is
  against WhatsApp's rules. It does not bury this.
- Only one live session per number: two worker copies must never hold the same session.
- Secrets never appear in logs or responses. The session stored for a number is as sensitive as a password.
- No live WhatsApp calls in tests.
- The library chosen must have a licence compatible with this product. The spec names it and its version.
- Anything that sends on its own schedule (reminders) obeys the same caps as an announcement.
- api, worker, web and admin are released together.

## Open questions

- [ ] Has the owner taken legal advice on offering a method WhatsApp's terms forbid? Owner: owner. The assistant's
  recommendation, given in chat, was not to ship it in the hosted product. The owner chose to build it, so the spec
  treats the guardrails above as the minimum.
- [ ] Hosted and self-run, or self-run only? Shipping it only in a copy the customer runs themselves moves who
  operates the forbidden activity. The guardrails above apply in both. Owner: owner.
- [ ] Which library, and who maintains it? Unofficial libraries can break when WhatsApp changes its protocol. Owner:
  spec, with the licence and release history cited.
- [ ] Groups. A linked phone can reach WhatsApp groups, which the official route cannot. Are groups in this unit or
  a later one? Owner: owner.
- [ ] What are the daily cap and the pacing? They depend on what WhatsApp tolerates and cannot be verified here.
  Owner: owner, from advice or testing on a spare number.
- [ ] What does a send cost in credits, and is it the same as the official route? Owner: owner.
- [ ] Should a recipient have to have written to the number first? This lowers the ban risk and matches the
  official route's 24-hour rule. Owner: owner.
- [ ] How many numbers can one worker hold before it needs another process? Owner: spec.

## Acceptance

- On a spare test number, an operator links the phone by QR code, sends an announcement to a test recipient, and the
  recipient's reply appears in Conversations.
- Logging the device out from the phone turns the connection to Disconnected, later sends show as skipped with a plain
  reason, and linking again restores it.
- A staff member switches the method off in the admin app and no send goes through it.
- The risk acceptance is recorded with the person and the time, and no secret appears in a log or an API answer.
