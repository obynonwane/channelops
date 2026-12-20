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
- Every channel and group has an audience: a name the person chooses (RPC, Validators, Exchanges, anything). It is required. No way of adding a channel skips it.
- When adding a channel or group, the person is asked "Which audience is this for?". The box suggests the audiences that already exist and creates a new one when the name is new. When several channels are imported at once (for example from a Slack workspace), one audience is chosen for the batch and any row can be changed.
- Channels that already exist, and groups that arrive on their own (someone adds the bot to a Telegram group), start in an "Unsorted" audience. The Channels page shows them with a prompt to sort them. A send leaves "Unsorted" out unless the person picks it on purpose.
- The Channels page shows each channel's audience, can filter by it, and can change it.
- When sending, the person chooses who gets it: everyone, one or more audiences, specific channels from any audience, or one channel from each audience (a quick sample). The confirm step says in plain words who will receive it and how many channels that is.
- Test and live stay separate exactly as today: a send never crosses the `env` gate.
- Scheduled sends and reminders keep the audience they were created with.
- Partner segments are unchanged.

## Affected users and systems
- Users: operators and admins who add channels and send announcements; drafters who compose; viewers see audiences read-only.
- Systems: api (channel creation paths for every platform, a new audience table and routes, announcement targeting, the send and schedule services), worker (dispatcher and reminder re-sends honour the chosen channels), web (add-channel flows, Channels page, announcement send step, reminders), database (a new table and a required column on channels, with a backfill), `SAAS_PRD.md` (channels, targeting, a new section; section 29 gets a pointer).
- Governing ADRs: 0017 (repositories take `orgId`; routes do not touch the database), 0016 (lint and copy-paste ceilings are not raised).

## Constraints
- Plain-language UI; "Audience" is the word. No jargon, and not "group" or "tag" (clashes with Telegram groups and partner tags). App screens are light-only and use the CSS variables from `globals.css`.
- Migrations need UP and DOWN, never edit an applied one; NOT NULL needs a default or backfill in the same migration; additive first. Every audience query carries `orgId` (tenant isolation, RLS).
- The `env` safety gate and "one variant per platform, fan out to channels" are unchanged.
- API and web change together, so they ship in one release tag. No new dependency.
- Existing behaviour must keep working during the move: a send with no choice made means "everyone", except Unsorted.

## Open questions
- [ ] Is an audience per team (Space) or per organisation? Recommendation: per organisation, so one "Validators" spans teams; the send step still sends only to channels in the team being used. Owner: Obinna Johnson
- [ ] Can a channel be in more than one audience? Recommendation: no, exactly one, which keeps "required" and "one from each audience" clear. Owner: Obinna Johnson
- [ ] Should a send skip Unsorted channels by default? Recommendation: yes, and say so on the confirm step ("3 channels are not sorted and will not receive this"). Owner: Obinna Johnson
- [ ] Who may create audiences and move channels between them? Recommendation: space admins and above create and move; operators pick from existing ones when sending. Owner: Obinna Johnson
- [ ] Reminders: send to an audience too, or only announcements? Recommendation: both, since reminders choose targets the same way. Owner: Obinna Johnson

## Acceptance
- A person cannot add a channel or group on any platform without an audience, and cannot create one through the API without it.
- An announcement can go to everyone, to chosen audiences, to hand-picked channels, or to one channel per audience; the confirm step names who receives it, and only those channels receive it.
- Existing channels and bot-added groups appear as Unsorted with a prompt, and are not sent to unless chosen. The owner judges the wording and the flow on the running app.
