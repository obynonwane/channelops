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
