# 0043. WhatsApp linked-phone sessions run as their own small process, behind one engine interface and staff-set limits

- Status: Proposed
- Date: 2027-01-01
- Issue: #904

## Context
The official WhatsApp Business Platform needs a Meta business account, approved templates outside a 24-hour window and, at volume,
business verification. Many operators cannot do that setup. WhatsApp also lets a person link a device to their own account with a QR
code or a pairing code, and open-source libraries use that to send as the account. WhatsApp's pages say unofficial clients and
automated bulk sending break its rules and can get the number banned. The owner chose to offer the method beside the official route,
off by default, with guardrails. A live session is a long-lived WebSocket that must be held by exactly one process, keep its
encryption keys, and reconnect after a drop. Our worker only runs short queue jobs and is restarted on every deploy.

## Decision
- A new small process, `whatsapp-linked`, runs from the worker image with its own entry point and its own container, in the way
  `discord-gateway` does (ADR 0042). It holds one session per linked number and runs the queue worker that sends.
- The WhatsApp library is `@whiskeysockets/baileys` (MIT, free), pinned to one exact version, installed in the worker image only,
  with no browser. It is used only through one internal interface, `LinkedWhatsAppEngine`, with one implementation. A lint rule stops
  any other file importing it, so the library can be replaced by writing one new implementation.
- Every new package is free and open source, and so is everything it pulls in. No paid edition of a package is used.
- One session per number across worker copies is kept with a Redis lease. Sends for a number run one at a time under a Redis lock.
  Redis also holds the burst window, the daily counter and the circuit breaker, all keyed by organisation and linked number.
- The encrypted session is kept in PostgreSQL (source of truth) and cached in Redis, both with the existing `encryptSecret`
  (AES-256-GCM). A session key has no expiry.
- The pacing, caps, warm-up, quiet hours, breaker settings, inactivity reminder and the on or off switch are staff settings in
  `system_settings`, audited and seeded by migration, with per-organisation overrides (as ADR 0041 does for email). The method is off
  unless a deploy switch and a staff setting for the organisation are both on.
- The list of test targets allowed outside production is an environment variable, not a screen.
- A send goes through the existing dispatcher, which hands it to the process. A send that cannot go now is `held` and released later.

## Consequences
- One more container to run and watch, and memory that grows with the number of linked numbers.
- A bug in the library, or a change by WhatsApp, can stop every linked number at once. Staff have the switch and the UI shows a plain
  state.
- WhatsApp may ban a customer's number. It could also act against ChannelOps' own accounts, including the official route. This
  decision does not remove that risk and the owner accepted it.
- Limits change without a release, because staff own them.
- A deploy drops each socket for a few seconds and the sessions reconnect on their own.
- A new kind of stored credential (a full WhatsApp session) needs the same care as a password.

## Alternatives considered
- **A separate WhatsApp service (Evolution API, WAHA):** rejected: its own storage, secrets and deployment, and Evolution API is built
  on Baileys, so it adds a boundary without a different engine.
- **whatsmeow (Go):** rejected: a second runtime and a bridge for a small memory gain.
- **A library that drives a browser (whatsapp-web.js):** rejected: too much memory for each session.
- **Hold the sockets inside the existing worker:** rejected: a deploy or a crash of any job would drop every session, and two copies
  could hold the same number.
- **Limits in code or environment variables:** rejected: they change as the account grows and after any WhatsApp change.
- **Not offering the method:** the assistant's own recommendation for the hosted product. The owner decided otherwise.
