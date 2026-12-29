---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-28
---

# Spec: Email designer for announcement emails

People in a Space keep a library of saved email designs (colours, logo, header, footer) and pick one, or start new, for each
announcement email. Later they build the body from blocks: text, image, button, divider, columns and a table of names. A signature
is added by the sender on each email, or left out. The email is rendered once when the announcement is approved, so the preview, the
test send and the real send match. Other platforms keep their own formatting.

## Requirements
Phase 1 (first release):
1. A Space has a Designs library. A design has a name, a colour for the page background, the card, the accent (buttons and links)
   and the text, an optional logo, and a header and a footer, each with a text, a background colour or an image.
2. Everyone in a Space sees that Space's designs. A Drafter, Operator or Space Admin creates a design; the maker or a Space Admin
   edits or deletes it. A Viewer can only look. A design in a Space the caller cannot see answers 404 (ADR 0028).
3. A design can be copied. The copy is a new design in the same Space and starts with the name "Copy of <name>".
4. In the composer a person chooses "Email design": none (today's look), or one of the Space's designs. They may change it for this
   email only; the saved design changes only when they choose "Save changes to this design" or "Save as a new design".
5. A signature is optional text on each email. The sender types it for the email (a person may paste the same each time; keeping a
   personal one to reuse is phase 3). It is not stored in a design and nothing is added when it is empty.
6. The email the recipient gets is rendered from the announcement's own copy of the design (a snapshot taken when the email is set
   up). Editing or deleting the saved design later never changes a scheduled or sent email.
7. The preview shows the email at desktop and at phone width, in light and in dark mode, using the same renderer that sends. The
   existing "Send test" goes through the same renderer.
8. The email always has a plain-text copy, and still has the unsubscribe link, the confirmation links and the merge fields.
9. The preview warns when the finished HTML is over 90 KB (Gmail clips about 102 KB) and refuses to send over 100 KB with a plain
   message. The same check applies in the API, not only in the screen.
10. A logo or header image must be an image in this organisation's own file storage. Any other address is refused.
11. When no design is chosen the email is exactly what is sent today, including the existing Branded Reach logo and footer settings.
    When a design is chosen, the design's header and footer replace those two settings for that email.

Phase 2:
12. The body can be built from blocks the person stacks, reorders and removes: text, image, button, divider, spacer, two or three
    columns and a table. Each has its own background colour or image, spacing and alignment. An image can sit between any blocks.
13. A table block has a header row (optional), up to 8 columns and 200 rows, an alignment for each column, and optional striped
    rows. It is filled by typing, by pasting from a spreadsheet, or by importing a CSV file. Cell content is plain text and links.
14. On a phone a table of more than 4 columns scrolls sideways inside the email; one of 4 or fewer stays at full width.
15. For every other platform a table is sent as aligned plain text (one line per row) and an image as its alt text with its address.
    The preview tells the person what each other platform will receive.
16. Blocks are saved in a design as well, so a design can include a layout, and "Save as a new design" keeps the blocks.
17. Every image has alt text (the person may mark it decorative). A button or link address must be http or https.

Phase 3:
18. An image library for the Space: upload once, reuse in any design or email, remove (not while a scheduled email uses it).
19. A person can keep their own signature and drop it into an email.

All phases:
20. A design is stored and sent as validated data. No user input is treated as HTML, MJML or CSS. Text is escaped; colours are
    checked as hex values; fonts come from a short fixed list.
21. Nothing from one organisation, or one Space the caller cannot see, can be read, used or rendered by another.

## Design
Flow:
- Composer (web) -> design JSON (validated by Zod in the api) -> `POST /api/email-designs/preview` renders and returns HTML, text and
  size. The same function runs at approval and writes `html`, `text` and `size` into the email variant of the announcement.
- The worker takes the stored email variant, substitutes the per-recipient values (unsubscribe address, confirmation and extension
  links, merge fields) into marked places, and sends. The worker has no layout code.
- A design reaches an announcement as a snapshot (`announcements.email_design`) plus the id it came from (`email_design_id`, may be
  null after the saved design is deleted).

Renderer (`api/src/services/email-design/`):
- `schema.ts`: Zod types for a design and for a block (versioned: `version: 1`).
- `render.ts`: design + body -> MJML string we generate -> `mjml` compile -> HTML; plus `text.ts` for the plain-text copy, and the
  size check. Escaping happens when the MJML is generated.
- The renderer is a pure function, so tests compare its output without a database.
- MJML is MIT licensed. One review says MJML 5 needs Node 22 or later; the plan checks the version we run before choosing 4 or 5.

