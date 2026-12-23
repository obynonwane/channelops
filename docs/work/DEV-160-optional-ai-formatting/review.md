# Review: AI formatting is a choice, and the customer's own formatting stays

## PR 1: api (#539)

Range: `origin/main..feat/dev-160-optional-ai-formatting`, `/code-review high`.

| # | Finding | Verdict | Disposition |
|---|---|---|---|
| 1 | The new `PUT /:id/variants/:platform` had no Space role check, so a viewer could replace text that is later sent; `improve` spends credits with no check | Confirmed | Fixed: both need drafting rights in the Space, as `PATCH` does. Tests for a viewer (403) and a drafter (200) |
| 2 | A heading containing bold (`# **Big** news`) came out garbled on Slack, Telegram, Google Chat and WhatsApp | Confirmed | Fixed: bold markers inside a heading are dropped |
| 3 | A one-line triple-backtick span was not treated as code | Confirmed (nit) | Fixed |
| 4 | Nested list items lost their indentation | Confirmed (nit) | Fixed: indentation is kept |
| 5 | A leading `>` was escaped so a Slack quote stopped being a quote | Confirmed for Slack (nit) | Fixed for Slack; elsewhere `&gt;` shows as a plain greater-than sign, which is right |
| 6 | Emphasis rules ran inside bare web addresses | Confirmed (nit) | Fixed: bare addresses are shielded like links |
| 7 | `improve` checked the AI key before the announcement, so a missing announcement got "AI is not set up" | Confirmed (nit) | Fixed: the announcement is checked first; the unused export is private |
| 8 | The route listed the platforms a second time by hand | Confirmed (nit) | Fixed: one `PLATFORMS` constant types `Platform` and feeds the route |

## PR 2: web and PRD (#540)

Range: `origin/main..feat/dev-160-improve-ui`, `/code-review high`.

| # | Finding | Verdict | Disposition |
|---|---|---|---|
| 1 | Pressing Improve a second time (or after going back from the confirm step) rebuilt "My version" from the Preview, which already held the improved text, so the customer's own text was lost and "Use my version" saved the AI text | Confirmed | Fixed: the page keeps the customer's text per platform when the Previews are built and passes it down; which version is in use is read from the current Preview. Test added |
| 2 | "Check my message" showed "Looks good" when the AI check had not run (no key or a failed call) | Confirmed | Fixed: the review route answers `checked: false` when it did not run, and the panel says it could not check. Tests in api and web |
| 3 | A failed AI review hid the send time, which needs no AI; the intro said the send time uses AI | Confirmed (nit) | Fixed: both requests settle on their own, the send time shows regardless, and the intro says only the suggestions use AI |
| 4 | Two quick choices could overwrite each other's marker | Confirmed (nit) | Fixed: there is no stored marker any more, and the choice buttons are off while a save is running |
