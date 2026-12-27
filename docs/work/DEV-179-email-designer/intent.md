---
stage: intent
status: draft
author: Obinna Johnson
created: 2026-12-28
branch: feat/dev-179-email-designer
adr: none
implements: [0036]
external_refs: ['#749', 'DEV-179']
---

# Intent: Email designer for announcement emails

## Problem
Every announcement email looks the same: plain text inside a fixed card. An organisation cannot add its colours, a header or
footer, a logo or image, a signature or a button, and it cannot send anything structured, such as a table of names with a few
details, except by typing it as plain text. An email to partners therefore does not look like it came from the organisation, and
the people who send the most email by hand (updates, lists, schedules) have the least control over how it reads.

## Proposed outcome
- An organisation sets its look once, a **brand kit**: colours, logo, a header and footer (each with a colour or an image), and a
  signature. Every announcement email uses it without further work, so the first email still takes under three minutes.
- For one email a person can build the body from **blocks** they stack and reorder: text, image, button, divider, spacer, two or
  three columns, and a **table** (for example names and details, typed in, pasted from a spreadsheet, or imported from a CSV).
  Each block can have its own background colour or image, spacing and alignment. An image can go anywhere between blocks.
- Before sending, the person sees the email at desktop and phone width, in light and dark mode, and can send a test to themselves.
- The email looks right in the common inboxes, including Outlook on Windows, and always has a readable plain-text copy.
- The same announcement sent to Slack, Telegram and the other platforms is unchanged: the designer applies to email only, and a
  table or image there is shown as plain text, so the person is told in the preview what the other platforms will get.
- Nothing a user designs can run a script, load content from outside our control, or let one organisation see another's images.

## Affected users and systems
- Users: operators and drafters (build and send), space admins and org admins (set the brand kit), partners (read the email).
- Systems:
  - web: a brand kit page in Settings, the block editor and its preview in the announcement composer, a plain-language table
    editor with paste from a spreadsheet.
  - api: brand kit and saved-design routes, image upload (Cloudflare R2, public address), the renderer that turns a saved design
    into table-based HTML with inline styles and a plain-text copy; `services/email-layout.ts`, `services/email-templates.ts`
    and `services/formatter.ts` (email variant) change.
  - worker: `senders/email.ts` sends the rendered variant; click tracking and the unsubscribe link keep working.
  - tables: a brand kit per organisation and per Space, a saved design on an announcement and on an announcement template
    (a design is data, not raw HTML), uploaded images; `announcement_templates`, `connection_brandings` (reuse where it fits).
  - `SAAS_PRD.md`: the announcement composer and email sections; `CLAUDE.md` data model.
- Governing ADRs: 0036 (email goes through a provider interface; the designer produces the message, not the provider), 0017
  (repositories and tenant scope), 0028 (a Space's rows stay in the Space), 0030 (lists are paged).

## Constraints
- One variant per platform, rendered once and fanned out; the designer is the email variant only.
- A design is stored as structured data and rendered by us. No raw HTML from a user is ever sent.
- Plain language in the UI ("Preview", not "variant"; "Brand kit" or "Your look"). Light-mode app screens, CSS variables only.
- Email-client reality: nested tables with inline styles, no positioned or free-floating elements, images with alt text, and a size
  limit with a warning (Gmail clips large messages). Dark-mode preview, and colours that keep enough contrast.
- Images served from our storage, never embedded in the body; size and type limits, a virus scan like other uploads, tenant scope.
- Every schema change is a migration with a working DOWN. Secrets stay in environment variables.
- The locked stack holds. An email-rendering library (for example MJML) may be used for the HTML if its licence and output are
  acceptable; that is decided in the spec, not here.
- Ships in several pull requests; phase 1 must be useful alone.

## Open questions
- [ ] Phase 1 scope: is the brand kit alone (colours, logo, header and footer, signature on every email) the first release? Owner: owner.
- [ ] Is the brand kit set per organisation, per Space, or both (a Space overriding the organisation)? Owner: owner.
- [ ] Should a signature belong to a person (the sender) or to the team, or both? Owner: owner.
- [ ] Which table sources matter at the start: typed, pasted from a spreadsheet, CSV import? (Data filled in from ChannelOps itself, such as confirmation progress, is left for later.) Owner: owner.
- [ ] Use an existing email-rendering library, or write the renderer ourselves? A first look at MJML (licence, output in Outlook) goes in the spec. Owner: owner.
- [ ] Do transactional emails (invites, approvals, reports) also take the brand kit, or only announcements? Owner: owner.
- [ ] Image library: do uploaded images belong to the organisation (reusable in any email) or to one design? Owner: owner.

## Acceptance
- An org admin sets colours, logo, header, footer and signature once, and the next announcement email arrives with them, checked in
  at least Gmail and Outlook.
- A drafter builds an email from blocks with an image and a table of names pasted from a spreadsheet, previews it on desktop and
  phone, sends a test, and the delivered email matches the preview; the plain-text copy reads cleanly.
- The same announcement to Slack and Telegram is unchanged, and the preview says what they will receive.
