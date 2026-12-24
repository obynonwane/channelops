---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-24
branch: feat/dev-165-multiple-bots-and-apps
adr: none
implements: [0017, 0028]
external_refs: ["#566", "DEV-165", "DEV-161", "SAAS_PRD.md 5.5.8 Branding"]
---

# Intent: Several Telegram bots and Slack apps in one organisation, each with its own name, picture and description

## Problem
The owner's request: customers want more than one Telegram bot or Slack app. Reasons: each should carry a different
name, profile picture and description (for example one per brand, region or partner group), and some customers want
us to create them, not set them up themselves.

What the product does today:
- **Telegram.** The shared ChannelOps bot, or one "own named bot" the customer brings (they make it in Telegram and
  give us the token), or a "custom bot request" we fulfil by hand in the admin app. The own-bot flow and the request
  flow are written for one bot per organisation (the request flow allows one pending request at a time). The bot's
  name, About text and logo are set once for the organisation on the Branding page (DEV-161).
- **Slack.** One ChannelOps Slack app, with its credentials in the server's settings. Every workspace installs that same
  app. Its name and picture inside Slack belong to the app and are the same for every customer. Messages can show the
  organisation's display name and logo only as a per-message override, and only if the app has the right permission.
- **Branding** (display name, logo, About text) lives on the organisation, so two bots or apps of one organisation cannot
  look different.
- A connection is already one row per workspace or bot (`platform_connections`), so storing several is not blocked by
  the data model. What is missing is a way to add a second bot or app, to give each its own look, to choose which one a
  channel or announcement uses, and a way to ask us to create one.

## Proposed outcome
- A customer can connect more than one Telegram bot, and more than one Slack app, and see them listed with a name each.
- Each bot or app has its own display name, picture and description. The organisation's branding is the default; a Space
  can set its own for a bot or app when it does not want the default. Partners see the look that applies.
- A customer can ask us to create another bot or app. They give the name, picture and description; we create it by hand
  (or tell them plainly what only they can do) and it appears in their list.
- When a Space has more than one bot or app, the person sending chooses which to send through. Before it goes out, the
  product checks that the chosen bot or app is really in each group or channel. Where it is not, the person is told
  plainly which groups or channels it is missing from and nothing is sent to those.
- A customer can organise by bot or app (see the channels of one bot or app) and by channel (see which bots or apps
  reach it).
- A customer can limit a bot or app to certain audiences, so it only sends to those.
- A customer can delete a bot or app they no longer want, with what belongs to it (its look, its link to groups and
  channels, its stored keys), after being told what goes with it. Past messages and delivery history stay readable.
- Customers who never add a second one see no change.

## Affected users and systems
- Users: Org Owners and Org Admins who connect and brand bots and apps; partners who see the bot or app in Telegram and
  Slack; ChannelOps staff who create bots and apps on request (admin app).
- Systems: web (Settings, Integrations and Branding, Channels page), api (connector routes for Telegram and Slack,
  branding routes, managed bot requests, install links), worker (Telegram and Slack senders choose the credentials of the
  channel's own connection and its branding), admin (request queue), `platform_connections` and its `meta`, the
  secrets store for tokens, `orgs` branding columns, `SAAS_PRD.md` sections 5.5.8, 7 and the branding tables.
- Governing ADRs: 0017 (layering, tenant scope), 0028 (Space roles: connecting is an org-level action), 0029 (no feature
  is held back by plan), 0031 (install links connect a Slack workspace), 0032.

## Constraints
- Plain language: say "bot" and "Slack app", "name", "picture", "description"; no "BotFather", "token", "scope", "manifest".
- No plan gate and no extra price (ADR 0029): the number of bots or apps is not a limit. A new gate needs a new ADR.
- Slack: an app's name and picture belong to the Slack app itself and can only be set in Slack's own app settings, not
  through an API we can call for the customer. A different look per app therefore needs a real second Slack app, made by
  the customer or by us in an account we control. The one-app, per-message name and logo override keeps working for
  customers who do not add one. To be verified against Slack's current documentation before the spec promises anything.
- Telegram: a bot's name, About text and picture are set through the Bot API for a bot whose token we hold (DEV-161 checked
  the picture call). Creating a bot needs a person in Telegram (BotFather) unless Telegram's newer managed-bot feature
  covers it; to be verified before the spec promises it.
- Tokens and client secrets are stored encrypted in the secrets store, never in `meta`, logs or the browser.
- A schema change is a migration with a working DOWN; additive first (ADR migration rules).
- API contract change: api and web are released together.

## Owner decisions (2026-12-24)
1. The customer creates the bot or app with step-by-step help and gives us the token or keys; we set the look for Telegram.
   "Create it for me" stays a request we fulfil by hand in the admin app.
2. The person sending chooses which bot or app to use when a Space has several. The product checks the bot or app is in
   each group or channel before sending and says plainly where it is not.
3. One announcement can go out through bots or apps with different looks; each channel uses the one chosen for it.
4. A bot or app's look sits on its connection with the organisation's branding as the default, and a Space can brand it
   differently when it does not want the default.
5. No limit on how many. Customers can delete a bot or app they no longer want, including its artifacts.
6. Telegram first, then Slack.
7. Channels and groups can be organised by bot or app, and the other way round.
8. A bot or app can be assigned to audiences, and then only sends to those audiences.

## Owner answers to the open questions (2026-12-24)
- A channel can be reached by more than one bot or app; the product records which are in each channel and refreshes on send
  or on "Check again". Yes.
- A Space's own look is name, picture and description, set by a Space Admin; Org Owner and Org Admin set the default. Yes.
- A bot or app limited to other audiences is not offered for those channels; a channel with no allowed bot or app is
  reported as "no bot or app can send here". Yes.
- Deleting a bot or app lists the channels only it reached and asks for confirmation; those channels go with it, history
  stays readable. Yes.
- Reminders and scheduled sends use the bot or app chosen when they were set up, re-checked at send time with a plain
  failure if it left the group. Yes, and the check must also run when the reminder or schedule is **set up**, so a missing
  bot or app is found then and not at send time.

## Open questions
- [ ] What Slack and Telegram can tell us about whether a bot is in a group or channel (Telegram: ask the group about the
  bot; Slack: ask for the channel's members or whether the app is a member, which needs the right permissions and cannot
  see private channels the app was not added to). To be verified against each vendor's documentation in the spec. Where
  a check is not possible the product says "could not check" and lets the person decide. Owner: me, then owner.

## Acceptance
- A customer adds a second Telegram bot, gives it its own name, picture and description, and a group connected through it
  shows that look; the first bot's look is unchanged.
- A customer adds a second Slack app and a workspace connected through it posts under that app's own name and picture.
- A customer asks us to create a bot or app and sees the request, its status and, when done, the finished bot or app in the
  list.
- When a Space has several bots or apps, the sender picks one, and a bot that is missing from a group or channel is named
  before anything goes out.
- A customer can see channels by bot or app and bots or apps by channel, limit a bot or app to audiences, and delete one with
  a clear list of what goes with it.
- Setting up a reminder or schedule with a bot or app that is missing from a group or channel is refused at that moment, with
  the names of the groups or channels it is missing from.
- A customer with one bot or app sees no change and is not asked anything new.
