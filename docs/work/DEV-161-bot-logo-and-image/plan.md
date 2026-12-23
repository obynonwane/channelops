---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-161-bot-logo (PR 1), feat/dev-161-bot-logo-web (PR 2)
---

# Plan: Upload a logo once, show it where partners can see it

First, the api: picture storage becomes a shared helper, two new routes upload and remove the logo, the branding read says whether Slack needs reconnecting, and a new route sets the logo as an own Telegram bot's picture. Second, the web: the Branding page gets the upload field with preview, a "What partners see" block with the Slack warning and the Telegram explanation, and the Telegram picture button, plus the PRD wording fixes. Each part is its own pull request, and the second is walked through in the browser before it merges.

## Execution detail

### Files that change
- `api/src/lib/object-storage.ts` (new): the storage client, put and delete, public address; `routes/attachments.ts` (modified) uses it with no behaviour change.
- `api/src/services/org-logo.ts` (new): type and size rules, store, replace, remove, read bytes.
- `api/src/routes/branding.ts` (modified): `POST` and `DELETE /api/branding/logo`; `GET` adds `slackNeedsReconnect` and `logoIsJpeg`.
- `api/src/services/telegram-connector.ts`, `api/src/routes/connectors/telegram.ts` (modified): `setTelegramBotPicture`, `POST /api/connectors/telegram/branding/picture`; stale "Growth+" comment fixed.
- `api/src/__tests__/org-logo.test.ts`, `telegram-picture.test.ts`, `branding-slack-warning.test.ts` (new); `attachments` tests stay green unchanged.
- `worker/src/__tests__/logo-senders.test.ts` (new): Slack, Teams and other senders still receive `logo_url`.
- `web/src/lib/api.ts` (modified): `uploadLogo`, `removeLogo`, `setTelegramPicture`, new branding fields.
- `web/src/components/LogoField.tsx`, `WhatPartnersSee.tsx`, `TelegramPictureButton.tsx` (new); `web/src/app/(app)/settings/branding/page.tsx` (modified): Logo URL box replaced, rows reworded.
- `web/src/__tests__/branding-logo.test.tsx` (new).
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified): §5.5.8 and Telegram branding text.
- Lint ceilings and duplicate thresholds only lowered, never raised.

### Order of work
1. Tests first for `org-logo` (type, size, store, replace deletes the old file, never deletes a pasted address, other org's prefix untouched, storage not set up), then the helper, service and routes. Verify: `cd api && . $S/env.sh && npm test -- org-logo`.
2. `slackNeedsReconnect` and `logoIsJpeg` on the branding read, with a test per case (scope present, missing, no Slack connection). Verify: `branding-slack-warning` test.
3. `setTelegramBotPicture` and its route: own bot only, JPG only, token never returned or logged; tests for success, Telegram refusal, shared bot 409, PNG 400. Verify: `telegram-picture` test.
4. Worker test that senders still pass the logo. Verify: `cd worker && npm test -- logo-senders`.
5. Typecheck, lint, format:check, api and worker full tests, then PR 1: code review, CI, merge.
6. Web client calls, three components, Branding page change. Verify: web tests, typecheck, lint, format:check, build.
7. Browser walk-through on a local stack: Branding page with no logo, upload rejected for a wrong type and an oversized file, upload (storage mocked in the page, because local storage is not set up), preview, replace, remove; Slack warning shown for a connection without the permission and hidden otherwise; Telegram shared-bot explanation; own-bot button with a JPG and the PNG message. Check light mode and nearby settings pages.
8. PRD edits and HTML; plan status `done` in PR 2's last commit. Verify: `python3 build_prd_html.py` leaves no diff.

### Pull requests
1. PR 1 (steps 1 to 5): api and worker test only. Gates: tests green on the local Postgres, lint ceilings not up, CI. The old web keeps working because `PATCH /api/branding` still takes `logoUrl`.
2. PR 2 (steps 6 to 8): web and PRD. Gates: browser walk-through recorded in the PR, CI, review.

### Risks and mitigations
- Storage not public in production, so Slack shows no logo -> the page tells the customer when a saved logo address is not reachable only if we can know; otherwise the spec's note to set `R2_PUBLIC_URL` stands and goes in the PR body.
- Real upload and real Telegram call cannot be run locally -> covered by tests with the storage and Telegram mocked; the PR states they were not run against the real services.
- Branding page is already over the file-size ceiling -> new code goes in new files; the page shrinks, not grows.

### Proof
- Tests: requirements 1 to 4 by `org-logo` and `branding-logo`; 5 and 6 by `branding-slack-warning`; 7 and 8 by `telegram-picture` and the web test; 9 by `logo-senders`; 10 to 12 by the web test and the PRD diff.
- Manual: the browser walk-through in step 7.

## Deviations log
- 2026-12-23: Logo upload and remove use `requireOrgAdmin` (same Org Owner and Org Admin rule) instead of `requireBrandingEditAccess`, because that middleware reads the body as JSON and would consume a multipart upload.
- 2026-12-23: The route cases for the Telegram picture live in `telegram-picture-route.test.ts` and the logo routes and Slack warning in `branding-logo-route.test.ts`, next to `org-logo.test.ts` and `telegram-picture.test.ts`; `branding-slack-warning.test.ts` is folded into the last.
- 2026-12-23: The worker test `logo-senders.test.ts` adds the Teams case only; the Slack sender already has a test for the logo (`slack-sender.test.ts`, "passes branding username and icon_url").
- 2026-12-23: `branding-access-rules.test.ts` fake database gained the Slack connection lookup (own commit, no assertion changed).
- 2026-12-23 (PR 2): The Branding page called the Telegram name and About text at a relative web address, so those calls never reached the API and "Saved" showed whatever happened. They now go through the API client (`branding.getTelegram`, `saveTelegram`), and the api checks Telegram's reply. Found in the browser check; the Telegram card moved into `TelegramBrandingSection.tsx` with the picture button.
- 2026-12-23 (PR 2): `GET /api/connectors/telegram/branding` returns `ownBot` so the page knows whether to offer the picture button (own commit for the one test whose expected body gained the field).
- 2026-12-23 (PR 2): The old "What partners see" table (current and "upgraded" columns) is replaced by `WhatPartnersSee`, which states what partners see now and carries the Slack reconnect warning.
