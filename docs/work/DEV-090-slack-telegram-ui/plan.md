---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for Obinna Johnson)
created: 2026-12-08
branch: feat/dev-090-slack-telegram-ui
---

# Plan: Slack and Telegram screens match the backend

Three pull requests. The first makes the screens tell the truth: channel health on the channels list, dashboard and integration cards, a correct confirmed count, a Confirmations section and full failure reasons on the announcement page. The second makes them look and read like one product. The third finishes the audit of the remaining screens. Each starts with failing tests where there is logic, and each is checked in a browser in light mode before it is opened.

## Execution detail

### Files that change
PR 1 (api and web):
- `api/src/repositories/channels.ts` (modified): `getChannelsByOrg` and `getChannelsBySpace` join `channel_health`.
- `api/src/repositories/announcements.ts` (modified): `confirmedCount` counts `acknowledged`, new `targetedCount`, no swallowed error.
- `api/src/__tests__/channels-health-list.test.ts`, `announcements-counts.test.ts` (new).
- `web/src/lib/api.ts` (modified): types for the new fields.
- `web/src/components/ChannelStatus.tsx` (new): one way to draw health.
- `web/src/app/(app)/channels/page.tsx`, `dashboard/page.tsx`, `announcements/page.tsx`, `announcements/[id]/page.tsx`, `settings/notifications/page.tsx`, `settings/integrations/page.tsx` (modified, small edits; new pieces in their own files such as `ConfirmationsList.tsx`).
- `web/src/__tests__/channel-status.test.tsx`, `announcement-confirmations.test.tsx` (new).
- `CLAUDE.md` (modified): section 6 light-only.

PR 2 (web): the integrations page, announcement page, composer, shared button styles, partners chip, settings menu label, setup checklist position.

PR 3 (web): the remaining screens from the audit, and the Slack Disconnect confirmation.

### Order of work
1. Commit failing api tests for requirements 1 and 5. Verify: they fail on main with `ALLOW_REMOTE_TEST_DB=1 npm test` in `api`.
2. Implement the repository changes. Verify: those tests pass, `npm run typecheck`, `npm run lint`.
3. Commit failing web tests for `ChannelStatus` and the Confirmations section. Verify: they fail.
4. Add the types, `ChannelStatus`, and wire the channels page, dashboard, integration cards, list counts, announcement page and notifications toggle. Verify: web tests, typecheck, lint, no new warnings.
5. CLAUDE.md light-only change. Verify: diff.
6. Browser check on the seeded app: each screen against the audit items. Verify: screenshots in `notes/`.
7. Push, open PR 1 (`Refs #228`), `/code-review`, record, owner merges. Then PR 2 and PR 3 the same way from fresh branches off main.

### Pull requests
- PR 1: steps 1 to 7 (truth, api and web released together).
- PR 2: look and wording (requirements 10, 11, 12, 15), web only, no logic beyond rendering.
- PR 3: requirement 13 (rest of the audit).

### Risks and mitigations
- Big pages near or over lint limits -> new components in new files; compare eslint output with main for new warnings.
- The api change is read by an older web build -> fields are additive.
- Health data is stale between checks -> show "checked N minutes ago" next to the status.
- Seeded data differs from real use -> tests cover the states directly, the browser check covers layout.

### Proof
- Tests: requirement 1 by `channels-health-list.test.ts`; 5 by `announcements-counts.test.ts`; 2, 3, 4 by `channel-status.test.tsx`; 6, 7, 8 by `announcement-confirmations.test.tsx`; 9 by the notifications test.
- Manual: reseed, open channels, dashboard, announcements and the announcement page; expect the audit items 3, 9, 10, 12, 13, 14, 15, 27, 28 to be gone.

## Deviations log
<Append an entry whenever implementation departs from the steps above. Commit it with the code.>
- 2026-12-08 (PR 1): the notifications page save was fake, so PR 1 wires the email toggles to the existing api (new `lib/notification-events.ts`) and adds the Channel disconnected row. Nothing sends those emails yet; follow-up issue. The Slack part of that page stays as it was.
- 2026-12-08 (PR 1): `channelHealth` is joined in `getChannelsByOrg`, `getChannelsBySpace` and `listChannelSummariesByConnection` (the Telegram connections list), so the integration cards get health without a new route. The dashboard "Channels connected" card now counts connected channels.
- 2026-12-08 (PR 1): the `lib/channel-health.ts` and `ChannelStatus` tests were committed together with the first web code by mistake, so the web failing-test commit is not strictly alone.
- 2026-12-08 (PR 1, after review): requirement 4 is met for Telegram only. The Slack card lists workspaces, not channels, so Slack channel health is on the Channels page and the dashboard. The integrations page hides the Reconnect link because it is already on that page. The Weekly digest row is marked Coming soon (no api event). Save on the notifications page is disabled until the saved choices have loaded.
- 2026-12-08 (PR 2): this PR is stacked on PR 1's branch because both change the same pages; it retargets to `main` once PR 1 merges.
- 2026-12-08 (PR 2): the pale text and blue buttons came from dark-theme Tailwind colours on a light page, so the fix is a colour mapping in the integrations and announcement pages (and the Telegram add-by-chat-id form), plus the shared `gradient-btn` class now using the brand colour. Code blocks on a dark background were left alone. `--color-accent` and `--color-text-muted` were used but never defined; they are now defined.
- 2026-12-08 (PR 2): the message on the announcement page is shown as written, in the page font, labelled "as you wrote it". Rendering Markdown needs a library or a hand-written renderer, so it is later. Telegram no longer shows a 4096 limit because longer messages are split. The setup checklist overlap (audit 24) is not a defect: the sidebar scrolls above it.
- 2026-12-08 (PR 2, after review): the connect dialogs had a dark background, which the text change made unreadable. They are now light (surface variables). Also: `gradient-btn` renamed `primary-btn`, the settings menu item reads "Platforms" (the section is already "Integrations"), link hover colours differ from rest, and the Telegram add-by-chat-id form uses the same inputs as the other forms. Reminder form inputs are dark-themed (audit 34) and left for PR 3.
- 2026-12-08 (PR 3): the partner detail page showed "undefined" channels because the single-partner endpoint returns a list, not a count; it now lists the channels with their health (new `listPartnerChannelsWithHealth`, since existing tests mock `listPartnerChannels`). The reminder, suppression and branding screens and the CRM, webhook and agent-trigger settings were moved from dark-theme colours to the light palette. Onboarding and the Slack Disconnect confirmation were not reviewed in this PR and stay open as a follow-up (#232).
- 2026-12-08 (PR 3, after review): remaining dark inline colours (agent triggers, webhooks, suppression, reminder detail) moved to CSS variables; `PartnerChannel` type moved into `lib/api.ts`; partner channels ordered by name.
