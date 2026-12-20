---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-094-first-time-experience
---

# Plan: First-time experience

We ship this in four pull requests, each useful alone and each tested before the next starts. First the changes a new person sees at once (Spaces hidden, Partners and Segments optional, a clear message before the first send, centred pages). Then channels land in the space the person is working in. The PRD is updated last, so it describes what is true. Nothing is released until you ask: api and web go out together in one tag.

## Execution detail

### Files that change
- `api/src/routes/spaces.ts`, `api/src/repositories/spaces.ts` (modified): `activeSpaceCount` on `GET /api/spaces`.
- `api/src/routes/onboarding.ts`, `api/src/services/onboarding.ts`, `api/src/repositories/channels.ts` (modified): `spaceId` parameter and `hasChannels`.
- `api/src/services/announcement.ts`, `api/src/routes/announcements.ts` (modified): plain "no channel" message, no "Error:" prefix.
- `web/src/contexts/SpaceContext.tsx`, `web/src/components/SidebarNav.tsx` (modified): hide Spaces; show Partners and Segments after the first channel; checklist passes the working space.
- `web/src/components/PageContainer.tsx` (new) and the Channels, Partners, Segments, announcements list, dashboard, Settings and Spaces pages (modified): centred, capped width.
- `web/src/app/(app)/announcements/new/page.tsx` (modified): notice and disabled button, space selector hidden, width cap.
- `web/src/app/(app)/partners/page.tsx`, `segments/page.tsx` (modified): "Optional" label, one-liners, banner only with partners.
- `web/src/app/(app)/settings/organisation` page (modified or new): link to create a second Space.
- `api/src/lib/oauth-state.ts` (modified): optional space in the signed state.
- `api/src/routes/connectors/slack.ts`, `discord.ts`, `telegram.ts` (modified): accept `spaceId`, check rights.
- `api/src/services/channel-home.ts` (new): the one rule for a channel's space. Used by the Slack and Discord sync and Telegram detection.
- `web/src/app/(app)/settings/integrations/page.tsx`, `web/src/lib/api.ts` (modified): send the working space.
- `web/src/app/(app)/channels/page.tsx` (modified): "channels in no space" notice and move control.
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified).
- Tests: `api/src/__tests__/{spaces-count,onboarding-space,format-no-channel,oauth-state-space,channel-home,connector-home-space}.test.ts` (new); web tests next to each changed component.

### Order of work
PR 1 (requirements 1, 3, 10, 11, 12, plus the Settings entry in 2):
1. Failing tests for `activeSpaceCount` and `hasChannels`; then add them. Verify: `cd api && npm test -- spaces-count onboarding-space`.
2. Hide the picker, "Spaces" item and compose selector below two spaces; gate Partners and Segments on `hasChannels`; Settings entry for a second Space. Verify: web tests; browser check with a fresh sign-up (light mode).
3. Optional labels, one-liners, banner rule. Verify: web tests.
4. `PageContainer` and its use on each page; compose cap. Verify: browser at 1440 and 2576 px, equal margins.

PR 2 (requirements 7, 8, 9):
5. Failing test, then the plain error message and `err.message` in the route. Verify: `npm test -- format-no-channel`.
6. `spaceId` on onboarding status; checklist passes it. Verify: api test plus web test.
7. Compose notice and disabled button. Verify: web test; browser: fresh account sees the notice, connecting a channel removes it.

PR 3 (requirements 4, 5, 6):
8. Signed state carries an optional space, old states still verify. Verify: `npm test -- oauth-state-space`.
9. `channel-home` service; Slack, Discord and Telegram call it. Verify: `npm test -- channel-home connector-home-space`.
10. Integrations page sends the working space; Slack and Discord start routes check rights. Verify: tests; local stack with the Telegram invite faked.
11. Channels page "no space" notice and move control. Verify: web test; browser with two spaces.

PR 4 (requirement 13):
12. Edit PRD sections 7 to 7.0.3 and regenerate the HTML. Verify: `python3 build_prd_html.py`; grep finds no "Growth+" in those sections.

Each PR: typecheck, lint (no ceiling raised), format check, api and web tests against a throwaway local Postgres, `/code-review high`, merge once checks are green. The first commit of a fix-shaped step is the failing test.

### Pull requests
- PR 1: What a new person sees (steps 1-4), `Refs #370`.
- PR 2: Before the first send (5-7), `Refs #370`.
- PR 3: Channels go into the working space (8-11), `Refs #370`.
- PR 4: PRD update and unit close (12), `Closes #370`, plan status `done`.
This unit's own PR #371 (intent, spec, plan) merges with PR 4's branch work or first; you decide.

### Risks and mitigations
- Web ahead of api: the web needs the new api fields. -> release together; the web treats a missing `activeSpaceCount` as "show Spaces" so an older api degrades to today's behaviour.
- OAuth state change breaks a connect in progress. -> old format still verified; test for both.
- Lint ceilings (api 99, web 212): new code adds warnings. -> small functions, helpers; never raise a ceiling.
- Hiding Spaces strands a multi-space org. -> requirement 3 test: three spaces behave as today.
- Slack/Discord real OAuth can't be tested here. -> unit tests for state and callback; you run the real connect once after release.

### Proof
- Tests: one named api test per requirement 1, 6, 8, 9, 10, 4/5; web tests for 2, 7, 11, 12.
- Manual: fresh sign-up in a browser shows no Spaces, a notice on compose, then a connected channel clears it; the Channels page is centred at 2576 px; an org with two spaces still shows the picker.

## Deviations log
- 2026-12-20 (PR 1): the Settings entry for a second Space reuses the existing Spaces card, which links to `/settings/spaces` (it already has the "New space" form), with the PRD line as its description. No new Organisation page. The compose space selector was already hidden below two spaces, so it needed no change.
- 2026-12-20 (PR 2): the compose notice and the disabled format button apply when the working space has no channel of either kind (live or test), because formatting accepts a space with only a test channel. The setup checklist still needs a live channel (requirement 9). `complete` stays an organisation-wide fact; only `channelConnected` follows the space. The notice also points to the Channels page when the organisation has channels not added to the space, and tells non-admins to ask an admin.
- 2026-12-20 (PR 3): sync placement passes the ids a sync imported, so a channel someone took out of a space is not put back. Added after review: `POST /api/channels/:id/assign` now needs `canManageSpace`, and `GET /api/channels/unplaced` shows only to org admins and space admins. The install routes refuse an archived space. Connections made before this have no home space and keep the one-space rule.
- 2026-12-20 (PR 4): sections 7 to 7.0.3 only; other "Growth+" mentions elsewhere in the PRD are not touched.
