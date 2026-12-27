# Review: DEV-169

## PR #720 (`/code-review high`)

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | Sender test cannot fail because of this change; "no publish call" only backed by one call being made | Fixed: also asserts the URL has no `crosspost`. The real guard for the channel kind is the api sync test (said in the PR) |
| 2 | Plan lists `review.md` but the PR had none, and the box was unticked | Fixed: this file, box ticked after the comment |
| 3 | PRD table rows no longer line up with their column | Accepted: the neighbouring rows in these tables are already uneven, and the markdown renders correctly |
| 4 | Existing servers get announcement channels only on the next sync; only mocked fetch as proof | Accepted: a sync route exists (`POST /connections/:id/sync`); a real-server check is for the owner and is stated under "Not verified" |
