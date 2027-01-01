---
stage: intent
status: accepted
author: claude
created: 2027-01-01
branch: feat/dev-187-correction-editor
adr: none
implements: []
external_refs: ["#878"]
---

# Intent: Send a correction with the composer's editor, formatted for each platform

## Problem
The "Send a correction" dialog is a plain text box. An operator cannot add a link or use the formatting tools they had when
writing the announcement. The corrected text is also sent exactly as typed, so `**bold**` appears as stars on Slack,
Telegram and Discord, where a new announcement would have been formatted for each platform. On Discord the edit changes the
text above the message, not the embed the announcement was sent in, so the old wording stays visible. With the default
method ("Both") every Slack, Telegram and Discord channel also gets a second "CORRECTION:" message on top of the edit.

## Proposed outcome
- The dialog opens with the same editor as creating an announcement (toolbar, links, live character counts for the connected
  platforms), pre-filled with the text that was sent.
- A correction is formatted for each platform the way the original was, so Slack, Telegram and Discord read as a new
  announcement would, and an edited Discord message shows the corrected text in its embed.
- The operator sees what will happen per platform before sending: which channels are edited in place and which get a follow-up.
- Slack, Telegram and Discord are corrected as described, including in forum and media posts on Discord.

## Affected users and systems
- Users: operators sending corrections; partners reading them.
- Systems: web (announcement page dialog, `MessageEditor`), api (`POST /api/announcements/:id/correct`, formatter), worker
  (`processors/correction.ts`, `senders/discord.ts`, Telegram and Slack edit paths), `correction_log`, SAAS_PRD.md corrections section.
- Governing ADRs: none found that cover corrections; AI credits follow the existing formatter rules (ADR 0020, 0029).

## Constraints
- Plain language in the dialog. Tokens stay encrypted and are never logged.
- The Confirm button and the ✅ reaction on Discord, Slack's button and Telegram's button must survive an edit.
- Formatting by the AI costs credits as it does for a new announcement; a failure falls back to the typed text.
- Releases and deploys stay the owner's.

## Open questions
- [x] Should a correction be re-formatted for each platform by the same AI step as a new announcement (costs credits, takes a
  few seconds), or by fixed rules that turn the editor's markup into each platform's (free, instant, less polished)?
  Recommended: fixed rules first, because a correction is usually a small change and must never be blocked by credits.
  Owner: owner.
- [x] With the default "Both", should Slack, Telegram and Discord get only the in-place edit, and the "CORRECTION:" follow-up
  go only to platforms that cannot edit? Recommended: yes; today those three platforms get both, which reads as a duplicate.
  Owner: owner.
- [x] Should the operator see a preview per platform before sending? Recommended: yes, a short list of "Edited in place" and
  "Follow-up message" per channel group, not a full rendering. Owner: owner.
- [x] Should the edited message say it was corrected (for example a small "Corrected" note)? Recommended: no note in the
  message; the operator can add words in the text itself. Owner: owner.

## Acceptance
- On a sent announcement, Send a correction opens the composer's editor with the original text; adding a link and bold text
  and sending edits the messages on Slack, Telegram and Discord with the links and bold text rendered natively, and the
  Discord embed shows the new text.
- A channel is not sent both an edit and a "CORRECTION:" message unless the owner chooses that.
