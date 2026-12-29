# Review: DEV-169

## PR #720 (`/code-review high`)

+---+----------------------------------------+-------------------------------------------------------------------------+
| # | Finding                                | Disposition                                                             |
+===+========================================+=========================================================================+
| 1 | Sender test cannot fail because of     | Fixed: also asserts the URL has no `crosspost`. The real guard for the  |
|   | this change; "no publish call" only    | channel kind is the api sync test (said in the PR)                      |
|   | backed by one call being made          |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 2 | Plan lists `review.md` but the PR had  | Fixed: this file, box ticked after the comment                          |
|   | none, and the box was unticked         |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 3 | PRD table rows no longer line up with  | Accepted: the neighbouring rows in these tables are already uneven, and |
|   | their column                           | the markdown renders correctly                                          |
+---+----------------------------------------+-------------------------------------------------------------------------+
| 4 | Existing servers get announcement      | Accepted: a sync route exists (`POST /connections/:id/sync`); a         |
|   | channels only on the next sync; only   | real-server check is for the owner and is stated under "Not verified"   |
|   | mocked fetch as proof                  |                                                                         |
+---+----------------------------------------+-------------------------------------------------------------------------+
