---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2027-01-02
---

# Spec: Admin look after the Stripe dashboard

The admin keeps its shared blocks (`admin/src/components/ui.tsx`) but gets a new look from them: a cool light page, white cards with quiet borders, a light sidebar, larger darker type, and settings pages laid out with the description on the left and the form on the right. The reason box and Save button become one aligned footer. Every page uses one content width. No action, permission or request changes.

## Requirements
1. **Tokens.** One set of values in `ui.tsx` (colour, type size, radius, shadow, spacing), used by every block. Page background `#F6F9FC`; card `#fff` with a `#E3E8EE` border and a faint shadow; text `#1A1F36` (titles), `#3C4257` (body), `#697386` (hints); accent stays `#C84000`.
2. **Type.** Base 14px. Page title 24px semibold; section title 16px semibold; field label 14px medium; hint 13px. Table headers 12px medium, sentence case, not upper case. Body text is never lighter than `#697386`.
3. **One content width.** Every signed-in page sits in the same centred column (max 1120px) with the same side gutters. The per-page `maxWidth` overrides (820, 1280) are removed. Wide tables scroll inside their card instead of widening the page.
4. **Settings layout.** A new `SettingsSection({ title, description, children })`: title and description in a left column (280px), the form card in the right column. Under 900px wide it stacks. Every page that is a set of forms uses it: Price and credits, Email sending limits, Email providers, Payment providers, System settings, WhatsApp phone limits.
5. **Aligned reason and Save.** A new `ReasonFooter` used by every form that asks for a reason: the reason text area takes the full width of the card's padded area, left-aligned with the fields above, and Save sits right-aligned on the same footer row, bottom-aligned with the text area. No empty left area.
6. **Fields.** One grid: two equal columns above 900px, one below. A field never changes width with its hint. A select whose option text is longer than its column spans both columns, so no option text is cut off. Inputs, selects and text areas share height (36px), radius (6px), border and focus ring.
7. **Buttons and pills.** Radius 6px; default height 32px, small 28px. Pills are soft tinted badges (radius 6px, no dot) in the existing good, warn, bad, idle tones.
8. **Tables.** Header row in the page tone, no heavy borders, 1px row dividers, row hover, numbers right-aligned and tabular. Row padding 12px 16px.
9. **Light sidebar.** White, 1px right border, `#3C4257` labels, `#697386` icons, a tinted orange active row (`#FFF1EA` background, `#C84000` text and icon). The signed-in footer and Sign out stay fixed at the bottom. The dev-only Next badge is not part of the design.
10. **Empty states, notices, banners, modals, tabs, stats** keep their behaviour and take the new tokens.
11. **Sign-in pages** keep their card and take the new tokens.
12. **Sample data.** Before each PR is judged, a local, uncommitted script inserts a few rows into the local development database only (audit entries, rejected replies, approval requests, sessions, bot requests, email senders) so tables are seen filled. It is never run against the hosted database and is not part of any PR.
13. **Checked at full size.** Each PR is checked in the browser at full size (not half scale) on every page it touches, with sample data, in light mode, and a screenshot of each is kept in the PR's notes.
14. **No behaviour change.** Every request, confirmation, permission and label (apart from layout and the type changes above) stays as it is. Existing tests pass unchanged except where a test finds a control by its old structure.
15. **Ceilings.** Admin lint stays at or below 8 warnings and the duplicate threshold stays 0.

## Design
A second pass over the same module. `ui.tsx` changes its CSS values, and adds `SettingsSection` and `ReasonFooter`. `credit-settings/shared.tsx` keeps `Section`, `SaveFooter`, `useChange` and builds on the new blocks. Pages change only their layout code.

### Data
None.

### Interfaces
- `SettingsSection(props: { title: string; description?: ReactNode; children: ReactNode })`.
- `ReasonFooter(props: { value: string; onChange: (v: string) => void; children: ReactNode })` where `children` is the Save button.
- `FormField` gains nothing; `wide` already spans two columns and is now used for long selects.

### Role and route matrix
Not applicable: no route or permission changes.

## Policy check
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| Policy                                                                                 | Result            | Note                                           |
+========================================================================================+===================+================================================+
| Consistent with SAAS_PRD.md (or the departure is stated)                               | pass              | Admin look only                                |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR                          | pass              | Inline styles and the shared CSS string stay   |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per platform) | pass              | Labels stay plain                              |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| Layering: routes HTTP only, services logic, repositories queries                       | n/a               | admin only                                     |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| Migrations have a working DOWN and replay on an empty database                         | n/a               | none                                           |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| Tenant isolation: no query can return another org's rows                               | n/a               | none                                           |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| Access: a role-by-route table names the role every changing route needs                | n/a               | no route changes                               |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example        | pass              | none added                                     |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| API contract change: api and web released together                                     | n/a               | none                                           |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                                | n/a               | none describe the admin look                   |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+
| Decision made or changed (write the ADR now)                                           | no                |                                                |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------+

## Flagged concerns
- The sample-data script (requirement 12) inserts rows by hand into the local database. It is a local review aid, kept outside the repository, never a migration and never run on the hosted database. Say if you would rather I not do it.

## Open questions resolved
- Light or dark sidebar -> light (accepted).
- Accent colour -> keep the burnt orange (accepted).
- Sample data in the local database -> yes, local only (accepted).

## Out of scope
- Dark mode; a new accent colour; regrouping or renaming sidebar items; any API, database or permission change; the landing page and the customer web app.
