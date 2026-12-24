---
stage: intent
status: draft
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
- A customer can connect more than one Telegram bot, and more than one Slack app, to the same organisation, and see
  them listed with a name each.
- Each bot or app has its own display name, picture and description, set from one place, and partners see that bot's own
  look (not the organisation's single one).
- A customer can ask us to create another bot or app for them. They give the name, picture and description; we create it
  (or tell them plainly what only they can do) and it appears in their list, ready to use.
- Every channel belongs to exactly one bot or app, shown on the Channels page, and a customer can say which one a new
  channel is added through. An announcement goes out through each channel's own bot or app, with no change to how
  operators write and send.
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

## Open questions
- [ ] "Create for them": for Telegram, do we create the bot ourselves (needs our own Telegram account to run BotFather, and
  hand the bot over later) or does the customer create it and we only set its look? For Slack, do we create a second app
  in a ChannelOps-owned Slack account, or does the customer create their own app and give us its keys? Recommendation:
  customer creates it with step-by-step help in the page and gives us the token or keys; we set its look for Telegram;
  "create it for me" stays a request we do by hand in the admin app (as the custom bot request does today) until the
  volume justifies automating it. Owner: owner.
- [ ] Which bot or app does a new channel use when there are several? Recommendation: the connection it was added through,
  fixed for that channel; changing it means removing the channel and adding it again. Owner: owner.
- [ ] Can one announcement go out through bots or apps with different looks at the same time? Recommendation: yes, each
  channel uses its own bot or app, nothing else changes. Owner: owner.
- [ ] Where does the look of each bot or app live: on its connection (recommended, so the organisation's own branding
  remains the default for connections without one) or as separate "brands" an organisation defines and attaches to
  connections? Recommendation: on the connection, no separate brand object. Owner: owner.
- [ ] Is there a limit on how many bots or apps one organisation can add? Recommendation: none beyond a sensible
  technical ceiling (for example 20) to protect the system, not a price lever. Owner: owner.
- [ ] Priority and split: Telegram first (own bots already exist and the picture call is known), then Slack? Recommendation:
  yes, two units or two phases. Owner: owner.

## Acceptance
- A customer adds a second Telegram bot, gives it its own name, picture and description, and a group connected through it
  shows that look; the first bot's look is unchanged.
- A customer adds a second Slack app and a workspace connected through it posts under that app's own name and picture.
- A customer asks us to create a bot or app and sees the request, its status and, when done, the finished bot or app in the
  list.
- A customer with one bot or app sees no change and is not asked anything new.
