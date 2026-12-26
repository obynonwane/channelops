---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-26
branch: feat/dev-167-bring-slack-app
adr: none
implements: []
external_refs: ["#715", "DEV-166 (the Telegram flow this follows)"]
---

# Intent: Bring a Slack app you already use into ChannelOps

## Problem
A team can already connect a Slack app they made themselves ("Your Slack apps"), but the path assumes a brand-new app.
For an app that already runs on other channels, it does not say that pointing the app's Events address at ChannelOps takes
message events away from the old system, does not mention button clicks (the Interactivity address) at all, and does not
say which permissions (scopes) the app needs, so an existing app can be installed with some missing and fail later.
Setup is one form, manual steps in Slack, and a separate channel picker.

## Proposed outcome
A guided "move a Slack app you already use" flow, in the same spirit as the Telegram one:
- Before anything changes, the person is told where the app's events and button clicks go today, and must confirm the old system will stop receiving them.
- The person is shown every permission and setting the app needs, in one place they can copy or compare against their app, so installing it works the first time. An app that is missing permissions is told which ones.
- After install, the person picks the channels to add from the ones Slack lists, chooses one audience for the batch, and sees the result per channel (added, or why not).
- One confirm step names the app being moved.

## Affected users and systems
- Users: Org Owners and Org Admins moving a Slack app they own; the workspace's Slack admin who installs it.
- Systems: web (Platforms page, Slack card, own-app form), api (Slack own-app routes and services, channel import), SAAS_PRD.md section 5 (Slack). No migration expected.
- Governing ADRs: 0033 and 0034 (bots and apps, and their look), 0017 (layers), 0028 (Space scoping), 0032 (live channels need an audience).

## Constraints
- Plain language in the UI; keys and secrets are never shown again and never leave the server.
- Slack allows one address per feature per app, so the move cannot be previewed on a live app; the warning has to be honest about that.
- Bot tokens, client secrets and signing secrets are pasted by the person, never typed by us.
- Verifying it needs a real Slack app and workspace.

## Open questions
- [x] (owner, 2026-12-26: yes, both) Should we show the full list of scopes, and also a ready-to-paste Slack app manifest (scopes, events, redirect and interactivity addresses) so a new or existing app can be set up by pasting once? Owner: Obinna. Recommendation: yes, both: the plain list for people comparing an existing app, the manifest for the quickest set-up.
- [ ] Does our own-app service handle button clicks (Interactivity) today, or only events? If not, is that in this unit or its own? Owner: engineering, to answer in the spec.
- [ ] After install, can we read the scopes Slack actually granted and name any that are missing? Owner: engineering, to answer in the spec.
- [ ] Does reinstalling an app that is already installed keep the same bot token? Matters for the old system. Owner: engineering, to try on a real workspace.
- [x] (owner, 2026-12-26: yes, list them) Private channels: the app must be invited by a person. We list them as "invite the app first" rather than hide them.

## Acceptance
- Someone with a Slack app already running on other channels can follow the flow, understand what will stop working elsewhere, install with all permissions present, and add their channels, without asking us anything.
- Every permission the app needs is visible in the flow, and a missing one is named.
