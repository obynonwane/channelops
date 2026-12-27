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

Recorded below after `/code-review`.
