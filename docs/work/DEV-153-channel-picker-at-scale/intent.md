---
stage: intent
status: draft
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
Sending to a whole group of channels (an audience) stays the main, fast path. With a few channels the picker still feels
as simple as it does today.

## Affected users and systems
- Users: operators and drafters composing an announcement or a reminder in a Space with many channels.
- Systems: web only to start (`web/src/components/SendToPicker.tsx`, used by `announcements/new` and `reminders/new`;
  test `web/src/__tests__/send-to-picker.test.tsx`). The API may be affected only if the channel list must be loaded in
  parts (`GET /api/channels`, `api/src/routes/channels.ts`). No migration expected.
- Governing ADRs: 0027 (who an announcement goes to is fixed at approval), 0017 (repository conventions, if the API changes).

## Constraints
- Plain language in the UI: "Specific channels", "Audiences", no jargon.
- The `env` gate and what is sent do not change: the same channel ids reach the same API fields.
- App screens are light-only and use the CSS variables from `globals.css`.
- Lint ceilings are not raised; a change removes warnings or adds none.
- If the API changes, api and web are released together.

## Open questions
- [ ] How many channels in one Space is the real target: hundreds, or thousands? It decides whether the list can be loaded
  whole and filtered in the browser, or must be loaded in parts. Owner: the owner.
- [ ] Is "Specific channels" a rare route (audiences cover most sends) or an everyday one? It decides how much to build.
  Owner: the owner.
- [ ] Should a channel in several audiences be listed once, with its audiences shown beside it? Solution idea: one flat,
  searchable list, with audiences as a filter. Owner: the owner.
- [ ] Should there be a "select everything that matches my search" action, and a limit to guard against picking by mistake?
  Owner: the owner.
- [ ] Solution ideas, not decided: a search box; a "picked" row with a remove button on each; audience groups folded by
  default with "select all in this group"; loading in parts only if the target needs it.

## Acceptance
- With 300 channels in a Space, a sender can find and pick three named channels without scrolling a long list, and can see
  and remove their picks at any time.
- With 3 channels the picker is no more work than today.
- Sending to the picked channels reaches exactly those channels (same behaviour and test as today).
