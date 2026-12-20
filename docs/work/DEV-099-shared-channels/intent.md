---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-099-shared-channels
adr: none
implements: []
external_refs: ["#383", "SAAS_PRD.md Slack and Telegram connector sections"]
---

# Intent: Channels that more than one company shares

## Problem
Companies work together in channels they both belong to. On Slack this is a Slack Connect channel, created by one company and shared into the other's workspace. On Telegram it is a group where two ChannelOps customers each want to use the bot (for example Polygon sending RPC updates to a group Binance is also in, and Binance wanting to send its own).

ChannelOps does not know this exists. In the owner's NubiaPay workspace a private Slack Connect channel was never listed during sync, with no explanation. If it had been added, nothing says that people from another company can read what is sent, nothing on a message says which company sent it, and the platform gives the customer no way to know it is shared. On Telegram, two customers can link the same group, but a partner's reply in that group is attributed to neither customer when both monitor it (`soleOwner`), and removing the bot from the group affects both.

## Proposed outcome
- The Slack picker and the channel lists mark a channel as "Shared with another company" when Slack says it is shared, and a plain warning appears before it is imported: people from another company can read what is sent there.
- When the bot is not in a channel, the person is told in plain words how to add it (for example from the channel's "Agents and apps" tab in Slack), and ChannelOps reports "the bot is not in this channel" for a failed send, not a bare failure.
- A message sent into a shared channel says which company it comes from.
- On Telegram, linking a group that another ChannelOps customer already uses shows the same warning (without naming the other customer). Both customers can send. A partner's reply in a group both monitor reaches both customers' inboxes. Removing the bot or the channel for one customer does not remove it for the other.

## Affected users and systems
- Users: an org admin connecting Slack or Telegram, operators sending announcements, partners and the other company reading the channel.
- Systems: api (`api/src/services/slack-connector.ts`, `telegram-connector.ts`, `monitoring.ts`, `routes/connectors/slack.ts`, `telegram.ts`, channel repositories, `lib/sole-owner.ts`); worker (senders, message formatting, dispatch error text); web (Settings → Integrations Slack and Telegram cards, the picker, channels page); possibly a `channels` column for "shared"; `SAAS_PRD.md` connector sections.
- Governing ADRs: 0017 (layering), 0025 (tenant isolation, cross-organisation lookups use the owner connection only for the few steps that must).

## Constraints
- One customer must never learn who the other customer is, or see its messages, settings or replies it was not part of. Cross-organisation lookups only answer "is this chat used by another customer", never who.
- Plain language in the UI.
- Migrations need UP and DOWN; api, worker and web are released together.
- Real Slack Connect and Telegram checks can only be done by the owner.

## Open questions
- [ ] Message attribution: how should a message say which company sent it? Recommendation: in a shared channel, ChannelOps adds a first line "From <company name>", on by default, and an org admin can turn it off per channel. Owner: Obinna Johnson
- [ ] Replies in a Telegram group two customers monitor: show them to both? Recommendation: yes, to both inboxes, because everyone in the group can already read the reply; nothing private is exposed. Owner: Obinna Johnson
- [ ] When one customer removes a shared channel: should the other be told? Recommendation: no notice about the other customer; the bot stays in the chat while any customer still uses it, and the remover is told the bot stayed. Owner: Obinna Johnson
- [ ] Scope: Slack and Telegram only in this unit? Recommendation: yes. Discord, Teams and the rest are a later unit, once this pattern is proven. Owner: Obinna Johnson

## Acceptance
- A Slack Connect channel is labelled shared in the picker, warns before import, and a message sent into it carries the sending company's name (checked on a real workspace, recorded in this unit's notes).
- Two customers linking the same Telegram group can each send, and a reply in the group appears in both customers' inboxes (checked on a real group).
- Removing the channel or bot for one customer leaves the other customer's channel working.
