---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-28
branch: feat/dev-179-email-designer
---

# Plan: Email designer

We build the designer in three phases and six pull requests. First the server side: saved designs for a Space and one renderer that
turns a design into email HTML and a plain-text copy. Then the announcement uses a chosen design when it is previewed, test-sent and
sent. Then the screens: a Designs page, the design picker and the sign-off box in the composer. Phase 1 can be released after that.
Phase 2 adds blocks and the table block, first in the renderer, then in the editor. Phase 3 adds a Space image library and a
saved personal signature. Until a person chooses a design, every email is exactly what it is today.

## Execution detail

### Files that change
- `api/migrations/0133_email_designs.sql` (new, number is the next free at build time): `email_designs`, and the two announcement columns.
- `api/src/db/schema.ts` and the worker's copy (modified): the new table and columns.
- `api/src/services/email-design/{schema,render,text,size,substitute}.ts` (new): Zod design types, design to MJML to HTML, plain text, size check, per-recipient markers.
- `api/src/repositories/email-designs.ts` (new): queries, all with `orgId` and Space.
- `api/src/services/email-designs.ts` (new): create, edit, copy, delete, preview, image upload rules.
- `api/src/routes/email-designs.ts` (new): HTTP only; mounted in `api/src/app.ts` (modified).
- `api/src/services/announcement.ts`, `api/src/routes/announcements.ts` (modified): take `emailDesign` and `emailDesignId`; write the email variant through the renderer at format, test send and approval; 422 over the size limit.
- `worker/src/senders/email.ts`, `worker/src/processors/*` (modified): send the stored HTML, fill the per-recipient markers; unchanged path when no design.
- `api/package.json` (modified): `mjml` pinned.
- `web/src/app/(app)/designs/` (new): list, copy, rename, delete; `web/src/components/EmailDesignEditor.tsx`, `EmailDesignPicker.tsx`, `EmailPreview.tsx` (new); the composer page and `SettingsNav` or main nav (modified).
- Phase 2: `api/src/services/email-design/blocks/*` (new, one file per block), table paste and CSV parsing (new), `web/src/components/email-blocks/*` (new).
- Phase 3: `api/migrations/0134_email_images.sql` and the image library routes and screens (new); a saved signature table (new).
- `SAAS_PRD.md` composer section and 47.12, `CLAUDE.md` data model, `docs/adr/0038-...` and its index (modified).
- Tests: `email-design-schema`, `email-design-render`, `email-design-routes` (role matrix, unseen Space, preview, images), `announcement-email-design`, `announcement-routes-unseen-space` (list extended), worker `email-design-sender`, web `email-design-editor`, `email-design-picker`.

### Order of work
Phase 1
1. Open the app in the browser and look at the current composer and email preview before changing anything. Verify: screenshots noted in the PR.
2. ADR 0038 accepted and this plan approved (this commit). Verify: the ADR index lists 0038.
3. Migration 0133 with DOWN. Verify: up, down, up on a throwaway Postgres; replay on an empty database.
4. Design schema and the renderer: design to MJML to HTML, plain text, size, markers, with a fixture per case (colours, logo, header and footer image, empty signature, long text, merge fields, unsafe input). Verify: `npm test -- email-design-render`, and a test that user text containing markup, scripts or a bad colour is escaped or refused.
5. Repository, service and routes for designs and preview and image upload, with the role matrix. Verify: matrix test calls each route as each role, both the refused and the success path; a design in another Space or organisation answers 404.
6. Announcement fields and wiring: snapshot a design onto the announcement, render the email variant at format, test send and approval, reject over 100 KB. Verify: a scheduled email does not change when its saved design is edited or deleted; no design gives byte-for-byte today's email (a regression fixture).
7. Worker: send the stored HTML, fill unsubscribe, confirmation links and merge fields; plain text. Verify: worker sender tests for both paths, and that every recipient gets their own links.
8. Web: Designs page, editor with live preview (desktop and phone, light and dark), picker and sign-off in the composer. Verify: component tests, then the whole flow in the browser (create, copy, use, change for one email, save as new, send a test, open it in Mailpit).
9. Docs: PRD, `CLAUDE.md`. Plan status stays in-progress until phase 3 lands.
Phase 2
10. Block types in the schema and renderer, the table block (header row, alignment, stripes, paste and CSV parsing), the plain-text and other-platform fallbacks, the size check on tables. Verify: render fixtures per block, a 200-row table stays under the limit or warns, and the other platforms receive aligned text.
11. Block editor in the web app: stack, reorder, remove, background colour or image, an image between blocks, table editor with paste. Verify: tests and a browser walk, including a phone-width preview.
Phase 3
12. Space image library and a saved personal signature, each with its migration and DOWN. Verify: matrix tests; an image used by a scheduled email cannot be deleted.
13. Last commit sets this plan to `done`.

