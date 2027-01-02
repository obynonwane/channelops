---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: claude
created: 2027-01-02
branch: feat/dev-194-sako-rebrand
---

# Plan: Rebrand ChannelOps to Sako

Four pull requests turn the product into Sako. First the foundation: the colours, the font, the logos and icons, the
name setting and one shared status marker, so later work only uses them. Then the app and admin screens, then the landing
and public pages, and last the emails and messages, the docs and a test that keeps the old name from coming back. Each is
checked in the browser in light mode, and nothing is released between them unless you say so.

## Execution detail

### Files that change
- `web/src/app/globals.css`, `admin/src/app/globals.css` (modified): brand variables (coral, ink, coral deep, shades, focus ring, shadcn overrides), error red separate.
- `web/src/app/layout.tsx`, `admin/src/app/layout.tsx` (modified): Sora via `next/font/local`, Fraunces removed, theme colour, icons, manifest, default name.
- `web/package.json`, `admin/package.json` (modified): add `@fontsource-variable/sora`, remove `@fontsource-variable/fraunces`.
- `web/public/*`, `admin/public/*` (modified, new): Sako logos, favicons, apple touch icon, manifest, link preview image, email logo PNG; old `logo_*` and `icon-*` removed once unused.
- `web/src/components/StatusDot.tsx` (new): the shared status marker; used by the delivery list, confirmations, channel health.
- `web/src/lib/app-name.ts`, `api/src/db/lib/system-settings.ts`, `api/src/auth.ts` (modified): default name Sako, TOTP issuer.
- `api/migrations/NNNN_rename_app_name_to_sako.sql` (new): reversible name setting change.
- About 100 files in `web/src` and `admin/src` (modified): literal orange to variables, logos, buttons.
- `web/src/app/page.tsx` and `web/src/app/features/*` (modified): landing and feature pages in the new look.
- `api/src` email templates and message footers, `worker/src` messages (modified): the name.
- `web/src/__tests__/brand-visible-strings.test.ts`, `brand-colours.test.ts` (new): fail on the old name in visible strings and on old brand hex values.
- `CLAUDE.md`, `SAAS_PRD.md`, `SAAS_PRD.html`, `deploy/*.md`, `domain-names.md` (modified).

### Order of work
1. PR 1 foundation. Variables, Sora, assets, manifest, name defaults, migration, StatusDot, ADR 0046 Accepted. Verify: `cd web && npm run typecheck && npm run lint && npm run format:check && npm test`; `cd api && npm run typecheck && npm run lint`; migration up, down, up on local Postgres; browser: login and dashboard show the tab title, favicon and coral/ink variables.
2. PR 2 app and admin. Replace literal colours with variables, swap logos and sidebar, button styles, StatusDot in delivery list, confirmations and channel health. Verify: web and admin typecheck, lint (ceilings not raised), tests; `brand-colours.test.ts` passes; browser walk of dashboard, announcements list and detail, channels, settings, admin home.
3. PR 3 landing and public. Landing in the new look with Ink dark scenes and the coral signal animation, feature pages, pricing, docs page, partner portal, invite and acknowledgement pages, "Powered by Sako". Verify: same checks; browser walk of each public page; animation stops under reduced motion.
4. PR 4 emails, messages, docs. Email headers and text, Slack, Teams, Telegram and webhook text, worker messages, `brand-visible-strings.test.ts`, `CLAUDE.md`, PRD (`python3 build_prd_html.py`), deploy docs, `domain-names.md`. Verify: api, worker and web typecheck, lint, tests; a welcome and a reset email rendered locally show the name and logo; plan `done`.

### Pull requests
Four PRs, `feat/dev-194-sako-rebrand-N`, each branched from the latest `main` after the one before merges; the intent, spec, ADR
and plan commits ride in PR 1. Each runs `/code-review`, is recorded in a `## /code-review` comment, and merges when checks
are green (ADR 0023). Release: after PR 4 unless you choose otherwise; no tag without your yes. The owner's own steps
(getsako.app DNS, mailboxes, social handles, the `nginx`/server steps) are not part of any PR.

### Risks and mitigations
- A hundred-file colour change hides a broken screen -> the colour test, and a browser walk of every screen group per PR, light mode only.
- Coral on paper fails contrast -> only Coral deep for text; ink text on coral; the test forbids white on coral in buttons.
- The lint ceilings or duplicate threshold rise -> each PR measures before and after and lowers them when they drop; nothing is raised.
- Old name leaks into a string nobody greps -> the visible-strings test with a reasoned allowlist.
- Mixed names between PRs -> no release until PR 4.
- Email clients reject SVG logos -> a PNG hosted from `web/public`.
- Stored `app_name` edited by hand -> the migration changes it only where it still says ChannelOps.

### Proof
- Tests: requirement 1 by the migration round trip and name-default tests; 2 and 6 by the two source tests; 3 and 4 by asset and manifest tests plus the browser; 5 to 9 by component tests and the browser; 10 and 11 by the browser; 12 by a test that the addresses come from settings; 13 by review.
- Manual (you): open the app, admin, landing and a partner page and look at them; send yourself a test email; check the link preview in a chat app once deployed.

