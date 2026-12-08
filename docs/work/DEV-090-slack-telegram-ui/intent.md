---
stage: intent
status: draft
author: Claude (for Obinna Johnson)
created: 2026-12-08
branch: feat/dev-090-slack-telegram-ui
adr: none
implements: []
external_refs: ['#228', 'DEV-090', 'DEV-089 (#224)', 'DEV-088 (#217)', 'SAAS_PRD.md Slack and Telegram connectors, plain-language rules']
---

# Intent: Slack and Telegram screens match the backend

## Problem
DEV-088 and DEV-089 made Slack and Telegram behave correctly: gone channels are marked disconnected, a revoked Slack token is detected, Telegram long messages and corrections are handled, and delivery notes explain what happened. The web screens around them were not reviewed as a whole. Only the Slack Disconnect control was added. So the UI may hide states the backend now produces, show controls the API refuses, or read badly (wording, alignment, forms, buttons, labels, empty and error states, light and dark mode). Operators feel this first, because the UI is how they learn whether a send worked.

## Proposed outcome
- Every screen that touches Slack or Telegram has been walked through in a browser, in light and dark mode, and the defects are recorded in `notes/` with screenshots.
- Each backend state has a clear place in the UI: a disconnected channel and its notice, a revoked Slack connection, delivery notes (plain-text fallback, missing parts, attachments that did not arrive, rate-limit wait), "Confirmed", and a corrected long message.
- Text follows the plain-language rule. Buttons, labels, forms, spacing and alignment are consistent with the rest of the app and use the existing colour variables, with no hardcoded colours.
- A control the API would refuse for the member's role is hidden or disabled with a reason.
- The fixes ship as several small pull requests, each with tests where there is logic.

## Affected users and systems
- Users: operators and org admins (Slack and Telegram screens); partners see none of this.
- Systems: web only, unless the audit finds a backend state the UI cannot read, which becomes a small api change named in the spec. Screens: `settings/integrations`, `announcements/new`, `announcements/[id]`, `partners`, `partners/[id]`, `onboarding`, `dashboard`, `channels`, `settings/branding`, `settings/notifications`, `settings/byok`, and `lib/api.ts` types.
- Governing ADRs: 0016 (design principles enforced in CI: file size, function length and lint ceilings). Several of these files are far over the 500-line limit, so each PR must not add warnings and should lower the ceiling where it can.

## Constraints
- Plain language everywhere; no jargon (CLAUDE.md product rules).
- Landing page palette and typography are locked; app screens keep the existing look and use its colour variables.
- No new UI library or stack change. The locked stack stays.
- Lint ceilings (web 231) are never raised.
- UI changes are verified in a browser, light and dark mode, before a PR is opened.
- A change that adds an api field follows the release rule (api and web released together).

## Open questions
- [ ] Scope: all screens above, or the integrations page, composer and announcement detail first? Owner: Obinna. Proposal: the three screens first, then the rest, as separate PRs.
- [ ] Is a design reference wanted (for example other messaging dashboards), or is consistency with the current app enough? Owner: Obinna. Proposal: consistency with the current app; I may look at public examples for patterns only.
- [ ] Which Slack and Telegram accounts can I use for the audit? Proposal: local dev app with seeded data, no live accounts.

## Acceptance
- The audit notes list every defect found with a screenshot, and each is fixed, or explicitly deferred with a reason.
- Each backend state in the outcome can be seen in the UI, shown by a test or a screenshot.
- Typecheck, lint (no ceiling raised), format, tests and a light and dark browser check pass for every PR.
