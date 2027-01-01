---
stage: review
status: closed
plan: ./plan.md
author: claude
created: 2027-01-01
---

# Review: Send a correction with the composer's editor, formatted for each platform

One section per pull request, appended in order. Disposition: **fix**, **accept**, **later**.

## PR #879: Corrections formatted per platform, Discord embed edit (2027-01-01)

Range reviewed: `main..feat/dev-187-correction-editor` (converters, Discord edit, processor).

### Important

- 1. `senders/discord.ts`: the edit needed to read the message first, so a bot without Read Message History failed. **fix**: the
  edit now goes ahead with a fresh embed (title lost) when the read is refused with 403; test added.
- 2. `senders/discord.ts`: assumed the first embed was the announcement. **fix**: the first rich embed is replaced, link previews
  are dropped, and a message with no embed gets the text as its content; tests added.
- 3. `processors/correction.ts`: "Only edit" sends nothing to platforms that cannot be edited and the run still reads "sent".
  **accept**: this is the accepted spec (requirement 7); the dialog (PR 2) says "Not sent" for them, and the run log now counts
  skipped channels.

### Nits

- 4. `sendsNew` hard to read. **fix**: named `editOnlyAndCannotEdit`.
- 5. Addresses with `_x_` were italicised. **fix**: bare addresses are left alone; test added.
- 6. Slack quote marker un-escaped inside fences. **fix**: quotes write `> ` directly, no global replace; test added.
- 7. One-line code fence. **fix**: pattern reads an optional language and newline; test added.
- 8. `editTargets` compares against the re-rendered source, not the sent variant. **accept**: the check only decides between an
  edit and a new message near Telegram's length limit, and a wrong guess falls back to a new message.

## PR #880: Correction dialog with the composer's editor (2027-01-01)

Range reviewed: `main..feat/dev-187-dialog` (web dialog, preview, PRD).

### Important

- 1. `correction-plan.ts`: with "Only edit" and an announcement that reached only platforms that cannot be edited, Send stayed
  enabled and nothing would go out. **fix**: Send is disabled and the dialog says the method reaches none of the channels; test added.
- 2. `correction-plan.ts`: the editable list is a second copy of the worker's, and Telegram without a rebuildable heading gets a
  new message, not an edit. **accept**: the lists match today (Mattermost and Rocket.Chat are edited in the PRD table too); the
  Telegram case is rare and the message still reaches the channel. An api-supplied plan is **later**, only if the lists drift.

### Nits

- 3. Length check compares the source, not each platform's formatted text, and has no limit for Teams, Google Chat, Mattermost,
  Line. **accept**: reuses the editor's existing limits as the spec says.
- 4. Hardcoded overlay colour. **accept**: unchanged from the modal it replaces.
- 5. No Escape to close or focus handling. **accept**: same gap as the old modal; a shared dialog fix is a separate change.
- 6. Empty delivery list right after page load shows "nothing to correct". **accept**: the page loads delivery with the
  announcement, and the button only shows once the announcement is loaded.

## PR #881: Correction dialog fits one screen (2027-01-01)

Range reviewed: `main..fix/dev-187-dialog-height`. `/code-review low` found nothing.
