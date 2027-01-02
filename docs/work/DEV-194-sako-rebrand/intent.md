---
stage: intent
status: draft
author: claude
created: 2027-01-02
branch: feat/dev-194-sako-rebrand
adr: none
implements: []
external_refs: ["#936", "SAAS_PRD.md §46.5"]
---

# Intent: Rebrand ChannelOps to Sako (getsako.app)

## Problem

The product is now called Sako and the owner has bought getsako.app and a logo kit. Everything a person sees still says
ChannelOps: the app and admin screens, the landing page, emails and notifications, the browser tab and icons, the link
preview, the public docs and the product spec. `CLAUDE.md` also locks the old burnt-orange palette (`#C84000`) and the
Fraunces heading font, which the new brand replaces. The owner, every customer and every partner who gets a message or a
link feels the mismatch.

## Proposed outcome

- Every visible "ChannelOps" reads "Sako": screens, page titles, emails and notifications, error text, the landing page,
  the public docs page, the partner portal, invite pages and "Powered by" footers.
- The Sako logo, favicons, app icons, web manifest and link preview image replace the old ones in web and admin.
- The screens use the Sako colours (Signal coral `#FF5A3C`, Ink `#141A33`, Paper `#F7F6F3`) and Sora Bold for the wordmark
  and headings, through the existing CSS variables, in light mode only.
- Links people open use `getsako.app` (and its subdomains where the product already has them), read from the existing
  settings, not typed into code.
- `CLAUDE.md`, `SAAS_PRD.md` (and its HTML), the deploy docs and `domain-names.md` say Sako and the new palette.
- The internal names stay as they are: repository, package names, `CHANNELOPS_*` variables, Docker images, database, and
  the folder names, so a running server and its configuration keep working.

## Affected users and systems

- Users: every operator, partner and customer who sees the product; the owner (domain, email sender, social handles).
- Systems: web (about 104 files mention the name; the landing page `web/src/app/page.tsx`, `web/public` icons and manifest,
  `globals.css`, fonts in `layout.tsx`), admin (5 files), api and worker (email and notification text, about 67 and 27
  files), deploy docs, `SAAS_PRD.md` and `SAAS_PRD.html` (`build_prd_html.py`), `docker-compose.yml` base-domain default.
- Governing ADRs: the locked design choices in `CLAUDE.md` (palette, Inter and Fraunces). Changing them needs a new ADR.
  ADR 0036 and 0039 (email providers) and any ADR naming a sender domain may need a "Later changes" note.

## Constraints

- First pass is visible strings and assets only. No renaming of packages, env vars, Docker images, tables, cookies or
  folders (a running server keeps working; the existing user sessions keep working).
- Light mode only for app screens. Use CSS variables from `globals.css`; no hardcoded colours.
- Plain language stays. The wording "ChannelOps" inside stored customer data (old announcements, templates) is not
  rewritten.
- Lint ceilings never rise; the duplicate-code threshold holds. Each PR passes the usual checks.
- Changing where email is sent from (a new sender domain) needs DNS and provider setup by the owner; the code reads the
  address from settings, and the default changes only when the owner says the domain is ready.
- Release order and any tag are the owner's. The logo kit README says `getsako.com`; the owner's domain is `getsako.app`.

## Open questions

- [ ] Which sender and support addresses go live on getsako.app (for example `support@`, `no-reply@`, the reply domain for
      email replies), and are they ready? Owner: owner.
- [ ] Do customers' existing custom links (partner portal, invite and acknowledgement links on `channelops.io`) keep
      working for a period, or is nothing live yet? Owner: owner.
- [ ] Sora (headings and wordmark): load it with `next/font` for headings only and keep Inter for body text? Owner: claude
      proposes this; owner confirms.
- [ ] Is the "Powered by ChannelOps" footer on partner pages to read "Powered by Sako" linking to getsako.app? Owner: owner.
- [ ] The browser tab, PWA name and the Twitter bio use "Sako"; is there a tagline to put beside the name? Owner: owner.

## Acceptance

- Searching the screens, emails and docs for "ChannelOps" finds no visible use, except inside stored customer data, code
  identifiers and the internal names listed above.
- The app, admin and landing page show the Sako logo, favicon and colours, checked in the browser in light mode.
- A shared link shows the Sako preview image; the tab and home-screen icons are Sako's.
