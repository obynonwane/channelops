---
stage: intent
status: accepted
author: claude
created: 2027-01-01
amended: 2027-01-01 (owner added the library boundary, pairing code, event handling and local setup)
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
legal action against people who assist. So this method must ship with guardrails, must be limited to what an operator
owns, and must not be presented as equivalent to the official route.

## Proposed outcome

- When an operator adds WhatsApp they choose between "Official WhatsApp Business" and "Link my phone". The second
  carries a plain risk notice, and who accepted it and when is recorded.
- "Link my phone": the operator scans a QR code in ChannelOps, or enters a pairing code on the phone when scanning
  is not possible. The linked number then offers its groups, community announcement groups and channels as targets,
  like any other platform's channels.
- A linked number is always in one plain state: waiting for the scan or code, connected, needs linking again, or
  logged out. The operator sees the state in words, and every part of the product reads the same state.
- Targets are only those the linked account owns or administers, or is explicitly allowed to post in. Other
  chats are not offered. ChannelOps never sends a first message to an individual, and never adds or removes group
  members.
- The WhatsApp library sits behind one internal interface: start a session, give the QR or pairing code, report the
  state, list the targets with whether the account may post in each, send, and hand incoming events on. The rest of the
  product calls only that interface, so the library can be replaced without touching the dispatcher, the web app or
  the admin app.
- A send can carry text, the existing attachment behaviour, and a reply to an earlier message. A send goes through
  the same pipeline as every other platform: the env gate, credits, the delivery log with a
  plain-English reason when it fails, and the existing rule that a disconnected connection is skipped or held.
- The link survives restarts of the worker and a loss of Redis without a new QR scan. Session secrets are encrypted
  at rest, are never given a time limit while valid, and are deleted when the connection is removed or WhatsApp logs
  the device out.
- A dropped network reconnects by itself with growing waits. When WhatsApp logs the device out, the connection shows
  "Link again", its queued sends are held rather than lost, admins are told, and a new scan releases them.
- The operator is reminded to open WhatsApp on the phone when no activity has been seen for 10 days, because WhatsApp
  unlinks a companion device after a long stretch of phone inactivity. (The 14-day figure comes from the owner's
  brief and is not verified.)
- Sending is slow and gentle by design, per linked number:
  - one send at a time, across every worker copy;
  - a random pause between sends;
  - a rolling cool-down after a burst of sends, a daily cap, and a lower cap for a new link while it warms up;
  - no sends in quiet hours in the organisation's time zone, unless the operator marks a message urgent.
- A circuit breaker stops sending for a number after repeated errors or a rate-limit answer from WhatsApp, alerts
  the admins, and after a wait tries one test send before resuming.
