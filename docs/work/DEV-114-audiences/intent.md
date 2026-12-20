---
stage: intent
status: draft
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-114-audiences
adr: none
implements: [0017]
external_refs: ["#411", "SAAS_PRD.md §29 (segments, for contrast)"]
---

# Intent: Audiences: every channel belongs to an audience, and a send picks its audience

## Problem
A network is made of different kinds of people: RPC providers, validators, exchanges. Today a channel or group (Slack, Telegram, WhatsApp and the rest) is added with nothing saying which kind it is. A send goes to every live channel in the team; the send step only shows "Sending to N platforms". So an operator cannot send to just the validators, cannot leave exchanges out, and cannot send to a few chosen channels. Partner segments do not help: they group partners by rules, and most channels have no partner.

## Proposed outcome
- Every channel and group has at least one audience: names the person chooses (RPC, Validators, Exchanges, anything). A channel or group can be in several audiences, and an audience holds as many channels as needed. No channel exists without an audience, and no way of adding a channel skips it. There is no "Unsorted".
- When adding a channel or group, the person is asked "Which audiences is this for?". The box suggests the audiences that already exist and creates a new one when the name is new. When several channels are imported at once (for example from a Slack workspace), the audiences are chosen for the batch and any row can be changed.
- A group that arrives on its own (someone adds the bot to a Telegram group) cannot ask. It is held as "Waiting for an audience": it does not count as a channel, receives nothing, and the Channels page prompts the person to give it an audience, which then connects it. Groups added through the invite link in the app carry the audiences chosen before the link was made.
- Channels that exist today are placed in one audience, "General" (renamable), by the migration, so every existing channel meets the rule on day one.
- The Channels page shows each channel's audiences, can filter by audience, and can change them.
- When sending, the person chooses who gets it: everyone, one or more audiences, specific channels from any audience, or one channel from each audience (a quick sample). A channel in several chosen audiences gets the message once. The confirm step says in plain words who will receive it and how many channels that is.
- Reminders choose an audience the same way, but only from audiences that received the original announcement: an audience that was not sent the first message cannot be reminded.
- Test and live stay separate exactly as today: a send never crosses the `env` gate.
- Scheduled sends and reminders keep the audience they were created with.
- Partner segments are unchanged.

## Affected users and systems
- Users: operators and admins who add channels and send announcements; drafters who compose; viewers see audiences read-only.
- Systems: api (channel creation paths for every platform, an audience table, a channel-to-audience link and routes, announcement targeting, the send and schedule services), worker (dispatcher and reminder re-sends honour the chosen channels), web (add-channel flows, Channels page, announcement send step, reminders), database (a new table and a required column on channels, with a backfill), `SAAS_PRD.md` (channels, targeting, a new section; section 29 gets a pointer).
- Governing ADRs: 0017 (repositories take `orgId`; routes do not touch the database), 0016 (lint and copy-paste ceilings are not raised).

## Constraints
- Plain-language UI; "Audience" is the word. No jargon, and not "group" or "tag" (clashes with Telegram groups and partner tags). App screens are light-only and use the CSS variables from `globals.css`.
- Migrations need UP and DOWN, never edit an applied one; NOT NULL needs a default or backfill in the same migration; additive first. Every audience query carries `orgId` (tenant isolation, RLS).
- The `env` safety gate and "one variant per platform, fan out to channels" are unchanged.
- API and web change together, so they ship in one release tag. No new dependency.
- Existing behaviour must keep working during the move: a send with no choice made means "everyone".

## Open questions
Decided by the owner on 2026-12-20, recorded here:
- [x] Audiences belong to the organisation: one "Validators" list, whatever team a channel sits in. The send step still reaches only the channels of the team being used. Owner: Obinna Johnson
- [x] A channel or group can be in more than one audience. Owner: Obinna Johnson
- [x] No channel or group is ever without an audience; there is no Unsorted. Owner: Obinna Johnson
- [x] Anyone can create an audience. Taken to mean anyone who can add channels or send (operators and above); viewers stay read-only. Owner: Obinna Johnson
- [x] Reminders choose an audience too, limited to audiences that got the original message. Owner: Obinna Johnson
- [ ] A group that arrives by itself is held as "Waiting for an audience" until someone picks one. Is that acceptable, given it cannot ask at that moment? Owner: Obinna Johnson

## Acceptance
- A person cannot add a channel or group on any platform without an audience, and cannot create one through the API without it.
- An announcement can go to everyone, to chosen audiences, to hand-picked channels, or to one channel per audience; the confirm step names who receives it, and only those channels receive it.
- Every existing channel is in "General" after the move; a group the bot is added to without the app waits for an audience and receives nothing until it has one. The owner judges the wording and the flow on the running app.
