# Review: DEV-170

## PR #725 (`/code-review high`, api and worker)

+----+----------------------------------------------+------------------------------------------------------------------+
| #  | Finding                                      | Disposition                                                      |
+====+==============================================+==================================================================+
| 1  | Names that start with a digit (saved field   | Fixed: names are letters, digits and underscores; shared case    |
|    | slugs can) were no longer filled             | added; spec and PRD updated                                      |
+----+----------------------------------------------+------------------------------------------------------------------+
| 2  | A fallback was escaped twice on Slack and    | Fixed: a fallback is not escaped again (the renderer already     |
|    | Telegram                                     | did); the shared case that expected the old result now says so   |
+----+----------------------------------------------+------------------------------------------------------------------+
| 3  | The check's samples showed built-in names    | Fixed: samples leave built-in names out; the comment says so     |
|    | (`partner_name` and so on) as empty while    |                                                                  |
|    | the send fills them                          |                                                                  |
+----+----------------------------------------------+------------------------------------------------------------------+
| 4  | New route not in the role matrix             | Fixed: `GET /announcements/:id/fields` added for viewers         |
+----+----------------------------------------------+------------------------------------------------------------------+
| 5  | `fill(rawPayload.title)` assumed a string    | Fixed: `?? ''`                                                   |
+----+----------------------------------------------+------------------------------------------------------------------+
| 6  | Unused imports left in `channel-dispatch.ts` | Fixed: removed                                                   |
+----+----------------------------------------------+------------------------------------------------------------------+
| 7  | Comment cites the work folder                | Fixed: removed in both schemas                                   |
+----+----------------------------------------------+------------------------------------------------------------------+
| 8  | Comment said a web copy exists               | Fixed: says api and worker                                       |
+----+----------------------------------------------+------------------------------------------------------------------+
| 9  | Worker `partners.spaceId` is nullable while  | Accepted: making it required breaks `crm-sync.ts`, which inserts |
|    | the api's is not                             | partners without a Space; tracked in #724                        |
+----+----------------------------------------------+------------------------------------------------------------------+
| 10 | Two names that differ only by case collapse  | Fixed: such a body is refused; test added                        |
|    | silently                                     |                                                                  |
+----+----------------------------------------------+------------------------------------------------------------------+

## PR 2 (web)

## PR #728 (`/code-review high`, web and the moderation fix)

+---+------------------+-----------------------------------------------------------------------------------------------+
| # | Finding          | Disposition                                                                                   |
+===+==================+===============================================================================================+
| 1 | The moderation   | Fixed: only the field name is exempt; the prompt says the text after `|` and the typed words  |
|   | exemption let    | are judged like the rest, and the typed words are added to what is checked. Tests added       |
|   | spam or a link   |                                                                                               |
|   | hide in a        |                                                                                               |
|   | fallback or in   |                                                                                               |
|   | words typed for  |                                                                                               |
|   | a field          |                                                                                               |
+---+------------------+-----------------------------------------------------------------------------------------------+
| 2 | Review not       | Fixed: recorded here. The surfaces not walked (channels "Not used" note, Slack and Telegram   |
|   | recorded, UI     | previews, Settings, Custom fields) are named in the PR under Not verified; accepted because   |
|   | surfaces not     | they are small text or untouched pages                                                        |
|   | browser-checked, |                                                                                               |
|   | plan marked done |                                                                                               |
+---+------------------+-----------------------------------------------------------------------------------------------+
| 3 | A failed fields  | Fixed: the report clears first and says it could not check; test added                        |
|   | check showed     |                                                                                               |
|   | nothing, and the |                                                                                               |
|   | old report       |                                                                                               |
|   | stayed while the |                                                                                               |
|   | new one loaded   |                                                                                               |
+---+------------------+-----------------------------------------------------------------------------------------------+
| 4 | An older         | Fixed: stale guard and reset                                                                  |
|   | saved-fields     |                                                                                               |
|   | response could   |                                                                                               |
|   | overwrite a      |                                                                                               |
|   | newer Space's    |                                                                                               |
+---+------------------+-----------------------------------------------------------------------------------------------+
| 5 | Typo hint        | Fixed: one letter for names under six characters, closest wins; tests added                   |
|   | matched          |                                                                                               |
|   | unrelated short  |                                                                                               |
|   | names and took   |                                                                                               |
|   | the first match  |                                                                                               |
+---+------------------+-----------------------------------------------------------------------------------------------+
| 6 | Web carried an   | Fixed: web keeps `findFields` and the built-in names only; the shared cases still run in the  |
|   | unused third     | api and worker                                                                                |
|   | copy of the fill |                                                                                               |
|   | rule             |                                                                                               |
+---+------------------+-----------------------------------------------------------------------------------------------+
