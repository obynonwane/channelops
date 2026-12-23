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
