# Review: DEV-170

## PR #725 (`/code-review high`, api and worker)

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | Names that start with a digit (saved field slugs can) were no longer filled | Fixed: names are letters, digits and underscores; shared case added; spec and PRD updated |
| 2 | A fallback was escaped twice on Slack and Telegram | Fixed: a fallback is not escaped again (the renderer already did); the shared case that expected the old result now says so |
| 3 | The check's samples showed built-in names (`partner_name` and so on) as empty while the send fills them | Fixed: samples leave built-in names out; the comment says so |
| 4 | New route not in the role matrix | Fixed: `GET /announcements/:id/fields` added for viewers |
| 5 | `fill(rawPayload.title)` assumed a string | Fixed: `?? ''` |
| 6 | Unused imports left in `channel-dispatch.ts` | Fixed: removed |
| 7 | Comment cites the work folder | Fixed: removed in both schemas |
| 8 | Comment said a web copy exists | Fixed: says api and worker |
| 9 | Worker `partners.spaceId` is nullable while the api's is not | Accepted: making it required breaks `crm-sync.ts`, which inserts partners without a Space; tracked in #724 |
| 10 | Two names that differ only by case collapse silently | Fixed: such a body is refused; test added |

## PR 2 (web)

## PR #728 (`/code-review high`, web and the moderation fix)

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | The moderation exemption let spam or a link hide in a fallback or in words typed for a field | Fixed: only the field name is exempt; the prompt says the text after `|` and the typed words are judged like the rest, and the typed words are added to what is checked. Tests added |
| 2 | Review not recorded, UI surfaces not browser-checked, plan marked done | Fixed: recorded here. The surfaces not walked (channels "Not used" note, Slack and Telegram previews, Settings, Custom fields) are named in the PR under Not verified; accepted because they are small text or untouched pages |
| 3 | A failed fields check showed nothing, and the old report stayed while the new one loaded | Fixed: the report clears first and says it could not check; test added |
| 4 | An older saved-fields response could overwrite a newer Space's | Fixed: stale guard and reset |
| 5 | Typo hint matched unrelated short names and took the first match | Fixed: one letter for names under six characters, closest wins; tests added |
| 6 | Web carried an unused third copy of the fill rule | Fixed: web keeps `findFields` and the built-in names only; the shared cases still run in the api and worker |
