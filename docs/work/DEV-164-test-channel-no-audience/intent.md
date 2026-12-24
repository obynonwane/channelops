---
stage: intent
status: draft
author: Claude (for the owner)
created: 2026-12-24
branch: feat/dev-164-test-channel-no-audience
adr: none
implements: []
external_refs: ["#562", "DEV-164", "SAAS_PRD.md 47.15 Audiences", "SAAS_PRD.md 47.14 Test channels"]
---

# Intent: A test channel can be added without an audience, the same way on every platform

## Problem
Adding a channel on any platform (Slack "Select channels to import", Telegram "Add another group", and the same step for Discord, WhatsApp, Teams and the rest) says "Pick at least one audience." and will not continue without one. A test channel only receives test sends and never a real send, so an audience means nothing for it. The owner who wants a test channel must invent an audience, which then shows in audience pickers and filters. Today the owner can only make a channel a test channel after it is added (Channels page, the Live/Test label), so the audience step always comes first.

The owner found this importing a Slack channel and a Telegram group, and asked for one consistent way to add a test channel on every platform.

## Proposed outcome
- On every platform the step that picks a channel or group asks "Live or Test?" first. Live asks for an audience as it does today. Test does not.
- A test channel can exist with no audience. Making a test channel live asks for an audience at that moment.
- The way to add a test channel looks and behaves the same on every platform.
- Nothing that assumed "every channel has at least one audience" breaks when a test channel has none.

## Affected users and systems
- Users: the owner or Org Admin connecting a platform; operators who send tests.
- Systems: web (every connect and import dialog, the Channels page Live/Test menu, `AudiencePicker`); api (`audienceBodyFields` and `resolveAudienceChoice` in `services/audiences.ts`, every connector route that takes an audience, channel `env`, the Live/Test switch); queries that list or target by audience (send targets, segments, channel lists); `SAAS_PRD.md` 47.15 Audiences and 47.14 Test channels.
- Governing ADRs: 0027 (audiences: "every channel has at least one"), 0017 (repository scope), 0025 (row-level security).

## Constraints
- Plain language in the UI: "Live" and "Test", no jargon.
- The `env` gate stays: test and live never cross.
- Release rule: api and web released together.
- A change to what ADR 0027 states needs a new ADR (or a later change to it), not an edit.
- No new platform-specific behaviour: one shared step, reused everywhere.

## Open questions
- [ ] Exempt a test channel from audiences, or give it a default "Test" audience? My recommendation, accepted in chat: exempt it, and ask for an audience when it is made live. Owner: owner.
- [ ] When a live channel is made a test channel, keep its audiences or clear them? Owner: owner.
- [ ] Are there other places that count channels by audience (counts, reports, the audience page) that should show test channels separately? Found in the spec's search. Owner: owner.

## Acceptance
- Adding a Slack channel and a Telegram group as test channels needs no audience, and the same step works on every other platform.
- A live channel still cannot be added without an audience, and a test channel made live asks for one.
- Sending to Everyone, an audience or specific channels, and every channel list, still work with an audienceless test channel in the Space.
