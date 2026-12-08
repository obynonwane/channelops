---
stage: intent
status: draft
author: Claude (for Obinna Johnson)
created: 2026-12-08
branch: feat/dev-088-sender-hardening
adr: none
implements: []
external_refs: ['#217', 'DEV-088', 'SAAS_PRD.md Telegram and Slack connectors']
---

# Intent: Telegram and Slack senders do not lose or hide a failure

## Problem
A partner can miss an announcement and the operator is told it was sent. A long Telegram message is rejected outright. A broken attachment is dropped without a trace on both platforms. A Telegram rate limit is treated as a plain failure. Message text is escaped inconsistently, so a `<` in a title can break a Telegram message or a stray `*` can break Slack bold. A Slack channel that was archived, or whose token was revoked, keeps looking healthy until a send fails. Operators feel it first, partners second.

## Proposed outcome
- A long Telegram announcement arrives complete and in order.
- If an attachment does not arrive, the operator can see that on the delivery, and the message that did arrive still counts as sent.
- A rate limit is waited out, not reported as a failure.
- Text and titles are safe on each platform.
- A channel that Slack says is gone shows as disconnected, the same way a disconnected connection already does.

## Affected users and systems
- Users: operators (delivery status), partners (receive the message), org admins (channel health).
- Systems: worker (`senders/telegram.ts`, `senders/slack.ts`, `processors/channel-dispatch.ts`, `processors/announcement.ts`), api (`channel_health`, delivery log read paths), possibly a new column or message on the delivery log (decided in the spec). No new env vars expected. `SAAS_PRD.md` sections on delivery tracking and channel health.
- Governing ADRs: 0016 (design principles enforced in CI: function length, complexity ceilings), 0017 (repositories own queries). The code-comments rule in `CLAUDE.md`.

## Constraints
- Lint ceilings (api 108, worker 66) are a ratchet: this work may lower them, never raise them.
- Plain-language error text for anything an operator reads.
- One variant per platform: splitting a long message happens at send time, not by rendering per channel.
- Never put a token or a confirmation token in an error message or log (#179).
- Tests never call a live API; Telegram and Slack are stubbed.

## Open questions
- [ ] How should a partially delivered announcement (text sent, an attachment failed) be shown: a new delivery status, or a note on a sent delivery? Owner: Obinna.
- [ ] Telegram splitting: split on paragraph boundaries and keep the Confirm button on the last part only? Proposed yes. Owner: Obinna.
- [ ] How many times, and for how long, should a Telegram 429 be retried before the delivery fails? Proposed: honour `retry_after` up to 60 seconds, then fail with a clear message. Owner: Obinna.
- [ ] Does the formatter upstream already escape user content for Telegram HTML and Slack mrkdwn, or do the senders have to? To be settled by reading the formatter in the spec.

## Acceptance
- A Telegram message of 10,000 characters is delivered in order, with its Confirm button once.
- A failed attachment shows on the delivery for both platforms.
- Tests for each item above, written failing first; lint ceilings not raised.
