---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-094-first-time-experience
adr: none
implements: []
external_refs: ["#370", "#368 (PR #369)", "SAAS_PRD.md sections 7, 7.0, 7.0.2, 7.0.3 (Progressive Onboarding)", "SAAS_PRD.md first-value rule (under three minutes)"]
---

# Intent: First-time experience, from sign-up to a sent message

## Problem
The owner signed up as a new customer, connected a Telegram group and tried to send. The message failed with "No channels connected to this space". The Channels page said no channels were connected, while the setup checklist had already ticked "Connect a channel". The connected group was in no space, and nothing had told the person that a space exists or that it mattered; the app let them get as far as writing a whole message before saying so. Spaces, Partners and Segments also sit in the sidebar with no explanation of what they are or whether they are needed. On a wide screen the Channels and Partners pages put their content at the left and leave the right side empty. A new customer feels all of this on day one.

`SAAS_PRD.md` sections 7, 7.0 and 7.0.2 describe the intended experience: the word "Space" never appears in onboarding, every channel added in onboarding joins the first context automatically, and nothing else is required before the first send (connect a channel, write a message, send a test). The app does not follow it. Those sections also still name "Growth+" and other plan tiers, which ADR 0020 replaced with one seat plan, so the PRD text needs updating in this unit too.

The part of this that came from a channel being in no space was fixed on its own in PR #369 (#368): when an organisation has exactly one space, a channel with no space is put in it. That PR was merged on 2026-12-20. It does not decide what happens with several spaces (question 7).

## Proposed outcome
A new person goes from sign-up to a sent test message without meeting a term nobody has explained and without a dead end. When something must happen before a send, the person finds out at that point, in plain words, with the next step in reach, and not after writing the message. The person is never left guessing whether Spaces, Partners or Segments are needed. The pages they use before the first send look finished on a wide screen.

## Affected users and systems
- Users: a new customer (the person who signs up and connects the first channel); later, any operator who writes a first announcement.
- Systems: web (sidebar, setup checklist, org setup, channels, compose, partners, segments, spaces pages, layout of the app screens); api (error messages from announcements; where the first space comes from); `SAAS_PRD.md` sections 7, 7.0 (first channel added), 7.0.2 (first context) and the first-value rule, which also need their plan-tier wording brought in line with ADR 0020.
- Governing ADRs: 0017 (layering), 0020 (seats and credits, for what a trial shows). The "plain language" and "Space hidden during onboarding" rules in `CLAUDE.md`.
- Merged separately: #368 (PR #369): a channel connected with no space joins the organisation's only space when there is exactly one.

## Constraints
- Plain language in every word a customer sees ("Variant", "Ack" and similar words stay out). `CLAUDE.md` and the PRD say "Space" stays hidden during onboarding until a second team joins; question 1 asks whether that rule stays.
- First value in under three minutes, measured from account creation to the first successful test send (the PRD test).
- Existing customers with several spaces must not lose access to them.
- App screens are light-only; check in a browser (light mode) for every page changed.
- Web and api changes that touch the same error or flow are released together.

## Open questions
- [x] Spaces: hide them until a second team exists, as the PRD says, or keep them visible with a one-line explanation? Owner: Obinna Johnson
  Decision (owner, 2026-12-20): hide Spaces until a second team exists, as the PRD and `CLAUDE.md` say.
- [x] The PRD's step 0.5 asks "What will you be sending announcements about?" and uses the answer as the first Space's name. Today sign-up asks for an organisation name and a sender display name. Should the PRD step be built, or replaced by what exists? Owner: Obinna Johnson
  Decision: replace the PRD step with today's organisation-name step, and update the PRD to match.
- [x] Partners and Segments: shown from day one, shown after the first channel is connected, or only when asked for? What is the one-line explanation each needs? Note: PRD 7.0's success screen after the first channel shows a Partner name, so hiding Partners changes that screen. Owner: Obinna Johnson
  Decision: show Partners and Segments after the first channel is connected, marked optional, each with a one-line explanation.
- [x] What must be true before the first send (a channel is connected and usable in the space the person writes in; an email address is verified; the PRD's test-first step; something else), and where does the app ask for each? The owner's run hit the first of these; the rest are unknown. Owner: Obinna Johnson
  Decision: a usable channel in the space the person writes in is required, and the app says so before they write; everything else stays optional for now.
- [x] The setup checklist ticks "Connect a channel" when the organisation has one. Should it tick only when the channel can be used in the space the person is working in? Owner: Obinna Johnson
  Decision: yes, tick only when the channel is usable in the working space.
- [x] Layout: centre the content, fill the width, or cap it at a width, and on which pages? Owner: Obinna Johnson
  Decision: cap and centre the content at a comfortable width on every app page.
- [x] When an organisation has several spaces and connects a channel, which space gets it? PR #369 assigns nothing in that case, so the channel stays in no space. Should the app use the space the person is working in, or ask? Owner: Obinna Johnson
  Decision: use the space the person is working in. This changes what PR #369 leaves for several spaces (nothing assigned); the spec covers it.

## Acceptance
- A fresh account goes from sign-up to a sent test message in under three minutes with no unexplained term and no dead end, checked in a browser and recorded in this unit's notes.
- The Channels, Partners and Segments pages, and the compose page, look finished at the owner's screen width (about 2,576 pixels, as in the owner's screenshots) in light mode, in the way the layout question settles. The owner judges this on screen.
