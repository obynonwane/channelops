---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2027-01-01
branch: feat/dev-191-admin-design
---

# Plan: One consistent design across the admin app

First build one shared set of admin building blocks from the WhatsApp screens, and move those two pages onto it. Then move the rest of the admin app across in four more PRs, grouped by kind of page: settings forms, big lists, work queues, then reports and sign-in screens. Each PR is checked in the browser page by page, and behaviour does not change.

## Execution detail

### Files that change

- `admin/src/components/ui.tsx` (new): the shared blocks and one style block.
- `admin/src/app/layout.tsx` (modified): mounts the shared styles, page background and width.
- `admin/src/app/whatsapp-link/*` (modified; `ui.tsx` removed): use the shared blocks.
- `admin/src/app/credit-settings/shared.tsx` (modified): helpers built on the shared blocks, then retired as pages move.
- Every `admin/src/app/*/page.tsx` (modified): moved in the PR that names it; `orgs/page.tsx` is split into several files.
- `admin/src/__tests__/*` (new): one render test per moved page (empty state and one action).

### Order of work

1. PR 1: create `components/ui.tsx` (PageHead, Card, Section, Group, FieldRow, LabelledField, TextBox, TextArea, Select, Table, EmptyState, Pill, Btn, Note, Stat) and mount it in the layout; move the two WhatsApp pages and delete their private `ui.tsx`. Verify: admin typecheck, lint (<=28), format, duplicates, tests; both pages in the browser.
2. PR 2, settings forms: Price and credits, Email sending limits, Email providers, Payment providers, System settings. Reasons become text areas; crowded rows become field rows with a card footer. Verify: same checks; each page in the browser, including a save that fails and one that succeeds.
3. PR 3, big lists: Organisations (split into files, fills or removes the empty Status column, organisation detail page), Users (full ids, filters as a bar). Verify: same checks; search, paging and open a detail page.
4. PR 4, work queues: Approvals, Bot and app requests, Feature flags, Admin team, Sessions. Verify: same checks; empty and filled states.
5. PR 5, reports and sign-in: Analytics, Email deliverability, Rejected replies, Audit log, home page, login, setup, forgot and reset password. Verify: same checks; sign-in flow with the local staff token.
6. Close: plan status `done` in the last PR.

### Pull requests

Five PRs, one per step 1 to 5, each branched from the latest `main` (`feat/dev-191-admin-design-N`) after the previous one merges; the docs commits on this branch ride in PR 1. Each runs `/code-review`, is recorded, and merges when checks are green (ADR 0023).

### Risks and mitigations

- A restyle hides a behaviour change -> requests, roles and confirmations are not touched; existing tests run unchanged; render tests added per page.
- Lint ceiling rises from bigger files -> shared blocks replace repeated inline styles; oversize functions are split; ceiling only lowers.
- Duplicate-code threshold -> pages share the blocks instead of copying styles.
- Orgs page (1,565 lines) is risky to move -> it gets its own PR and is split before restyling.

### Proof

- Tests: render tests per page (requirements 5, 7, 9); admin typecheck, lint, format, duplicates (10).
- Manual: each page opened in light mode and checked for alignment, sections, readability and navigation (11); text areas present on reason and list fields (4).

## Deviations log

- 2027-01-01 (PR 1): the spec names `FieldRow` and CSS variables for tokens. The module exports `SettingRow` (label, hint and control in a row) and `FormField` (label above a control), and keeps the colours in one style block as plain values; variables are not needed while there is one theme. Later PRs use these names.
- 2027-01-01 (PR 4): the forgot-password and reset-password pages moved from PR 5 into PR 4. PR 4 shortens the admin code, which raised the share of copied lines above the threshold, and the only copies left were in those two pages. They now sit on a shared `AuthShell`; login and setup follow in PR 5. The public layout also mounts `AdminStyles`.
- 2027-01-01 (PR 5): the password-link logic shared by Setup and Reset password moved into `components/use-token-form.ts`, and the stat tiles and plan bars shared by the home page and Analytics into `components/platform-stats.tsx`. This removed the last copied code (duplicates threshold 0). The legacy `card`, `input` and `button` exports are gone from `credit-settings/shared.tsx`.
- 2027-01-02 (PR 6): added after PR 5 at the owner's request: the sidebar was the one part still in the old look. It is now `components/sidebar.tsx` (line icons, scrolling list, fixed header and signed-in footer, exact-page highlight) with its styles in `ui.tsx`. Admin lint ceiling 9 to 8.
