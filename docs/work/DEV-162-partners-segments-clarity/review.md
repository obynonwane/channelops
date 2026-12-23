
## PR 1 (#547): api, `/code-review high`

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | Linking a channel to a partner of another Space, or to a removed partner, was allowed | Fixed: the partner must be visible and in one of the channel's Spaces, otherwise 404 |
| 2 | The tag suggestions and the linkable channels reads did not check the caller may see the Space | Fixed: both answer 404 unless the caller can see the Space (`canSeeSpace`) |
| 3 | CSV import wrote tags with no limits, so the Edit form could then be refused | Fixed: import uses the same limits (`normaliseTags`: trimmed, repeats once, 40 characters, 20 tags) |
| 4 | Suggestions counted repeats, treated capitals as different tags and could return an empty tag | Fixed: counted once per partner, case-insensitive, empty entries skipped |
| 5 | Partners imported before this change keep the email under `email`, so a data request missed them | Fixed: the data-request lookup reads both keys and erasure removes both |
| 6 | A test locks in that any member can still rename a channel | Accepted: renamed to say it is the known gap in backlog #528 |

Verified each in code before fixing. Tests added for 1, 2, 3, 4, 5. `channels-ownership.test.ts` mock partner now carries a Space (own commit).
