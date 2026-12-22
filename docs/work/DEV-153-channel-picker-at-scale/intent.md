---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-22
branch: feat/dev-153-channel-picker-at-scale
adr: none
implements: []
external_refs: ["#497", "DEV-153"]
---

# Intent: Picking specific channels when there are hundreds

## Problem
"Send to → Specific channels" shows every channel as a checkbox, grouped by audience. With a few channels that works. With
hundreds it is a long wall: the sender cannot search, cannot see what is already picked once they scroll, and a channel that
belongs to several audiences appears once under each. The same picker is used for new announcements and new reminders. The
owner raised it from the hosted app while sending to Slack and Telegram.

## Proposed outcome
A sender with hundreds of channels can pick a handful of specific ones quickly and can always see and undo what they picked.
Picking specific channels is a main route next to sending to an audience, so both are fast. With a few channels the picker
still feels as simple as it does today.

## Affected users and systems
- Users: operators and drafters composing an announcement or a reminder in a Space with many channels.
- Systems: web (`web/src/components/SendToPicker.tsx`, used by `announcements/new` and `reminders/new`; test
  `web/src/__tests__/send-to-picker.test.tsx`) and api, because the channel list must be searchable and loadable in parts
  (`GET /api/channels`, `api/src/routes/channels.ts`, its repository). No migration expected unless a search index is
  needed.
- Governing ADRs: 0027 (who an announcement goes to is fixed at approval), 0017 (repository conventions, if the API changes).

## Constraints
- Plain language in the UI: "Specific channels", "Audiences", no jargon.
- The `env` gate and what is sent do not change: the same channel ids reach the same API fields.
- App screens are light-only and use the CSS variables from `globals.css`.
- Lint ceilings are not raised; a change removes warnings or adds none.
- If the API changes, api and web are released together.

## Decisions from the owner (2026-12-22)
- Size: teams differ, some have hundreds of channels in a Space and some have thousands. The picker must work for both,
  so it cannot assume the whole list is loaded in the browser. Loading in parts is in scope.
- Use: picking specific channels happens often, as often as sending to an audience. It is a main route, so it gets the full
  treatment, and it must be quick for a sender who does it every day. Do not treat audiences as the main path.
- A channel in several audiences is shown once, with its audiences beside it.
- No "select everything that matches my search" action.

## Open questions
- [ ] (Carried to the spec, which recommends no.) Is "select all in this group" wanted for an audience group, or does choosing the audience itself already cover
  that? (Not covered by the answers above.) Owner: the owner.
- [ ] Solution ideas, not decided: a search box that asks the server; recently used channels near the top; a "picked" row with a remove button on each;
  audience as a filter on one flat list; more results loaded as the sender scrolls or asks.

## Acceptance
- With 300 channels and with 3,000 channels in a Space, a sender can find and pick three named channels without scrolling a
  long list, the page stays quick, and they can see and remove their picks at any time.
- With 3 channels the picker is no more work than today.
- Sending to the picked channels reaches exactly those channels (same behaviour and test as today).
