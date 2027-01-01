---
stage: review
status: open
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
