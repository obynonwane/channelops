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

## PR 753 (PR 3 of 6: designs page, design picker and real email preview)

`/code-review high 753`

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | Every draft save re-copied the saved design, so a later edit of the design changed an email already drafted | Important | Fixed: the design is sent again only when the choice changed; otherwise only the sign-off; tests added |
| 2 | A design missing from the list (deleted, failed list, more than one page) was dropped and the next save wiped it | Important | Fixed: a draft whose saved design is gone shows "The design this draft already has" and keeps it; a failed or partial list drops nothing; tests added |
| 3 | Continuing a draft of another Space cleared its design before that Space's list had loaded | Important | Fixed: the list remembers which Space it was fetched for; test added |
| 4 | "New design" took a name by counting, which clashes after a delete | Important | Fixed: the lowest unused number; test added |
| 5 | A name with trailing spaces left "not saved" showing for good | Nit | Fixed: compared trimmed; test added |
| 6 | A half-typed colour code went to the preview and showed an error | Nit | Fixed: sent only when complete, the box is marked while it is not; test added |
| 7 | The composer preview is built from the text as written, not the formatted text | Nit | Fixed in words: the preview says formatting such as bold is applied when the message is reviewed |
| 8 | `DesignWorkbench` had no test | Nit | Fixed: `design-workbench.test.tsx` |

## PR 754: elegant layout and looks gallery

`/code-review high 754`, fixed in the second commit.

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | The gallery stayed open when a saved design was picked in the list or the Space changed | Important | Fixed: both close it |
| 2 | Opening the gallery unmounted the workbench and lost unsaved edits | Important | Fixed: the workbench stays mounted and hidden |
| 3 | Footer text on a light page was a mid-grey below 4.5:1 | Important | Fixed: the blend is 0.3, so it is darker |
| 4 | No test for `mix` | Nit | Fixed |
| 5 | The looks test allowed a link colour at 3:1 (Sunrise was 4.3:1) | Nit | Fixed: floor 4.5, Sunrise darkened |
| 6 | The blank name was a literal in two files | Nit | Fixed: one exported constant |
| 7 | Header and footer text forced to capitals | Nit | Fixed: removed, the customer's text is shown as written |
| 8 | A comment narrated intent in `email-looks.ts` | Nit | Fixed: removed |

## PR 755: tidier design editor with tabs

`/code-review high 755`, fixed in the second commit.

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | The Picture choice vanished when the picture was removed or the tab changed | Important | Fixed: the choice is kept in the editor, not in the tab |
| 2 | Picture kept a hidden colour the screen did not show | Nit | Fixed: Picture clears the colour |
| 3 | The sticky preview could hide the lower part of a tall email | Nit | Fixed: it scrolls inside the window height |
| 4 | Tabs lacked a panel link and roving focus | Nit | Fixed: panel role and link, one tab stop |
| 5 | No tests for None, Picture, picture removal | Nit | Fixed |
| 6 | No test for a coloured footer or an empty band | Nit | Fixed |
| 7 | Top and Bottom tabs not checked in a browser | Nit | Fixed: both opened in the app before review (None; Colour was checked on the earlier layout) |

## PR 756: blocks and a table in the email design

`/code-review high 756`, fixed in the second commit.

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | An address in a text block took the quote or bracket next to it into the link | Important | Fixed: the raw text is split on addresses, then escaped |
| 2 | A table of 5 to 8 columns always scrolled, even on a desktop | Important | Fixed: the minimum width is 80 px a column |
| 3 | No total size limit on blocks | Important | Fixed: a 200 000 character cap on blocks and a 1 MB body limit on the design routes |
| 4 | A button or link address could hold marker text | Nit | Fixed: refused, as for other text |
| 5 | `parseTable` failed on a huge paste and chose the separator from the whole text | Nit | Fixed |
| 6 | The plain-text email left out where an image leads | Nit | Fixed; a picture with no description (and not decoration) is refused |
| 7 | No test on the stored layout path | Nit | Fixed: a shells test and a PATCH case with a picture in columns |
| 8 | Comments that restate the code | Nit | Fixed |

## PR 757: block editor

`/code-review high 757`, fixed in the second commit.

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | Other platforms' Previews kept an old table when the design changed | Important | Fixed: a design change rebuilds them when the blocks as text changed; test through the PATCH route |
| 2 | The test for other platforms did not call the real code | Important | Fixed: it goes through the route with a Slack Preview and checks the email text is unchanged |
| 3 | A table cell with backticks ended the code block early | Nit | Fixed: the fence is longer than any run in the cell |
| 4 | Other platforms ignored block order | Nit | Fixed: the message sits where its block sits |
| 5 | Blocks keyed by position kept paste text and the fold open on the wrong block after a move | Nit | Accepted: the state is only an unsent paste box and an open fold; keys now include the type |
| 6 | Three to two columns lost the third column | Nit | Fixed: the dropped column comes back |
| 7 | Table columns lined up by code units | Nit | Fixed: by letters (wide East Asian characters can still drift in a code block) |
| 8 | A second CSV parser in the api | Nit | Fixed: the api copy and its tests were removed |
| 9 | Move and Remove buttons had no per-block names | Nit | Fixed: each says which block it is for |


## PR 758: picture library and saved sign-off

`/code-review high 758`, fixed in the second commit.

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | The library showed only the newest 100 pictures | Important | Fixed: pages of 48 with "Show more pictures" |
| 2 | "Your pictures" did not refresh after an upload and kept the old Space's pictures while another loaded | Nit | Fixed: it reloads when opened and clears on a Space change |
| 3 | Every member sees Remove, though only the maker and Space Admins may | Nit | Later: #759 (the refusal is a plain message) |
| 4 | A blank sign-off was accepted by the api | Nit | Fixed: trimmed before the length check, with a test |
| 5 | A failed email could be retried after its picture was removed | Nit | Fixed: failed emails count as waiting (no dedicated test; one word in the status list) |
| 6 | The in-use check searches all designs and unsent emails of the org | Nit | Later: #759 |