## Deviations log
- PR 1: Fraunces is replaced by Sora in every file that named it (25 pages and components) and the package is removed now, not in PR 3, so no screen is left with a missing font between PRs. The `FRAUNCES` constants are renamed `DISPLAY_FONT` (after review; the first rename had not applied). Inter is now loaded through `--font-inter` (the old literal name never matched the self-hosted file).
- PR 1: the shadcn tokens move from indigo to ink (primary) and coral (ring), and `.primary-btn` becomes ink, so the default buttons already follow the direction; the literal-colour replacement in PR 2 covers the rest. The error red is `#B42318`.
- PR 1: deploy defaults change in the repo: `channelops_app_name: Sako` and `WEB_APP_URL` for the web container (link preview address). They reach the server only when the owner runs `ansible-playbook site.yml --ask-vault-pass --tags app`. Until then the server's `APP_NAME` stays ChannelOps.
- PR 1: `web/public/sw.js` notification fallback text says Sako.
- PR 1 (review): `--color-brand` stays Coral deep `#C42E14` until PR 2 has moved every button and text use; the pure Signal coral is the new `--color-signal` (status markers, focus ring, sidebar dot). So no screen shows white on plain coral between PRs. PR 2 decides each use: ink buttons, Coral deep text, Signal for markers only. The hover shade and ink hover are variables.
- PR 1 (review): the remaining `'ChannelOps'` fallbacks in web and admin move to PR 2 (with the screens that hold them) and those in api to PR 4; spec requirement 1 is met at the end of PR 4.
- PR 1 (review): migration 0151's DOWN restores `ChannelOps` for any `Sako` value, so UP then DOWN is exact only for a value the migration changed itself; accepted, as the setting is the owner's and a rollback is a rename back.
- PR 1 (review): `.env.example` files and `main.yml.example` say Sako; an invalid `WEB_APP_URL` falls back instead of failing the page.
- The old ChannelOps logos stay until PR 2 and PR 3 swap their references; no release before PR 4.
- PR 2: the name `ChannelOps` becomes `Sako` in every visible string of web and admin (landing text included, tests included) in one mechanical pass, so PR 3 is design only. Kept: `X-ChannelOps-Signature`, `managedByChannelOps` identifiers and a test bot handle.
- PR 2: the unlinked `web/src/app/brand-preview` page (old palette) is deleted; the web lint ceiling drops from 204 to 203.
- PR 2: 82 inline `var(--color-brand)` backgrounds that carried white text became ink by script (44 files), then were checked in the browser; the sidebar compose button is Signal with ink text.
- PR 2: admin tokens move to Coral deep, Paper and Ink, with the Sako favicons.
- PR 2: `PublicLayout` and `MegaNav` keep the old logo files until PR 3. The setup page's letter tile became the Sako logo.
- PR 2 (review): the confirmation and channel-health badges keep their pills for now and move to PR 3 with the public pages; only the delivery list uses `StatusDot` in this PR. A `skipped` marker (open grey ring) was added so a skipped send is not read as arrived. The admin sidebar tile shows the Sako mark. The legal pages keep the mechanical rename ("Sako, Inc."); the owner must confirm the legal entity name before release.
- PR 3: the landing page keeps its structure and scenes; the dark scenes move to Ink (`#0D1126` family), the motion dots to Signal, and the hero gets one Signal call to action with ink text and a small out-and-back dot (stopped under reduced motion). Italic accent headlines lose the synthetic italic. `PoweredBySako` sits under the partner portal. The old `logo_*.png` files are deleted. The confirmation and channel-health pills stay for now (a later unit), so the spec item on one status marker is met for delivery only.
- PR 3 (review): text on light tints uses Coral deep, not Signal; the landing `INK` is now the brand Ink `#141A33`; the unused landing `Wordmark` is removed. Accepted: `PoweredBySako` is unconditional on the Sako-hosted portal (branding gate later if an org asks); the italic guard stays line-based. `CLAUDE.md`'s landing section and the PRD move in PR 4 as planned.
- PR 4: api and worker strings (emails, Slack, Teams, Telegram, webhook test text, errors) say Sako by one mechanical pass; kept: `X-ChannelOps-*` headers, `managedByChannelOps`, and the `ChannelOpsBot` agent and test handle. Migration 0152 changes the blog author default to `Sako Team`. Emails: ink button, Signal top line, Coral deep links, Sako logo image for the default brand, the sans stack for headings. Sender addresses and `channelops.io` fallbacks stay until the owner confirms the getsako.app mailboxes and DNS.
- PR 4: `email-templates.test.ts` XSS check now looks for the injected `<img src=x` instead of any `<img`, because the header now holds the logo image.
- PR 4: the PRD visual identity section and `CLAUDE.md` landing section are rewritten to the Sako tokens; `domain-names.md` is marked historical.
- Follow-up unit (not part of this PR): a real landing redesign in the Linear, Mercury and Resend direction; the current landing is the old layout in the new look. Confirmation and channel-health pills also still to move to `StatusDot`.
- PR 4 (review): the worker email layout, Discord, Viber and Line colours follow the Sako palette; example env files and compose say Sako; migration 0152 also renames stored blog authors (an edited migration, as 0152 was not yet applied anywhere but the local test database); the guard test also forbids the old orange in api and worker sources. Accepted: the email logo is chosen by the name 'Sako' and its address comes from WEB_APP_URL, which every deploy sets.
