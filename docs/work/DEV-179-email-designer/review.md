# Review: DEV-179 email designer

## PR 750 (PR 1 of 6: designs, renderer, picture upload)

`/code-review high 750`

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | The picture upload read the whole body before checking its size | Important | Fixed: a body limit on the route, as the logo and picture routes have; test added |
| 2 | Copying a design with a long name always produced the same name, so a second copy failed | Important | Fixed: the base name is shortened before the number is added; test added |
| 3 | Header text colour ignored a background picture, so it could be dark on dark | Nit | Fixed: behind a picture with no colour chosen the band falls back to a dark colour, so the light text is readable; test added |
| 4 | `createDesign` compared against a copy of the "add channels" message | Nit | Fixed: uses the exported constant |
| 5 | The extra (space, name) index is not used | Nit | Fixed: dropped from the migration and schema (never applied outside a local database) |
| 6 | The size limit is only a `tooLarge` flag until PR 2; `TOO_LARGE_MESSAGE` is unused | Nit | Accepted: the refusal on approve and send is step 6 of the plan (PR 2), stated in the PR description |
| 7 | Tests unstubbed environment variables at the end of a test body | Nit | Fixed: `afterEach` |

## PR 751 (PR 2 of 6: choose a design for an announcement and send it)

`/code-review high 751`

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | Changing only the sign-off cleared `emailDesignId`, so the screens lost which saved design was chosen | Important | Fixed: a sign-off-only change leaves the link alone; test asserts it |
| 2 | Clearing the sign-off on a draft with no design was refused | Nit | Fixed: an empty sign-off is a no-op; only a typed one needs a design; test added |
| 3 | The size check ignores a partner's language version | Nit | Later: issue #752 |
| 4 | The hidden preview line is gone from designed emails | Nit | Accepted: the layout is built before the message is known; logged in the plan's deviations and the PR description |
| 5 | Text like `%%SUBJECT%%` in a footer or sign-off was filled in | Nit | Fixed: the design's header and footer text and the sign-off refuse text between double percent signs, with a plain message; test added |
| 6 | The api and worker marker copies could drift | Nit | Fixed: a worker test fails when the two files differ |
| 7 | A too-large email reached the person as "Error: ..." | Nit | Fixed: it is raised as a `RecipientError`, which is shown as the bare message |