- A message can use the existing per-target variables (for example the target's name and the date), and the composer
  warns about public link shorteners.
- Events arriving from the linked account (new messages, receipts, logout) are turned into one normal shape and
  handed to the queue. This unit uses them for the state, the activity time and the reminder. What is stored from
  messages or shown to operators is a separate decision (see the open questions).
- Outside production, a send is refused unless the target is on a list of allowed test targets, so a development copy
  can never post to a real group. A documented local setup lets a developer link a spare number and run the whole
  method on their machine against only those targets.
- Staff control the safety settings in the admin app, and operators cannot raise them (see "Who controls what").
- The official route keeps working as DEV-189 defines it. Neither method changes the other.

## Who controls what

The settings that protect the platform's standing with WhatsApp belong to staff, not to operators, and not to code.
Each change by staff is audited and takes effect without a deploy.

- **Staff only, in the admin app (`super_admin` and staff roles as the admin app already defines them):**
  - the switch for the method: on or off for everyone, or for one organisation;
  - the default daily cap, the warm-up length and its lower cap, the burst size and cool-down, the pause between
    sends, and the default quiet hours;
  - the circuit breaker's error threshold, wait and test-send rule;
  - the inactivity reminder's day count;
  - a per-organisation override of any of the above, with a reason recorded;
  - a fixed proxy for a linked number, if the owner wants proxies (the address is a secret);
  - a view of every linked number: status, sends today, breaker state, last activity, and a button to pause or
    unlink one.
- **Org admin or operator, in the web app:**
  - link and unlink their own number by QR code;
  - accept the risk notice;
  - choose which of their administered groups and channels are targets;
  - set the organisation's time zone, which decides its quiet hours, and mark a message urgent;
  - see their number's status and today's sends against the cap, read only.
  - They can lower a limit for their own numbers but never raise it above the staff value.
- **Deploy configuration, in environment variables, not in any screen:**
  - the encryption key for stored sessions;
  - the list of allowed test targets, because the rule that keeps a development copy from posting to real groups
    must not be something a person can switch off in a page;
  - whether the session process is switched on in that copy.

## Affected users and systems

- Users: operator and org admin who link a number and send; the people in the groups; the owner and staff who
  switch the method on or off.
- Systems: admin (the switch, the limits, the per-organisation overrides, the proxy, the linked-numbers view and an
  audit entry for every change), worker (a long-running process holding one WhatsApp session per linked number, in the way the Discord
  Gateway does, ADR 0042; the send job; Redis for locks, counters and breaker state through the existing ioredis and
  BullMQ setup), api (connect and pair routes, status, target list, reading the staff limits on every send), web
  (method choice, risk notice, QR screen, status), new tables (encrypted sessions, recorded risk acceptance,
  target permissions, the staff settings and their overrides), Redis key names prefixed by organisation and linked number, new env vars in each app's
  `.env.example` (including the allowed test targets), `deploy/` (another process or a setting), `SAAS_PRD.md` §5.5
  and §8.
- Governing ADRs: 0042 (a long-running process for a live connection), 0017 (tenant scope), 0020 and 0021 (credits
  and seats), 0029 (no feature held back by plan). The spec decides whether a new ADR is needed; a new runtime
  dependency and a new kind of stored credential probably need one.

## Constraints

- No headless browser. A library that runs a browser for each session (whatsapp-web.js, or anything built on
  Puppeteer) is out, because each session would cost far more memory than a multi-tenant worker can afford.
- Every new package is free ($0) under an open-source licence (MIT, Apache-2.0, BSD, ISC or BlueOak), and so is
  everything it pulls in. No paid edition of a package is used (BullMQ's paid group feature, for example). The only
  running cost the method adds is the server memory for the sessions, and a proxy if staff choose to use one.
- The library runs inside our own worker image, in TypeScript, with no second database and no second set of
  secrets. A separate WhatsApp service (Evolution API, WAHA) is not used unless the spec shows a reason.
- The locked stack and the repository layers hold. The send goes through the existing dispatcher, not around it.
- The unit is the linked number, not only the organisation: one organisation can link several numbers, so keys,
  locks, caps and breakers belong to the number.
- Only one live session per number at any time, even with several worker copies.
- Plain language in the UI. The risk notice says in ordinary words that WhatsApp can ban the number and that this is
  against WhatsApp's rules.
- Secrets never appear in logs or responses. A stored session is as sensitive as a password.
- Redis holds coordination state (locks, counters, breaker). The encrypted session is kept in PostgreSQL as well, so
  it survives a Redis failover. The spec decides the exact split.
- No live WhatsApp calls in tests. Lock, cool-down, cap, breaker and relink are tested against a real Redis.
- The library's licence must be compatible with this product. The spec names it and its version.
- Reminders and any other scheduled send obey the same limits as an announcement.
- api, worker, web and admin are released together.

## Open questions

- [ ] Has the owner taken legal advice on offering a method WhatsApp's terms forbid? Owner: owner. The assistant's
  recommendation, given in chat, was not to ship it in the hosted product. The owner chose to build it, so the spec
  treats the guardrails above as the minimum.
- [ ] Hosted and self-run, or self-run only? Owner: owner.
- [ ] Which library? The owner's brief lists four options. Baileys runs in our TypeScript worker and is the candidate (MIT, checked against the npm registry on the day of
  writing; the spec lists every dependency's licence).
  whatsmeow is Go, so it would need a second runtime. Evolution API and WAHA are separate services with their own
  storage and secrets, and Evolution API is itself built on Baileys, so they add a service boundary without a
  different engine. The spec gives the architecture note and confirms the licence, release history and the memory cost
  per session (the brief's 40 to 60 MB figure for Baileys is not verified). Owner: spec.
- [ ] Should incoming messages from linked groups be stored or shown in Conversations, or only used for state and
  activity? Owner: owner.
- [ ] Is the pairing code (entering a code on the phone instead of scanning) needed in the first version? Owner: owner.
- [ ] The starting values for the staff limits. The owner's brief proposes 15 sends in 15 minutes then a 2 to 5
  minute wait, a daily cap of 50 to 100, a 3 to 10 second pause between sends, and quiet hours 00:00 to 06:00. None of
  these can be verified here. They become the defaults staff can change in the admin app. Owner: owner, from testing
  on a spare number.
- [ ] Which staff roles may change these settings, and does a change to a limit need a second person? Owner: owner.
- [ ] Should a "typing" presence be shown before a send and a per-number fixed proxy be supported? Both imitate
  ordinary use and a steady location, but a proxy adds cost and another secret to store. Owner: owner.
- [ ] Do replies in groups belong in Conversations, and who may see them? Owner: owner.
- [ ] Held sends or skipped sends when the link is lost? The rule in #892 skips a disconnected channel; the owner's
  brief holds them and releases them on a new scan. Owner: owner.
- [ ] What does a send cost in credits, and is it the same as the official route? Owner: owner.
- [ ] How many numbers can one worker hold before it needs another process? Owner: spec.
- [ ] Does the queue need a per-number limit of one? BullMQ's group feature may be a paid edition only, so the spec
  checks and otherwise uses a lock or a queue per number. Owner: spec.

## Not taken from the owner's brief

- whatsmeow, Evolution API and WAHA as the first choice, for the reasons in the open question on the library.
- Per-tenant naming of Redis keys by `tenant_id` alone, and the session states `PENDING_QR` and the like as literal
  names. The product uses its own words for states.
- The word "tenant" as the key, because the linked number is the right unit here.
- Sending direct messages and changing group membership, which the brief itself bans.

## Acceptance

- On a spare test number, an operator links the phone by QR code, sees only the groups and channels they administer,
  sends an announcement to a test group, and the post appears there.
- Logging the device out from the phone shows "Link again", holds later sends, alerts the admins, and a new scan
  releases them.
- Two worker copies never send from the same number at once, a burst triggers the cool-down, the daily cap holds,
  and repeated errors open the breaker. Each has a passing test against a real Redis.
- In a development copy, a send to a target not on the allowed list is refused, and the local setup steps work from a
  clean checkout.
- Tests cover each state change of a session, the target list filtering to what the account may post in, a send
  refused outside the test list, and an incoming event turned into the normal shape.
- A staff member changes the daily cap in the admin app and the next send obeys it without a deploy, and the change
  is in the audit log.
- An operator cannot raise a limit above the staff value.
- A staff member switches the method off in the admin app and no send goes through it.
- No secret appears in a log or an API answer.
