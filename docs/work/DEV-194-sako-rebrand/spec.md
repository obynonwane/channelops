---
stage: spec
status: accepted
intent: ./intent.md
author: claude
created: 2027-01-02
adr: ../../adr/0046-sako-brand-replaces-the-channelops-look.md
---

# Spec: Rebrand ChannelOps to Sako

Everything a person sees is renamed Sako and restyled with the approved direction: Sako logo and icons, Ink, Paper and
Signal coral through the CSS variables, Sora for headings and Inter for the rest. Internal names are not touched, so
the running server, its settings and signed-in users are unaffected. The name comes from the existing `app_name`
setting and the new colours from one set of variables, so the next change is a setting, not a search.

## Requirements
1. The default app name is `Sako` in web (`defaultAppName`), api (`system-settings` default, `APP_NAME` fallbacks,
   TOTP issuer) and admin. A migration sets the stored `app_name` to `Sako` only where it still equals `ChannelOps`
   (a value the owner changed by hand stays); its DOWN puts `ChannelOps` back only where the value is `Sako`.
2. No visible string in web, admin, api (emails, notifications, error text, Slack/Teams/Telegram message footers,
   webhook user agent text) or worker says "ChannelOps", except stored customer data and identifiers listed in the intent.
   A test reads the source and fails when a visible string reintroduces the old name (allowlist with a reason per entry).
3. The browser tab, favicon set, apple touch icon, web manifest (name, short name, theme colour `#141A33`, background
   `#F7F6F3`), `theme-color` meta and the link preview image (1200x630) are Sako's, served from `web/public` and
   `admin/public`, and the default link preview uses `WEB_APP_URL`, not a typed domain.
4. The header, sidebar, login, sign-up, partner portal, invite and acknowledgement pages, and email headers show the Sako
   logo (colour on paper, white on ink). Email logos use a hosted PNG from `web/public`, never an SVG (mail clients).
5. `globals.css` holds the brand variables: `--color-brand` is Signal coral, `--color-brand-ink` Ink,
   `--color-brand-text` Coral deep, with hover, light and border shades, focus ring and the shadcn token overrides
   mapped to them. Error red is its own variable and differs visibly from coral.
6. Every literal `#C84000` and its `rgba(200, 64, 0, ...)` forms in `web/src` and `admin/src` is replaced by a variable.
   A lint-style test fails when a component adds a hex colour equal to an old brand value.
7. Buttons follow the direction: ink with white text by default; coral with ink text only for the single call to action of
   a marketing page or empty state; links use Coral deep. Nothing puts white text on coral.
8. Delivery, confirmation and channel-health status markers use the status language: an open coral ring for waiting, a
   grey dot for sent, an ink dot for delivered, a filled coral dot for read or confirmed, a deep-red square with the word
   and reason for failed. One shared component draws them.
9. Sora (variable, self-hosted from `@fontsource-variable/sora`) is loaded with `next/font/local`, exposed as
   `--font-sora`, and used for the wordmark and headings; Fraunces and its package are removed from web and admin.
   Body text stays Inter. No font is fetched from a third party (ADR 0009).
10. The landing page (`web/src/app/page.tsx`, spec `SAAS_PRD.md` 46.5) keeps its section order and copy, uses the new
    palette, the Sako logo and the direction's hero; its dark scenes use Ink `#141A33`, and the animated scenes send a coral
    dot out and back. Animations stay off under `prefers-reduced-motion`.
11. Partner-facing pages say "Powered by Sako" and link to `https://getsako.app`.
12. The support address constant and the sender and reply addresses are read from settings; the defaults change to
    getsako.app only when the owner confirms the mailboxes and DNS are ready (open owner step, not part of any PR).
13. `CLAUDE.md` (palette, typography, landing section, product name line), `SAAS_PRD.md` and its HTML (name, 46.5 and
    the design tokens), `deploy/` docs and `domain-names.md` describe Sako and the new palette. Internal names remain and
    the docs say so in one sentence.
14. App screens stay light only apart from the dark ink sidebar; no dark-theme colours are introduced.

## Design

Order of work (each a PR): (1) brand foundation: variables, fonts, assets, manifest, name defaults and the migration,
status component, ADR accepted; (2) app and admin screens: literal colours to variables, logos, buttons, status markers;
(3) landing, public pages, partner portal and docs page; (4) emails and messages from api and worker, the visible-string
test, `CLAUDE.md`, PRD and deploy docs. Each PR is checked in the browser in light mode.

### Data
One migration: `NNNN_rename_app_name_to_sako.sql`. UP: `UPDATE system_settings SET value = 'Sako' WHERE key = 'app_name'
AND value = 'ChannelOps'`. DOWN: the reverse on `value = 'Sako'`. No schema change.

### Interfaces
No route, payload or queue change. New files: `web/src/components/StatusDot.tsx` (shared marker), brand assets in
`web/public` and `admin/public`, `@fontsource-variable/sora` added to web and admin. No new environment variables;
`NEXT_PUBLIC_APP_NAME` keeps its meaning.

### Role and route matrix
Not applicable: no route creates, changes or deletes data.

## Policy check
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| Policy                                                                                 | Result            | Note                                                       |
+========================================================================================+===================+============================================================+
| Consistent with SAAS_PRD.md (or the departure is stated)                               | pass              | 46.5 and the design tokens are updated in this unit        |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR                          | pass              | ADR 0046 replaces the locked look; ADR 0009 is followed    |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per platform) | pass              | plain language kept; light mode only                       |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| Layering: routes HTTP only, services logic, repositories queries                       | pass              | no route change; migration holds the data change          |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| Migrations have a working DOWN and replay on an empty database                         | pass              | reversible; a no-op on an empty database                   |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| Tenant isolation: no query can return another org's rows                               | n/a               |                                                            |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| Access: a role-by-route table names the role every changing route needs                | n/a               |                                                            |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example        | pass              | no new variables                                           |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| API contract change: api and web released together                                     | n/a               | no contract change; web and api can release in any order   |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                                | pass              | requirement 13                                             |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+
| Decision made or changed (write the ADR now)                                           | yes               | ADR 0046                                                   |
+----------------------------------------------------------------------------------------+-------------------+------------------------------------------------------------+

## Flagged concerns
- Emails show the old name until PR 4 ships, so a release between PRs would mix names. Release after PR 4, or accept a
  mixed period. Owner decides at release.
- Changing the TOTP issuer text renames the entry new users see in their authenticator app; existing entries keep
  working because codes depend on the secret. Accepted.
- The sender and support addresses (`support@gatrevo.com` today) stay until the owner confirms getsako.app mail is ready.
- The kit's README names `getsako.com`; this unit uses `getsako.app` everywhere.

## Open questions resolved
- Sender addresses -> code reads settings; default changes on the owner's word.
- Old links -> built from settings; unchanged.
- Sora -> self-hosted, headings only.
- Powered by -> "Powered by Sako", links to getsako.app.
- Tagline -> none.

## Out of scope
- Renaming the repository, packages, `CHANNELOPS_*` variables, Docker images, database, cookies and folders.
- New marketing copy or pages; pricing; dark theme.
- DNS, mailbox and social-handle setup on getsako.app (owner steps).
