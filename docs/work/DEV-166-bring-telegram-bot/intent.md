---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-26
branch: feat/dev-166-bring-telegram-bot
adr: none
implements: [0017, 0028, 0033]
external_refs: ["#712", "DEV-165", "SAAS_PRD.md 5.5.8 Branding"]
---

# Intent: Bring a Telegram bot you already use, and its channels, into ChannelOps

## Problem
A team that already runs a Telegram bot (for example from its own script or another tool) has the bot's token and a list of channels the bot posts in. Today it can paste the token as an own bot, but the connection starts with no channels. Each channel must be added one at a time by chat ID, nothing warns that connecting moves the bot's incoming messages away from whatever receives them now, and there is no check before anything changes. Moving a bot with many channels is slow and risky.

## Proposed outcome
An Org Owner or Org Admin can move a working bot into ChannelOps in one guided flow:
1. Paste the token and see the bot's name and where its messages are delivered today, with a plain warning that connecting moves them here.
2. Paste a list of chat IDs (one per line, with an optional name) and choose one audience for the whole batch.
3. See, per channel, whether the bot can post there, before anything changes. A bad channel does not block the others.
4. Confirm. Only then is the bot connected and the good channels added, with an optional test message to each, in text the person can edit.

## Affected users and systems
- Users: Org Owners and Org Admins of a team moving an existing bot. Partners see no change.
- Systems: api (new routes under `/api/connectors/telegram/bring`, one service), web (a guided flow reached from the Telegram card's "Other ways to add"). No migration, no worker change. SAAS_PRD.md connectors section to be updated.
- Governing ADRs: 0017 (layers), 0028 (Space scoping of channels), 0033 (one bot per connection), 0032 (live channels need an audience).

## Constraints
- Plain language in the UI. No token in any response, log or URL.
- Reuses `connectCustomBot` and `addTelegramChannel`; the existing connect and add-by-chat-ID routes do not change.
- Telegram cannot list a bot's chats, so channels are always supplied by the person.
- Org-level action: Org Owners and Org Admins only, like connecting any platform.

## Open questions
- [x] One audience for the whole batch, a different one per line, or both? Owner: owner. **One for the whole batch.**
- [x] Is a test message to every added channel wanted? Owner: owner. **Optional, off by default, and the person can edit the text.**
- [x] How many channels per batch? Owner: owner. **30 at a time.**
- [x] What must the person confirm when the bot's messages are delivered elsewhere today? Owner: owner. **A tick box before going on.**

## Acceptance
- A person with a working bot and ten chat IDs can have all ten channels live in ChannelOps in one sitting, and sees which of them failed and why.
- Nothing about the bot or the organisation changes until the person confirms.
- The flow is easy to understand without knowing what a webhook is.
