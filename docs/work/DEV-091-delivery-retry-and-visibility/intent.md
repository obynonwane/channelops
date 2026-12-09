---
stage: intent
status: accepted
author: Claude (for Obinna Johnson)
created: 2026-12-08
branch: feat/dev-091-delivery-retry-and-visibility
adr: none
implements: []
external_refs: ['#234', 'DEV-091', 'DEV-090 (#228)', 'SAAS_PRD.md manual retry and delivery tracking']
---

# Intent: Retry failed deliveries, Slack channel health, readable announcement text

## Problem
DEV-090 made the Slack and Telegram screens match the backend, and left three gaps that operators notice first.
- When a delivery fails, the operator can see why but cannot try again. The only retry endpoint is for failed SMS (`POST /api/announcements/:id/retry-sms-failed`).
- The integrations card shows Telegram group health but not Slack channel health, although the backend tracks both in `channel_health`.
- The announcement page shows the message as plain text, so markdown the operator wrote shows as raw symbols.

## Proposed outcome
- On a sent announcement, a failed delivery has a Retry button. It re-sends to that channel only, and the delivery note and status update when it finishes. Members whose role cannot send do not see it.
- The Slack card on the integrations page lists its channels with Connected or Disconnected, the same as Telegram.
- The announcement page shows the message with its formatting (bold, lists, links), as partners will see it.

## Affected users and systems
- Users: operators and org admins. Drafters and viewers must not get Retry.
- Systems: api (a retry route, service and repository, role check), worker (re-queue one delivery through the existing dispatcher), web (announcement detail page, integrations page), `delivery_log`, `channel_health`. SAAS_PRD.md manual retry (the retry flow) and the RBAC matrix section 16.
- Governing ADRs: 0017 (repositories own queries and tenant scope).

## Constraints
- The `env` gate holds: a retry never sends a test target to production or the reverse.
- Retry applies only to a failed delivery, and only once per click (no double send if clicked twice).
- Plain language in the UI; light colours from the CSS variables.
- No new dependency for markdown unless the spec shows the existing code cannot do it.

## Open questions
- [x] Which roles may retry: Space Operator and above (same as send)? Owner: Obinna. **Answer: yes, same as send.**
- [x] Does a retry count against plan send limits? Owner: Obinna. **Answer: no; a retry replaces a failed send.**
- [x] Retry one failed channel, or also "retry all failed" on an announcement? Owner: Obinna. **Answer: one channel only for now.**
- [x] Render markdown for the whole message, or only on the detail page? Owner: Obinna. **Answer: detail page only.**

## Acceptance
- A failed Slack or Telegram delivery can be retried from the announcement page by an operator, and the result shows without a reload.
- The Slack card shows per-channel health.
- The announcement page shows formatted text.