Phase 1 scope in the renderer: the design wraps today's body (the email text from the existing formatter). Phase 2 replaces that
body with blocks when a design has them.

### Data
Migration 0133 (the next free number at build time) adds:
- `email_designs`: `id`, `org_id` (FK orgs, cascade), `space_id` (NOT NULL, FK spaces, cascade), `created_by` (FK users),
  `name` (text), `content` (jsonb, the design), `created_at`, `updated_at`. Index on (`space_id`, `name`). A name is unique inside
  a Space (case-insensitive) so a copy cannot collide.
- `announcements.email_design` (jsonb, default null) and `announcements.email_design_id` (uuid, nullable, FK `email_designs`, on
  delete set null). Additive only, with a working DOWN. A signature lives in `email_design` (as `signature`) for that announcement.
- Phase 3 adds `email_images` (Space image library) in its own migration.
DOWN drops the two announcement columns and the table. No data is backfilled; null means today's look.

### Interfaces
All under `/api`, orgContext, Space-aware helpers, plain-English errors:
- `GET /email-designs?spaceId=` (paged, ADR 0030) and `GET /email-designs/:id`: any role in the Space.
- `POST /email-designs` `{ spaceId, name, content }`; `PATCH /email-designs/:id` `{ name?, content? }`; `DELETE /email-designs/:id`;
  `POST /email-designs/:id/copy`.
- `POST /email-designs/preview` `{ design, body?, mode: 'desktop' | 'phone' }` -> `{ html, text, bytes, warnings }`.
- `PATCH /announcements/:id` accepts `emailDesign` and `emailDesignId`; approval renders and stores the variant, or answers 422
  with the plain size message. The route is added to the announcement role matrix and the unseen-Space list.
- `POST /email-designs/images` (phase 1 for logo and header, then reused): multipart upload; image types PNG, JPG, GIF, WebP only
  (no SVG), 5 MB, stored under `attachments/<orgId>/designs/`. Uses the existing storage helpers and `isOrgStorageUrl`.
Web: a Designs page (list, copy, rename, delete), an editor with a live preview, the "Email design" picker in the composer, an
optional "Sign-off" box. UI words: "Designs", "Preview", "Save changes to this design", "Save as a new design". No jargon.
Env: none new. `mjml` is a new dependency of the api only.

### Role and route matrix
+---------------------------+----------------+---------------+---------+----------+----------+-------------+-----------+
| Route                     | Needs          | No membership | Viewer  | Drafter  | Operator | Space Admin | Org Admin |
+===========================+================+===============+=========+==========+==========+=============+===========+
| GET /email-designs, GET   | see the Space  | 404           | allowed | allowed  | allowed  | allowed     | allowed   |
| /:id                      |                |               |         |          |          |             |           |
+---------------------------+----------------+---------------+---------+----------+----------+-------------+-----------+
| POST /email-designs, POST | Drafter in the | 404           | refused | allowed  | allowed  | allowed     | allowed   |
| /:id/copy                 | Space          |               |         |          |          |             |           |
+---------------------------+----------------+---------------+---------+----------+----------+-------------+-----------+
| PATCH, DELETE             | maker, or      | 404           | refused | own only | own only | allowed     | allowed   |
| /email-designs/:id        | Space Admin    |               |         |          |          |             |           |
+---------------------------+----------------+---------------+---------+----------+----------+-------------+-----------+
| POST                      | Drafter in the | 404           | refused | allowed  | allowed  | allowed     | allowed   |
| /email-designs/preview    | Space          |               |         |          |          |             |           |
+---------------------------+----------------+---------------+---------+----------+----------+-------------+-----------+
| POST                      | Drafter in the | 404           | refused | allowed  | allowed  | allowed     | allowed   |
| /email-designs/images     | Space          |               |         |          |          |             |           |
+---------------------------+----------------+---------------+---------+----------+----------+-------------+-----------+
| PATCH /announcements/:id  | as the         | 404           | refused | allowed  | allowed  | allowed     | allowed   |
| (design fields)           | announcement   |               |         |          |          |             |           |
|                           | today          |               |         |          |          |             |           |
+---------------------------+----------------+---------------+---------+----------+----------+-------------+-----------+
The matrix becomes a test that calls each route as each role before the first PR.

