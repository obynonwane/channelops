---
stage: intent
status: accepted
author: claude
created: 2027-01-01
branch: feat/dev-186-discord-interactions
adr: none
implements: [0033, 0034, 0042]
external_refs: ["#868", "DEV-185 Discord Gateway"]
---

# Intent: Confirm a Discord announcement with a button

## Problem
A Discord announcement asks people to confirm by adding a ✅ reaction. Partners have to know which emoji to use, and
ChannelOps cannot tell who confirmed: any person's ✅ marks the whole message confirmed, and the reaction can be removed
again. The install link already asks for the `applications.commands` permission, but nothing uses it. Operators who need to
know which person confirmed, not just that someone did, cannot get that from Discord today.

## Proposed outcome
- A Discord announcement that asks for confirmation carries a **Confirm** button. A person presses it, sees a short private
  "Thanks, you are confirmed" note, and ChannelOps records that person's confirmation with their Discord name.
- Pressing it again says "You already confirmed" and changes nothing.
- It works for the shared bot and for a customer's own bot, in every channel type that can show a button (text,
  announcement, voice, stage, forum and media posts).
- Operators see who confirmed, not only that the message was confirmed.
- Where a button cannot be shown (a webhook connection) and for people who still react, the ✅ reaction keeps working as it
  does today.

## Affected users and systems
- Users: partners pressing the button; operators reading confirmations; customers with their own bot.
- Systems: worker (`senders/discord.ts` adds the button when it sends; the Gateway process from DEV-185 receives the press and
  answers Discord within 3 seconds), api (only if who-confirmed needs a new field or route), web (the confirmation view,
  if it shows names), `announcement_acks` and `delivery_log` (a confirmation today belongs to a channel, not a person),
  `deploy/RUNBOOK.md` Discord section, `SAAS_PRD.md` Discord rows. A migration is possible if people are recorded.
- Governing ADRs: 0042 (the Gateway process; interactions arrive over it), 0033 and 0034 (own bots), 0029 (no plan gate).

## Constraints
- Discord requires an answer to every button press within 3 seconds, or the person sees "interaction failed".
- The live Gateway must be switched on (`DISCORD_GATEWAY_ENABLED`) for buttons to work; without it, an announcement keeps the
  ✅ reaction only, so a server that has not deployed the Gateway sees no change.
- A button cannot be attached to a message sent through a webhook; those keep the reaction.
- Plain language in everything a person reads: "Confirm", "Thanks, you are confirmed", "You already confirmed".
- No new plan, price or gate. Tokens stay encrypted and are never logged.
- Releases, deploys and Discord portal steps stay the owner's.

## Open questions
- [x] Is a confirmation per channel (the first person to press confirms the channel, as the reaction does today) or per
  person (every person who presses is recorded, and the channel counts as confirmed when a rule is met)? Recommended: record
  every person who presses and mark the channel confirmed on the first press, so nothing changes for existing reporting and
  the names are added. Owner: owner.
- [x] Where are the people stored? Recommended: a new table of confirmations (announcement, channel, Discord user id and
  name, time) with a migration, because `announcement_acks` has one row per channel. Owner: owner.
- [x] Do slash commands come in this unit? Recommended: no, buttons only; a slash command such as `/status` is a later unit,
  because it needs registering commands for every bot. Owner: owner.
- [x] After someone confirms, is the button changed or the message edited (for example "3 confirmed")? Recommended: leave the
  message as it is and answer privately, so a send is never edited without being asked. Owner: owner.
- [x] What about announcements already sent with only the ✅ reaction? Recommended: leave them as they are; only new
  announcements get the button. Owner: owner.

## Acceptance
- With a test server and the Gateway on, an announcement that asks for confirmation shows a Confirm button, pressing it
  confirms that person within a few seconds and shows their name to the operator, and a second press changes nothing.
- With the Gateway off, or in a webhook channel, the ✅ reaction still confirms.
