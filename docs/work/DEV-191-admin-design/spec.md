---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2027-01-01
---

# Spec: One consistent design across the admin app

Move the building blocks now private to the WhatsApp admin screens into one shared module, extend them with a table, empty state, text area and stat tile, then move every admin page onto them in groups of pages. No action, permission, route or data changes; only layout, wording hints and field types.

## Requirements
1. A shared module `admin/src/components/ui.tsx` (styles in one `AdminStyles` block mounted once in the root layout) exports `PageHead, Card, Section, Group, FieldRow, LabelledField, TextBox, TextArea, Select, Table, EmptyState, Pill, Btn, Note, Stat`. The WhatsApp pages import from it and `whatsapp-link/ui.tsx` is removed.
2. Page background, card, divider, type scale, spacing, focus ring and button states are defined once (CSS variables in `AdminStyles`); no page defines its own colours or font sizes for these.
3. A form with more than two fields lays them out as rows of label, hint and field (or a two-column grid on wide screens), never a single crowded row; the Save button sits in a card footer.
4. A "Reason" field and any list field are a `TextArea` (reason: 2 rows; list: hint states the format, for example "one email per line or comma separated"); short values stay `TextBox`.
5. Every list that can be empty uses `EmptyState` with a title, a one-line cause and, where an action exists, the next step.
6. Tables use `Table`: sticky header, row hover, consistent padding, no empty columns (Organisations Status column is filled or removed), ids shown in full in a monospace copyable cell or with a title tooltip.
7. Every page has a `PageHead` (title, one-line description, optional actions) and content in cards with headers; sections inside a card are separated by dividers.
8. The login, setup, forgot and reset pages use the same field, button and card look, centred on the page.
9. Behaviour is unchanged: same requests, same role checks, same confirmations. Existing admin tests pass unchanged; each moved page keeps or gains a render test for its empty state and one action.
10. Admin lint warnings do not rise above 28 (lower if a page's oversize function is split), `npm run duplicates` stays under its threshold, and nothing raises a ceiling.
11. Every page is opened in the browser in light mode and checked for alignment, section breaks, readability, and navigation before its PR is done.

## Design
- Module: `admin/src/components/ui.tsx` plus `ui.css.ts` exporting the style string (inline-style convention of the admin app is kept; no Tailwind is added).
- Tokens: page `#F7F6F3`, card white with 1px `#E7E4DE` border and 12px radius, accent `#C84000`, ink `#0F0E0C`, muted `#6B675F`; base type 14px, table 13px, title 22px.
- Sidebar and nav groups in `layout.tsx` stay; only the content area changes.
- Existing shared helpers in `credit-settings/shared.tsx` (`Section, Field, Result, useChange, ActionButton`) are reimplemented on top of the new module so callers keep working, then callers move over.

### Interfaces
No route, API or environment variable change. Labels keep plain language; new hints are added only where a format is unclear.

### Role and route matrix
Not applicable: no route or permission changes.

## Policy check
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| Policy                                                                                 | Result            | Note                         |
+========================================================================================+===================+==============================+
| Consistent with SAAS_PRD.md (or the departure is stated)                               | pass              | admin UI only                |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR                          | pass              | Next.js 15, inline styles    |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per platform) | pass              | plain-language hints         |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| Layering: routes HTTP only, services logic, repositories queries                       | n/a               | no api change                |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| Migrations have a working DOWN and replay on an empty database                         | n/a               | none                         |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| Tenant isolation: no query can return another org's rows                               | n/a               | none                         |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| Access: a role-by-route table names the role every changing route needs                | n/a               | none                         |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example        | pass              | no new variables             |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| API contract change: api and web released together                                     | n/a               | none                         |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                                | n/a               | none describe admin styling  |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+
| Decision made or changed (write the ADR now)                                           | no                |                              |
+----------------------------------------------------------------------------------------+-------------------+------------------------------+

## Flagged concerns
None. Orgs page is 1,565 lines; it is moved in its own PR and split into files as part of it (lowers lint warnings).

## Open questions resolved
- Keep the dark sidebar and orange accent? -> yes.
- Regroup the sidebar? -> no.

## Out of scope
- Dark theme, new admin features, API changes, renaming pages.
