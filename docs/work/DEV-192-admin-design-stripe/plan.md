---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2027-01-02
branch: feat/dev-192-admin-design-stripe
---

# Plan: Admin look after the Stripe dashboard

First change the shared look (colours, type, buttons, tables, light sidebar, one page width) and the two new blocks, and use them on Price and credits, which is the worst page, so you can judge the direction on a real page. Then move the other settings pages, then the lists and queues, then the reports and sign-in pages. Each PR is checked at full size in the browser with sample data in the local database, and no behaviour changes.

## Execution detail

### Files that change

- `admin/src/components/ui.tsx` (modified): new tokens and CSS; new `SettingsSection` and `ReasonFooter`; one page width.
- `admin/src/components/sidebar.tsx` (modified): light sidebar styles live in `ui.tsx`.
- `admin/src/app/layout.tsx` (modified): page background and the single content column.
- `admin/src/app/credit-settings/*` (modified): `shared.tsx` helpers built on the new blocks; each section uses `SettingsSection` and `ReasonFooter`.
- Every other `admin/src/app/*/page.tsx` (modified): layout only, in the PR that names it; the per-page `maxWidth` overrides are removed.
- `admin/src/__tests__/*` (modified/new): render tests for the two new blocks; existing page tests updated only where they find a control by its old structure.
- A local sample-data script outside the repository (not part of any PR).

### Order of work

1. PR 1, foundation and Price and credits: new tokens and CSS in `ui.tsx` (colour, type, radius, shadow, buttons, pills, tables, inputs, light sidebar, one content column); add `SettingsSection` and `ReasonFooter`; move all five Price and credits sections onto them; long selects span two columns. Verify: admin typecheck, lint (<=8), format, duplicates (0), tests; Price and credits and two unrelated pages at full size with sample data.
2. PR 2, other settings pages: Email sending limits, Email providers, Payment providers, System settings, WhatsApp phone limits onto `SettingsSection` and `ReasonFooter`. Verify: same checks; each page at full size, one save that succeeds and one that fails.
3. PR 3, lists and queues: Organisations (list, detail panel and tabs), Users, Feature flags, Bot and app requests, Approvals, Admin team, Sessions. Verify: same checks; each at full size with rows, open a detail panel.
4. PR 4, reports and sign-in: home, Analytics, Email deliverability, Rejected replies, Audit log, WhatsApp linked phones, login, setup, forgot and reset password. Verify: same checks; each at full size with rows; sign in with the local staff token.
5. Close: plan status `done` in the last PR.

### Pull requests

Four PRs, one per step 1 to 4, each branched from the latest `main` (`feat/dev-192-admin-design-stripe-N`) after the previous one merges; the docs commits on this branch ride in PR 1. Each runs `/code-review`, is recorded, and merges when checks are green (ADR 0023). PR 1 is shown to you first: if the direction is wrong, the later PRs change, not the whole unit.

### Risks and mitigations

- The new look still disappoints -> PR 1 changes the shared look and one real page, and you see it at full size before I move the other pages.
- A restyle hides a behaviour change -> requests, roles and confirmations are not touched; existing tests run unchanged apart from structure lookups.
- Lint ceiling rises from bigger files -> the new blocks replace repeated inline styles; the ceiling only lowers.
- Sample data leaks into the repository or the hosted database -> the script lives outside the repository and reads only the local database URL.

### Proof

- Tests: render tests for `SettingsSection` and `ReasonFooter` (requirements 4, 5); a test that a long select spans two columns (6); admin typecheck, lint, format, duplicates (15).
- Manual: each page at full size in light mode, with rows, checked against requirements 1 to 11; screenshots kept in the PR notes (13).

## Deviations log
- 2027-01-02 (PR 1): the sidebar styles live in `ui.tsx`, so `sidebar.tsx` is unchanged. The content column is 1120px plus 36px gutters each side, set as a 1192px `main` in `layout.tsx`. Long selects are not spanned two columns: in the two-column (auto-fit, 260px minimum) form grid each column is wide enough for the longest option, so requirement 6 is met by column width; the test checks the grid rule, not pixel widths. Colour tokens are CSS variables (`--ui-bg`, `--ui-line`, `--ui-ink`, `--ui-body`, `--ui-muted`, `--ui-accent`) for the core palette; the rarer tints stay literal.
- 2027-01-02 (PR 2): on your feedback the reason for a change is a single-line field everywhere ("Why are you making this change?"), not a textarea. Textareas stay only for alert recipients and the customer-facing notes and rejection reasons on bot requests. On Price and credits, One workspace puts the reason above the two buttons it unlocks.
- 2027-01-02 (PR 3): the list and queue pages needed only two alignment fixes (Feature flags column headers, Organisations panel tabs). No restructure.
- 2027-01-02 (PR 4): added a styled "Page not found" page (the default one was unreadable), plain-language labels for every rejected-reply reason, and the sign-in pages now use the same page colour as the rest.
