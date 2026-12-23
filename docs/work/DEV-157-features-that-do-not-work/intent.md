---
stage: intent
status: draft
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-157-features-that-do-not-work
adr: none
implements: []
external_refs: ["#522", "DEV-157"]
---

# Intent: Features that look finished but do not work

## Problem
The owner tried the product end to end and six things that look finished do not work, or cannot be reached from the screens.
A read-only investigation (2026-12-23, code only, the app was not run against a live deploy) found:

1. **Page reloads.** Clicking a reminder or an announcement in its list runs `window.location.href`, a full page load. The shell
   (`AuthGuard`) then shows a full-screen spinner until three API calls finish, so the owner sees a blank page and then the page
   again. Six other internal links (`<a href>`) do the same. The sidebar already uses client-side links.
2. **Tracked links and confirmation links.** "Track link clicks" rewrites links to `WEB_APP_URL/c/<code>`, and the email "confirm"
   link is `WEB_APP_URL/ack/<token>`. Both routes are served by the API. With the web and the API on different addresses (as in the
   deploy files) the link goes to the web app, which has no such page, so the recipient sees "not found" and no click or
   confirmation is recorded. The email also links `/ack/extend`, which the API reads as a confirmation token called "extend". No
   screen shows the clicks of one announcement, although the API can answer it.
3. **Request confirmation.** Telegram has a working "Confirm" button, if the channel belongs to a partner and the webhook secret is
   set. Slack has no confirm step in the message: it counts a tick or thumbs-up reaction found by a poll every 30 minutes, needing a
   Slack permission most installs do not have, and the message never tells recipients to react. A channel with no partner gets no
   confirmation row at all, silently, and the composer does not say so. Discord's reaction is never turned on.
4. **Reminder sender name.** Announcements post to Slack under the organisation's display name and logo, and Telegram messages open
   with that name. Reminders do neither: the reminder sender does not read the organisation at all.
5. **Partner replies.** The Conversations page says "Enable partner replies... Go to Channels, select a channel". No screen has
   that control (the API field `channels.monitor` exists, off by default). Slack also needs history permissions and an events
   subscription, and a Telegram bot in a group sees ordinary messages only with privacy mode off. Nothing in the app says so.
6. **Campaigns.** A campaign can be created, but an announcement cannot be put in one: the composer, the announcement page and the
   campaign page have no control for it (the API has one). The campaign's empty state tells the owner to use a control that does not
   exist. There are no totals either.

Operators feel all six; the first one on every click.

## Proposed outcome
- Opening a reminder, an announcement, or any link inside the app moves between pages without a reload and without the blank
  spinner page. Signing in and leaving the app still reload, as they must.
- A tracked link and an email confirmation link open and are recorded, with the web and the API on separate addresses and on one.
  The announcement page shows its link clicks.
- Asking for confirmation works on every platform that can support it, or the composer says plainly which channels cannot confirm
  and why. A channel with no partner is either counted or called out before sending, not skipped silently.
- Reminders carry the same sender name and logo as announcements.
- An operator can turn on partner replies from the app, is told what the platform needs (Slack permissions and events, Telegram
  privacy), and then sees replies in Conversations.
- An operator can add an announcement to a campaign from the composer or the campaign, sees the campaign on the announcement, and
  sees what is in it and how it is going.

## Affected users and systems
- Users: operators and org admins; partners (confirm button or link, tracked links); the owner (evaluating the product).
- Systems: web (`AuthGuard`, reminders, announcements, campaigns, channels and conversations screens, composer), api (confirmation
  and link routes, announcements, campaigns, channels, Slack events and connect), worker (link rewriting, ack links in email,
  reminder sender, Slack and Telegram senders, ack polling), deploy (nginx routes, environment variables). `SAAS_PRD.md` sections on
  confirmations, link tracking, Campaigns (27), and "See partner replies".
- Governing ADRs: 0017 (layering), 0028 (Space scoping), 0030 (paging). A confirm button on Slack would need Slack's interactivity
  endpoint; that is a product decision to record in the spec, possibly an ADR.

## Constraints
- Plain language in the UI; "Confirmation" not "ack", "See partner replies" not "monitoring".
- Test and production sending stay separate (`env` gate). Migrations need UP and DOWN. Every new environment variable goes in the
  app's `.env.example`.
- Changes to a link address or an API contract need api, web and worker released together.
- Slack and Telegram limits stand: a Telegram bot cannot post under another name; Slack needs an app permission and a Request URL
  to receive button clicks or messages.
- I cannot reach the live server, so the live address layout and the Slack app settings are not checked here.

## Open questions
- [ ] Link address: build tracked and confirmation links from the API's public address (one change in the worker, no web or nginx
  change), or keep the web address and add a route that forwards them? Recommendation: the API address.
- [ ] Slack confirmation: add a "Confirm" button to the message and receive its click at a new Slack interactivity address (the
  default platform app gets the setting once; a customer's own app needs it too), or keep emoji reactions and say so in the message?
  Recommendation: the button, with the reaction as a fallback.
- [ ] Channels with no partner: count the channel itself as the confirming party, or show a warning in the composer and send
  without confirmation? Recommendation: the channel confirms for itself.
- [ ] Partner replies: a switch on each channel, on the connection, or both? Should connecting a platform ask once whether to see
  replies, and request the extra Slack permissions then?
- [ ] Campaign scope for this unit: attach from the composer and from the campaign, show the campaign on the announcement, status
  change, simple totals (sent, scheduled, draft). Timeline with conflict detection and campaign templates (PRD 27.2 and 27.4) later?
- [ ] Reminder sender name on Telegram: add the organisation name as the first line, as announcements do?

## Acceptance
- The owner can click through Reminders, Announcements and the in-app links with no reload, and clicks a tracked link and an email
  confirmation link and sees both recorded.
- The owner turns on partner replies from the Channels screen, sends a message, a partner replies, and it shows in Conversations.
- The owner puts an announcement in a campaign and sees it there and on the announcement.
