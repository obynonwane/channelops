---
stage: intent
status: accepted
author: Claude (for Obinna Johnson)
created: 2026-12-08
branch: feat/dev-089-slack-telegram-end-to-end
adr: none
implements: []
external_refs: ['#224', 'DEV-089', '#213', 'DEV-088 (#217)', 'SAAS_PRD.md Telegram and Slack connectors, channel health']
---

# Intent: Slack and Telegram are trustworthy end to end

## Problem
After DEV-088 a send to a gone channel fails clearly and marks the channel disconnected. But the state is not yet trustworthy. The health check only tests the bot or app token, so it sets a gone channel back to "connected" and the org is told again on the next failure. A revoked Slack token disconnects only the channel that failed, with no reconnect banner. Disconnecting Slack leaves the token live at Slack (#213). Slack can tell us about uninstalls and archived channels, but we do not listen. On Telegram the Confirm button disappears in other groups, the tap payload is not validated, attachments ignore the rate limit, and a corrected long message leaves old parts visible. The web app shows connect and disconnect buttons to members the API will refuse. Operators feel this first, partners second.

## Proposed outcome
- A channel's state in the dashboard matches what Slack or Telegram says about that channel, not only about the bot.
- One notice per real change: no repeat notice when the health check and a send disagree.
- A revoked Slack token marks the whole connection revoked at the first failure, and the reconnect banner shows.
- Disconnecting Slack also revokes the token at Slack.
- When the owner subscribes the Slack app to the events, an uninstall, a revoked token, an archived or deleted channel update the same state at once.
- Telegram: Confirm works in every group, a bad tap payload is refused with a plain reply, attachments wait out a rate limit, a correction never leaves a stale part.
- The web app shows connect and disconnect only to Org Owner and Org Admin.

## Affected users and systems
- Users: operators (delivery status, channel state), org admins (reconnect), partners (Confirm), the owner (Slack app configuration).
- Systems: worker (`processors/channel-health.ts`, `lib/channel-disconnect.ts`, `senders/telegram.ts`, `senders/slack.ts`, `processors/correction.ts`), api (`routes/connectors/slack.ts` events and disconnect, `services/telegram-ack.ts`, repositories for channel health), web (channels and connections pages). No migration expected; to be confirmed in the spec. Possibly a new env var for nothing (the Slack signing secret already exists). `SAAS_PRD.md` channel health section.
- Governing ADRs: 0016, 0017, 0013 if it covers connector disconnect (to confirm in the spec).

## Constraints
- Builds on #223 (DEV-088 PR D): code work starts after it is merged. Documents do not depend on it.
- Lint ceilings (api 108, worker 64) are a ratchet: lowered, never raised.
- Plain-language text for anything an operator reads. No token in a message or log (#179).
- Tests never call a live API.
- Only the owner can change the Slack app configuration (event subscriptions). The code ships first; the subscription is a manual step recorded in the runbook.

## Open questions
- [x] Per-channel health runs for every live channel each cycle: Slack `conversations.info` and Telegram `getChat` are rate limited. Proposed: check one channel per call with a small delay, and only Slack and Telegram channels. Decided by the owner on 2026-12-08 (proposed answer accepted).
- [x] Should a channel the health check finds healthy again flip back to connected on its own? Proposed: yes, once a per-channel check passes, because the check is now about the channel itself. Decided by the owner on 2026-12-08 (proposed answer accepted).
- [x] Correction of a split Telegram message: edit each part, or send a new message and leave the old parts? Proposed: edit each part when the counts match, otherwise send a new message. Needs the part ids stored; spec decides where. Decided by the owner on 2026-12-08 (proposed answer accepted).
- [ ] Is the existing Slack events endpoint verified with the signing secret already? To read in the spec.

## Acceptance
- Archive a Slack channel or remove the bot from a Telegram group: within one health cycle (or at once with events) the channel shows disconnected, and stays so until it is fixed; one notice only.
- Disconnect Slack: the token no longer works at Slack.
- A Telegram Confirm tap with a bad payload gets a plain reply; Confirm still works in a second group.
- A member who is not an admin sees no connect or disconnect button.
- Tests for each, written failing first; lint ceilings not raised.