### Pull requests
1. PR 1 (steps 2 to 5): migration, renderer, design routes and image upload. No screen, no change to any sent email. Gate: matrix and render tests, throwaway-database round trip.
2. PR 2 (steps 6 to 7): announcements and the worker use a chosen design. Gate: regression fixture proves no-design email is unchanged.
3. PR 3 (steps 8 to 9): the Designs page, picker, sign-off, docs. Gate: browser walk. Phase 1 is complete and can be released; a person opens a test send in Outlook on Windows, Gmail and Apple Mail first.
4. PR 4 (step 10): blocks and the table block in the renderer and routes.
5. PR 5 (step 11): block editor screens. Phase 2 is complete; the same client check before release.
6. PR 6 (steps 12 to 13): image library, saved signature, plan done.
Each PR goes through `/code-review`, with its section in `review.md`. A release needs the owner's approval.

### Risks and mitigations
- Email clients differ -> generate MJML ourselves from a small fixed block set, keep fixtures of the output, and test a real send in three clients before each release.
- Gmail clips large messages -> measure the HTML in the renderer, warn at 90 KB, refuse at 100 KB, in the API as well as the screen.
- User input as markup -> designs are validated data; text is escaped at MJML generation; colours must be hex; images must be inside the organisation's own storage folder; a test feeds hostile input.
- `mjml` brings many sub-packages and a Node version requirement -> pin the version, check it against the Node we run before step 4, and record the install size; if it cannot run on our Node, record that and fall back to our own renderer in a new ADR before going further.
- A design edited after an email is scheduled -> the announcement keeps its own snapshot (step 6 test).
- The existing Branded Reach logo and footer -> they apply only when no design is chosen (requirement 11, tested).
- Image upload without a virus scan -> accept by type and size only until ClamAV is deployed (#745), re-read the file to confirm the type, and scan when `CLAMAV_HOST` is set.
- Large pull requests -> six PRs, each safe alone, none changing what is sent until a person picks a design.

### Proof
- Tests: schema and renderer fixtures prove requirements 1, 6, 8, 9, 10, 20; the role matrix and unseen-Space tests prove 2, 3 and 21; the announcement tests prove 4, 5, 6 and 11; worker tests prove 8; block and table fixtures prove 12 to 17; the library tests prove 18 and 19.
- Manual: in the browser, create a design with a logo, header and footer; copy it; use it on an announcement; change it for one email only; send a test to Mailpit and open it; check the phone preview and dark mode; confirm a Slack or Telegram preview of the same announcement is unchanged. Before each release, open a real test send in Outlook on Windows, Gmail and Apple Mail.

## Deviations log
- 2026-12-28 (PR 1): The preview does not take a `mode` (desktop or phone). The email is responsive, so the screen shows the same HTML at two widths. It also answers 200 with a `tooLarge` flag instead of 422, so the screen can show the warning while the person is still editing; the refusal to approve a too-large email stays in PR 2.
- 2026-12-28 (PR 1): The picture upload takes the Space as `?spaceId=` in the address, not in the form, so the role check runs before the file is read (and the role matrix can prove it).
- 2026-12-28 (PR 1): The migration also turns on row-level security with a policy and the `channelops_app` grant for `email_designs`, as every table with an `org_id` must (`tenant-rls.test.ts` found it).
- 2026-12-28 (PR 1): A design has a `font` (sans or serif) and an optional text colour for the header and the footer, so text stays readable on a dark band. `mjml` is pinned at 5.4.1 and has no type declarations, so `src/types/mjml.d.ts` declares the one function used.
- 2026-12-28 (PR 1, CI): The security scan (Trivy) reported five HIGH findings in the dependencies `mjml` brings (`domutils` 2.8.0 and 3.2.2, `parse5` 7.3.0), and the api job ran past its 15 minutes because loading `mjml` at start made every test file slower. The api now pins `domutils` 4.1.0 and `parse5` 8.1.1 with `overrides` (the fixed versions; the renderer tests pass on them), and `mjml` is loaded on first use. No scan exception was added.
- 2026-12-28 (PR 2): The api stores the layout in the email Preview (`variants.payload.design`) as two renders with markers (one without and one with the confirmation button), not the finished HTML. The worker fills in each recipient's subject, message, organisation name and links in one pass, because merge fields, language versions, tracked links and confirmation links are only known at send time. An announcement with no design sends exactly as before.
- 2026-12-28 (PR 2): The request carries `emailDesignId` and `emailSignature`, not a whole design. The api copies the saved design into the announcement itself, so a person cannot send a design that was never saved, and a sign-off without a design is refused in plain words. The worker keeps its own copy of the marker code (`worker/src/lib/email-design-markers.ts`), as apps are self-contained.
- 2026-12-28 (PR 2): The hidden preview line (`mj-preview`) was dropped from the renderer, since the layout is built before the message is known. An email that is too large is refused at test send and at submit, checked as the largest it can become (with the confirmation button); links the worker adds for click tracking are not counted. A design replaces the Branded Reach logo, header and footer text for that email. `GET /api/announcements/:id/variants` no longer returns the stored layout, which the screens do not use.
- 2026-12-28 (PR 3): The Designs page is `/designs` ("Email designs" under Tools in the sidebar), not a Settings page, because Drafters make designs and Settings is for admins. The picture field of the branding look takes upload rules, so a design's pictures are upload-only (PNG, JPG, GIF, WebP, 5 MB) with no box for a pasted address, which the api would refuse. The composer shows the designed email under the picker ("See how the email will look") rather than in the right-hand Live preview, which stays a plain-text preview for every platform; an empty title or message shows sample words. A design that is not in the chosen Space's list is dropped from the draft when the Space changes.
- 2026-12-28 (follow-up to PR 3, after owner feedback that the designs looked amateur): the email layout is refined (centred header and footer bands, a short accent rule above the heading, larger heading, rounded button, a softer sign-off set off by a thin line, a soft card border) and New design opens a gallery of six curated looks (Editorial, Midnight, Clean slate, Forest, Sunrise, Monochrome) with Start blank as the other choice. A look is only starting colours and lettering; saved designs have the same shape as before, so there is no api contract or migration change.
- 2026-12-28 (follow-up to PR 3, owner feedback that the editor looked cluttered and the middle column was too long): the design editor is grouped into cards and shows one section at a time in three tabs (Look, Top, Bottom). The logo moved into the Top tab; each band has a None / Colour / Picture choice instead of a checkbox and an always-visible upload box; the preview stays in view. A coloured band with no text now renders. No api contract change.
- 2026-12-28 (PR 4): Blocks live in the design (`content.blocks`, default none, so every saved design stays valid) and so in an announcement's own copy of it; the composer message is a `message` block the person can place, and goes first when no block places it. Each block is one section of the email; columns stack on a phone. A table is drawn with short markup (alignment and stripes as attributes) so 200 short rows (3 columns) is about 97 KB, a size warning but still sent; longer cells are refused by the existing 100 KB rule. Paste (tabs) and CSV reading are `parseTable` in the api for now; the screen that uses them is PR 5. The aligned-text form for other platforms (`tableAsText`, `blocksAsText`) is written and tested, but is not yet added to their messages: nobody can make a block until PR 5, so that wiring ships with the editor.
- 2026-12-28 (PR 5): The block editor is the Body tab of the design editor (Look, Top, Body, Bottom). Blocks are edited in a saved design, not in the composer, since the composer takes a design as it is; a person who wants different blocks for one email copies the design and changes the copy. The aligned text for other platforms is added when the announcement is formatted (`formatAnnouncement`), so a design chosen after formatting reaches them at the next format. The editor column is 460 px wide so a table of names fits.
- 2026-12-28 (PR 5, review): the api copy of `parseTable` was removed, since paste and CSV reading run in the browser (`web/src/lib/email-blocks.ts`) and nothing in the api used it; the api keeps the aligned text (`tableAsText`). Choosing, changing or removing a design now also rebuilds the other platforms' Previews when the blocks they get as text changed, so a removed table does not stay in a Slack message.

- PR 5, after the owner called the block editor cluttered: each block is a compact row (name and a short summary, opened by a click, a new block opens), move and remove are small buttons in one line, columns stack one under another instead of side by side, a table's spreadsheet and CSV fill sits in a closed section. No change to what is stored or rendered.

- PR 5, preview width: the Computer preview was shrunk to the width of its panel, so columns stacked as on a phone. The frame now renders at 640 px and is scaled down to fit.

- PR 5, columns editor: the owner could not follow the nested columns, so the editor draws them as boxes side by side with one line of explanation, hides the background, spacing and alignment fields inside a box, and keeps only remove on an item in a box. What is stored and rendered is unchanged.

- PR 5, room for the editor: the list of designs can be hidden (a narrow button stays to bring it back) and the editor column is 540 px instead of 460 px.

- PR 5, choosing a design: the drop-down in the composer is a row of small pictures of each design (colours, top and bottom bands) with its name; the list toggle is its own component to stay under the lint ceiling.
- The design picker in the composer folds to the chosen design and has a search box, so a long list of designs stays manageable.
- PR 6: removing a library picture deletes its row only; the stored file stays because a sent email may still show it. A picture field reaches the library through a React context holding the Space, so the editor components take no new props.
