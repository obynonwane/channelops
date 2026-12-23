---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-161-bot-logo
adr: none
implements: []
external_refs: ["#541", "DEV-161", "SAAS_PRD.md 5.5.8 Branding"]
---

# Intent: A customer's name and logo on what partners see in Slack and Telegram

## Problem
The owner's feedback (observations 2, 3 and 4):
- 2: "Can telegram also come with the org display name".
- 3: "Can the slack app come with the org logo if they have one".
- 4: "Can the platform telegram bot come with a default logo image or a custom image of our customer".

What the code does today:
- **Display name.** Slack sends each message with the org's display name as the sender name. Telegram puts the display name as the first line of the message (the bot's own name cannot change per customer). Reminders were fixed to do the same in DEV-157. So observation 2 may already work; the owner should confirm what they saw.
- **Logo, Slack.** Each Slack message carries the org's logo as the sender picture, but only when the org has a "Logo URL" saved under Settings, Branding. That field is a web address the customer must already host somewhere: there is no way to upload a logo, no way to see how it looks in Slack, and nothing tells the customer that no logo means the plain ChannelOps picture. A customer who "has a logo" has no easy way to give it to us.
- **Logo, Telegram.** Telegram never uses the org's logo. The shared ChannelOps bot has one profile picture for every customer. A Telegram bot's picture belongs to the bot, not to a message, so it cannot change per customer. A customer who connects their own bot can have its name and About text pushed to Telegram, but not its picture.
- **Default.** Nothing says what partners see when a customer has no logo.

## Proposed outcome
- A customer can upload their logo once (not just paste a web address), see a preview, and replace or remove it. It is the one logo used wherever the product shows it.
- In Slack, messages show that logo as the sender picture and the org display name as the sender name, and the Branding page says what partners will see, with and without a logo.
- In Telegram, a customer who uses their own bot gets their logo as that bot's picture, set from the Branding page. A customer on the shared bot keeps the ChannelOps picture (a clear default), the display name stays the first line of each message, and the page says why the picture cannot be theirs and how to get their own bot.
- The Branding page shows plainly, per platform, what partners will see (name, picture) and what needs a customer's own bot or app.

## Affected users and systems
- Users: Org Owners and Org Admins who set branding; partners who receive messages in Slack and Telegram.
- Systems: web (Settings, Branding page), api (`/api/branding`, Telegram branding route and connector service, the attachment upload and storage), worker (Slack and Telegram senders read the logo and name), object storage for the uploaded logo, `SAAS_PRD.md` section 5.5.8 and the Telegram branding text.
- Governing ADRs: 0017 (layering, tenant scope), 0028 (Space roles do not apply: branding is org-level), 0020 and 0029 (no feature is held back by plan).

## Constraints
- Plain language: no "icon_url", "avatar", "BotFather" or "scope" in the UI; say "logo", "picture", "your own bot".
- No plan gate: SSO-style features are open to every customer (ADR 0029). The PRD's "Growth+" and "Branded Reach add-on" lines for name and logo are out of date and must be corrected, not enforced.
- Slack only shows a custom sender picture and name when the Slack app has the `chat:write.customize` permission; a customer whose workspace connected before that permission was added must reconnect. The page must say so when it detects this, instead of silently showing the default.
- The uploaded logo is stored in the existing object storage and served from an address Slack can fetch without signing in; it must be a safe image type and a bounded size.
- Telegram changes a bot's picture only through its Bot API for a bot we hold the token for (the customer's own). It must be checked against the Bot API version the product targets before it is promised.
- No migration unless the logo needs a new column; `orgs.logo_url` already exists and may be reused.

## Open questions
- [ ] Observation 2: is Telegram's org display name already visible to the owner on announcements and reminders (the first line of the message)? If not, what did they see? Owner: owner.
- [ ] Upload: should an uploaded logo replace the "Logo URL" field entirely, or should the web address stay as an advanced option? Recommendation: upload only, with the existing web addresses kept working; the page no longer asks for one. Owner: owner.
- [ ] Telegram, shared bot: leave the ChannelOps picture and name line as the default, or also send the logo as a small image with every message? Recommendation: leave it as the default; an image on every message changes what a message looks like and clutters a group. Owner: owner.
- [ ] Telegram, own bot: set the logo as the bot's picture automatically when the logo is saved, or on a "Send to Telegram" button? Recommendation: a button next to the existing name and About text, because it changes a public bot. Owner: owner.
- [ ] Which other platforms with a sender picture should use the logo in this unit (Discord webhooks, Teams cards, Google Chat, Mattermost, Rocket.Chat)? Recommendation: only check that the ones that already read the logo still do; no new platforms here. Owner: owner.
- [ ] Should a customer on the shared Slack app be told they can have their own named Slack app (not built, planned)? Recommendation: one plain line on the page, no new feature. Owner: owner.

## Acceptance
- A customer uploads a logo on the Branding page, sees it, and the next Slack message to their workspace shows it with their display name.
- A customer without a logo sees what partners will get instead (the ChannelOps picture) and is told how to change it.
- A customer with their own Telegram bot can set the logo as the bot's picture from the Branding page and sees whether it worked.
- A customer on the shared Telegram bot is told, in plain words, what partners see and what getting their own bot would change.
- A customer whose Slack connection lacks the permission for custom names and logos is told so and how to fix it.

## Owner decisions

Accepted on 2026-12-23 with the recommendation on all six open questions:

1. Telegram name line: kept as it is today.
2. Logo: upload replaces the "Logo URL" field; addresses already saved keep working.
3. Shared Telegram bot: keeps the ChannelOps picture and the name line; no image on every message.
4. Own Telegram bot: the logo is set as the bot's picture by a button next to name and About text.
5. Other platforms: only check that those already reading the logo still do.
6. One plain line says a named Slack app of their own is planned.
