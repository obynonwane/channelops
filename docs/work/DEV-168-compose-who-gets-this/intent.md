---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-26
branch: feat/dev-168-compose-who-gets-this
adr: none
implements: []
external_refs: ["#717"]
---

# Intent: A clearer "Who gets this" on the new announcement page

## Problem
The page for writing an announcement (`/announcements/new`) looks unfinished next to the Preview and Confirm pages that follow it.
The "Send to" choice and the main button sit below a very tall message box, so they are below the fold. The Space is shown twice.
Everyone, Audiences and Specific channels are plain browser radio buttons. The channel list is a plain checkbox list with tiny grey
text, no search and no platform marks. "1 picked", "Clear all" and "One from each audience" float without a group. "Send Slack
messages through" is a bare dropdown with a long grey sentence. The owner called the section amateur and not elegant.

## Proposed outcome
- The "Who gets this" part reads as one clear, finished block that matches the Preview and Confirm pages, and is reachable without scrolling past the message box.
- Choosing who gets the message (everyone, audiences, specific channels) is obvious, easy to change, and shows what is selected at a glance.
- Picking channels is easy for a long list (search, platform marks, which audience each belongs to, how many are picked).
- Which Slack app or Telegram bot sends the message is a short, plain row, and a choice is shown only when there is one to make.
- The flow, the steps (write, preview, confirm) and what is sent do not change.

## Affected users and systems
- Users: operators and drafters writing announcements.
- Systems: web only (`web/src/app/(app)/announcements/new/page.tsx` and the components it uses); SAAS_PRD.md if it describes the Compose page. No api, worker or migration change expected.
- Governing ADRs: 0027 (who an announcement goes to is fixed at approval), 0032 (live channels need an audience), 0033 and 0034 (bots and apps, and their look).

## Constraints
- Plain language; no new words that need defining. Light mode only, app colour variables from `globals.css`, no hardcoded colours.
- No change to what the api receives or to the rules about who may send.
- Lint and duplicate ceilings do not rise.

## Open questions
- [x] (owner, 2026-12-26: accepted, yes) Should the message box get a shorter default height so "Who gets this" is visible without scrolling? Owner: Obinna. Recommendation: yes.

## Acceptance
- The owner walks Compose, Preview and Confirm in a browser and agrees the Compose page now looks as finished as the other two.
- A message can still be sent to everyone, to audiences, and to specific channels, as before.
