# 0038. An email design is stored as data and rendered once by us, with MJML

- Status: Proposed
- Date: 2026-12-28
- Issue: #749

## Context
Announcement emails are a fixed card built from the message text. Organisations want their own look (colours, logo, header,
footer, images, buttons, tables) that they can save and reuse. Email clients ignore most modern CSS, so a layout must be nested
tables with inline styles, and a background image needs special markup for Outlook on Windows. The product rule is one variant per
platform, rendered once and fanned out; other platforms cannot show a table or an image in the body.

## Decision
- A design is structured data (JSON validated by Zod), never HTML. A user's input is values (text, colours, addresses of images in
  our own storage), not markup, so nothing a user writes can run a script or load content from outside our control.
- The api renders a design into the email variant once, when the announcement is approved, and stores the finished HTML and a
  plain-text copy in the email variant. The worker only fills the per-recipient values (unsubscribe, confirmation links, merge
  fields) and sends. The preview and the test send use the same renderer.
- The renderer turns our blocks into MJML that we generate, then compiles it with the `mjml` package (MIT licence). A user never
  supplies MJML.
- An announcement keeps its own copy of the design it used. Changing or deleting a saved design never changes an email that is
  scheduled or sent.
- A design belongs to one Space. Everyone in the Space sees it (ADR 0028 applies).
- The other platforms keep their own formatting from the source text. A table or image block is shown there as plain text.

## Consequences
- Rendering lives in the api only; the worker gains no copy of the layout code.
- A new dependency (`mjml`, with its own sub-packages) in the api. It must be pinned, and its Node version requirement checked.
- The saved design is a versioned format; a later block type is an addition, and an old design keeps rendering.
- Gmail clips a message over about 102 KB of HTML, so the renderer measures the output and the preview warns.
- Outlook, Gmail and Apple Mail need a manual look at each release of the renderer; automated tests check the HTML, not a client.

## Alternatives considered
- **Write the table layout ourselves.** No dependency and full control, and fine for text and tables, but Outlook background images
  (VML), responsive columns and the many client quirks would be ours to maintain.
- **Store raw HTML from a visual editor library.** Fastest to start, but it lets markup through, needs sanitising on every send, and
  ties the saved designs to one editor.
- **A hosted email builder.** Customer content would sit with a third party, against how this product holds data.
