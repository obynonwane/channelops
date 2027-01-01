---
stage: intent
status: accepted
author: Obinna Johnson
created: 2027-01-02
branch: feat/dev-192-admin-design-stripe
adr: none
implements: []
external_refs: ["#917", "DEV-192", "#910", "DEV-191"]
---

# Intent: Admin look after the Stripe dashboard

## Problem
DEV-191 put every admin page on shared blocks, but the owner still finds the pages old and misaligned. Seen at full size in the browser (light mode, super admin):

- On every settings form the "Reason" text area and Save button sit bottom-right in a grey strip, with a large empty area to their left and nothing aligned to the fields above.
- Field grids are ragged: uneven counts per row, hints make some fields taller than their neighbours, and a select cuts its own text off ("Off: sends check and spend nothin").
- The content width differs by page (Organisations is wider than the settings pages), so the left and right edges jump while navigating.
- The Developer API card on System settings has a seam between its header and rows; many rows are label-and-value lines with small Edit buttons.
- Type is small and grey, page titles and body copy are close in weight, and every page is the same white cards on beige, so nothing leads the eye.

## Proposed outcome
The admin pages follow the Stripe dashboard's structure and feel:

- **Settings pages:** each section is a row with its title and description on the left and its form card on the right. Fields line up on one grid; the reason and Save sit together at the bottom of the card, left-aligned with the fields.
- **One content width** for every page, and one page header (title, description, actions).
- **Type and spacing:** a 14px base, darker body text, clear title/section/label sizes, more air between sections.
- **Inputs, selects, text areas:** one height and radius, full text visible, hints under the field in one style.
- **Tables:** quiet header row, no heavy borders, row hover, soft status pills.
- **Empty states and notices** stay, restyled to match.
- Checked at full size in the browser with sample data (not empty tables) before each PR is called done.

## Affected users and systems
- Users: ChannelOps staff using the admin app.
- Systems: `admin/` only (shared `ui.tsx`, the sidebar, every page, tests). No API, database or deploy change.
- Governing ADRs: none. Admin lint ceiling (8) and the duplicate threshold (0) must not rise.

## Constraints
- Plain language; no behaviour change to any action or permission.
- Light mode only. Keep the burnt-orange accent unless the owner says otherwise.
- Several PRs: shared blocks and the settings forms first (they are the worst), then the rest in groups.
- Each PR is judged at full size with sample data. A local script seeds a few rows (audit entries, rejected replies, approvals, sessions, requests) so the tables are not empty.

## Open questions
- [x] Sidebar (accepted: light): Stripe's is light with a quiet active state. Switch to a light sidebar, or keep the dark one? Proposed: light, to match. Owner: Obinna.
- [x] Accent (accepted: keep the orange): keep the burnt orange (proposed), or use a Stripe-like violet? Owner: Obinna.
- [x] Sample data (accepted: local only): may I insert a few rows into the local dev database for review (never the hosted one)? Proposed: yes. Owner: Obinna.

## Acceptance
- On every settings page the description/form two-column layout, the aligned reason and Save, and one content width are visible at full size.
- No select or label is cut off; no field row is ragged.
- The owner looks at the pages and agrees they read as modern and close to the Stripe dashboard.
- Admin typecheck, lint, format, duplicates and tests pass; ceilings did not rise.
