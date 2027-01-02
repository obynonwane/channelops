---
stage: intent
status: accepted
author: Obinna Johnson
created: 2027-01-01
branch: feat/dev-191-admin-design
adr: none
implements: []
external_refs: ["#910", "DEV-191"]
---

# Intent: One consistent, readable design across the admin app

## Problem
The admin pages look unfinished and are hard to scan. Audited in the browser (light mode, super admin):

- Cards have thin borders on a grey page; sections are not separated, so a long page reads as one block.
- Forms pack many fields into one row (Price and credits, Email sending limits). Labels sit above inputs of different widths and the Save buttons float to the right of uneven rows.
- A "Reason" box is a one-line input on every form; a comma list (alert emails, retry days) is also a plain box with no hint of the format.
- Empty states are bare grey text (Sessions, Rejected replies, Approvals), with no icon, no next step.
- Tables have empty columns (Organisations: Status), truncated ids (Users), tiny pills and no row hover or spacing.
- Type is small and low contrast; page titles and descriptions look the same weight across pages.
- Each page styles itself inline, so spacing, button states and pill colours differ page to page.
- The WhatsApp linked-phone pages were redone with a better look; no other page uses it.

## Proposed outcome
- One shared set of admin building blocks, used by every admin page: page header, card with header and footer, section with divider, label/hint/field row, table, status pill, empty state, notice, buttons (primary, secondary, danger).
- Every page (Organisations and detail, Users, Feature flags, Bot requests, Approvals, Admin team, Sessions, Analytics, Email deliverability, WhatsApp pages, Audit log, Price and credits, Payment providers, Email providers, Rejected replies, Email sending limits, System settings, and the login screens) uses them.
- Long text fields (reasons, lists) are text areas, short values are text boxes, with a hint saying what to type.
- Empty states say what is missing and what to do.
- Checked in the browser, light mode, for alignment, section breaks, readability and navigation.

## Affected users and systems
- Users: ChannelOps staff using the admin app.
- Systems: `admin/` only (pages, shared UI module, tests). No API, database or deploy change.
- Governing ADRs: none. Admin lint ceiling (28) and the duplicate threshold must not rise.

## Constraints
- Plain language in all labels; no behaviour change to any action or permission.
- Functions stay within the length and complexity lint; the lint ceiling may only go down.
- Several PRs: shared blocks plus the WhatsApp pages first, then pages in groups.

## Open questions
- [ ] Keep the dark sidebar and burnt-orange accent as they are? Proposed: yes, only the content area changes. Owner: Obinna.
- [ ] Does the sidebar need regrouping? Proposed: no, names and groups stay.

## Acceptance
- Every admin page uses the shared blocks and looks consistent in the browser.
- No page has a multi-field row that breaks alignment, and no long text goes in a one-line box.
- Admin typecheck, lint, format, duplicates and tests pass; ceilings did not rise.