## Policy check
+----------------------------+--------+--------------------------------------------------------------------------------+
| Policy                     | Result | Note                                                                           |
+============================+========+================================================================================+
| Consistent with            | pass   | The composer section (8) and Branded Reach (47.12) are updated; a design       |
| SAAS_PRD.md (or the        |        | replaces that logo and footer for the email it is chosen on                    |
| departure is stated)       |        |                                                                                |
+----------------------------+--------+--------------------------------------------------------------------------------+
| Locked stack and accepted  | pass   | New dependency `mjml` in the api; ADR 0038 records it. ADR 0036 is carried     |
| ADRs not contradicted, or  |        | out, not changed                                                               |
| a new ADR                  |        |                                                                                |
+----------------------------+--------+--------------------------------------------------------------------------------+
| CLAUDE.md product rules    | pass   | Plain language; one variant per platform rendered once; the designer is the    |
| hold                       |        | email variant only; test sends stay immediate                                  |
+----------------------------+--------+--------------------------------------------------------------------------------+
| Layering: routes HTTP      | pass   | Routes call `services/email-design/`; queries in                               |
| only, services logic,      |        | `repositories/email-designs.ts`                                                |
| repositories queries       |        |                                                                                |
+----------------------------+--------+--------------------------------------------------------------------------------+
| Migrations have a working  | pass   | Additive; round trip in a throwaway database                                   |
| DOWN and replay on an      |        |                                                                                |
| empty database             |        |                                                                                |
+----------------------------+--------+--------------------------------------------------------------------------------+
| Tenant isolation: no query | pass   | `orgId` on every query; images checked with `isOrgStorageUrl`                  |
| can return another org's   |        |                                                                                |
| rows                       |        |                                                                                |
+----------------------------+--------+--------------------------------------------------------------------------------+
| Access: a role-by-route    | pass   | Table above                                                                    |
| table names the role every |        |                                                                                |
| changing route needs       |        |                                                                                |
+----------------------------+--------+--------------------------------------------------------------------------------+
| Secrets stay out of code,  | pass   | None new                                                                       |
| logs, images, telemetry;   |        |                                                                                |
| new env vars in            |        |                                                                                |
| .env.example               |        |                                                                                |
+----------------------------+--------+--------------------------------------------------------------------------------+
| API contract change: api   | pass   | New routes and fields; release api, worker, web, admin together                |
| and web released together  |        |                                                                                |
+----------------------------+--------+--------------------------------------------------------------------------------+
| CLAUDE.md, deploy docs and | pass   | PRD composer and 47.12, `CLAUDE.md` data model; no deploy change unless the    |
| the PRD updated in this    |        | Node version changes                                                           |
| unit                       |        |                                                                                |
+----------------------------+--------+--------------------------------------------------------------------------------+
| Decision made or changed   | yes    | ADR 0038 (Proposed)                                                            |
| (write the ADR now)        |        |                                                                                |
+----------------------------+--------+--------------------------------------------------------------------------------+

## Flagged concerns
- **Image safety depends on a scanner.** The owner's intent says images get a virus scan. The only scanner in the code is the ClamAV
  client from DEV-178, and no daemon is in the deploy files yet (#745). Recommendation: accept images by type and size only in
  phase 1 (PNG, JPG, GIF, WebP; the file is re-read to check it is the type it claims), and scan when ClamAV is configured. Owner to
  confirm this is acceptable.
- **Images hosted on R2 are public by address.** Anyone with the address can open a logo. That is normal for email, but it means a
  person must not upload a private image to a design. The upload screen says so.
- **Outlook and Gmail cannot be automated.** Tests check the HTML we produce; a human opens a test send in Outlook on Windows,
  Gmail and Apple Mail before each phase is released.
- **Dark mode.** Clients recolour emails differently. We set colours explicitly and the preview shows an approximation, not each
  client's behaviour.

## Open questions resolved
- Who may edit or delete a design someone else made -> the maker or a Space Admin (matrix above). Recommended.
- Does a person keep a signature of their own -> not in phase 1 (typed per email); a saved personal signature is phase 3.
- Table sources at the start -> typed and pasted from a spreadsheet first; CSV import in the same phase (13); data filled from
  ChannelOps itself is out of scope.
- Library or own renderer -> `mjml` (MIT, checked on npm), recorded in ADR 0038.
- Do transactional emails take a design -> no, announcements only; invites, approvals and reports keep today's look.
- Image library ownership -> the Space (phase 3); in phases 1 and 2 an image belongs to the design or announcement that uses it.

## Out of scope
- Free-form dragging of elements to any position; custom fonts beyond a short list; animated or interactive content.
- Tables filled from ChannelOps data (for example confirmation progress); designs shared across Spaces or the organisation.
- Designs for transactional emails; inbound reply styling; a hosted template gallery.
- Per-client rendering guarantees; automated tests in real inboxes.
