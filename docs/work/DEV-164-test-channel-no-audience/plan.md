---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-24
branch: feat/dev-164-test-channel-no-audience
---

# Plan: A test channel can be added without an audience, the same way on every platform

Three pull requests. First the api: every add-channel route accepts Live or Test, a live channel still needs an audience, a test channel does not, and making a test channel live asks for one; the audience counts and the Telegram invite stop assuming a channel always has an audience. Second the web: one shared "Live or Test?" control, used first in Slack, Telegram and the Channels page switch, with the PRD. Third the same control in every other platform's add-channel step. Each web pull request is walked through in the browser. A real Slack or Telegram add cannot be run here, so those are listed as not verified for you to try after release.

## Execution detail

### Files that change
- `api/src/services/audiences.ts` (modified): `envAndAudienceFields` (`env`, `audiences`, `audiencesByChannel`) with the rule "live needs at least one audience"; `resolveAudienceChoice` returns an empty set for test with none.
- `api/src/repositories/channels.ts` (modified): `upsertChannel` requires an audience only when `env` is not `test`; `insertChannelIfNew` unchanged (live only).
- `api/src/repositories/audiences.ts` (modified): `listAudiencesPage` channel count and `channelsOnlyIn` count live channels only; a way to switch a channel to live and set audiences in one transaction.
- `api/src/routes/channels.ts` and a new `api/src/services/channel-env.ts`: `PATCH` with `audiences`, the 400 message, `PUT .../audiences` allows an empty list for a test channel.
- Connector routes (modified): `slack.ts`, `discord.ts`, `telegram.ts`, `teams.ts`, `google-chat.ts`, `whatsapp.ts`, `line.ts`, `mattermost.ts`, `rocketchat.ts` use `envAndAudienceFields` and pass `env` down; `services/telegram-invites.ts` and `services/telegram-connector.ts` carry `env` in the invite and register a test group with no audience.
- `api/src/__tests__/audience-add-routes.test.ts`, `audiences-required.test.ts`, `audiences.test.ts`, `telegram-connector.test.ts` (modified) and new `test-channel-no-audience.test.ts`.
- `web/src/components/ChannelEnvAndAudience.tsx` (new): the shared control. `AudiencePicker.tsx` unchanged.
- `web/src/components/ChannelEnvControl.tsx` (modified): "Make this a live channel" on a channel with no audience asks for one first.
- Web forms (modified): PR 2 `SlackChannelPicker.tsx`, `integrations/page.tsx` (Telegram invite), `telegram-add-by-chat-id.tsx`, `channels/page.tsx` list text; PR 3 the rest of `integrations/page.tsx` (Discord, Teams, Google Chat, LINE), `DiscordSyncModal.tsx`, `whatsapp-connect-form.tsx`, `self-hosted-chat-modal.tsx`, `channels/google-chat/pick/page.tsx`, `channels/teams/pick/page.tsx`.
- `web/src/lib/api.ts` (modified): `env` in the add-channel bodies and `audiences` in the channel update.
- Web tests (new or modified): `channel-env-and-audience.test.tsx`, `audience-picker.test.tsx`, `connection-channels.test.tsx`, `telegram-add-by-chat-id.test.tsx`, `discord-sync-modal.test.tsx`, `whatsapp-connect-form.test.tsx`, `channel-audiences.test.tsx` and a test for the Channels page switch.
- `SAAS_PRD.md`, `SAAS_PRD.html`, `CLAUDE.md` (modified): PRD 47.15 and the test-channel paragraph; the data-model line "at least one per channel".
- `docs/adr/README.md` and ADR 0032 (modified at plan approval: indexed and set to Accepted).
- Lint ceilings and duplicate thresholds only lowered, never raised.

### Order of work
1. Tests first (api): the add routes accept `env: 'test'` with no audience for each platform and still refuse live with none (the existing `withoutAudience` table gains a test row); `upsertChannel` refuses a live channel with none and allows a test one; `PUT` with `[]` allowed for test and refused for live; `PATCH` to live with no audience and none in the body answers 400, with names applies both; the audience channel count and `channelsOnlyIn` ignore test channels; a Telegram invite with `env: 'test'` and no audience registers the group, and an old session (no `env`) with none is still an old invite. Verify: they fail on main for the right reason.
2. The api changes above. Verify: `cd api && npm test` (4 SAML/SSO files fail to load locally as on main), typecheck, lint (ceiling not raised), `format:check`, duplicates, gitleaks.
3. A read-path test: with an audienceless test channel in a Space, sending to Everyone, an audience and specific channels, one-per-audience, channel list, pick, summary and recent all work, and a real send never reaches it. Verify: that test file.
4. PR 1 opened with the intent, spec, ADR and plan commits: code review, CI, merge.
5. Web tests first for `ChannelEnvAndAudience` (Live shows the picker and is ready only with an audience; Test shows no picker and is ready) and for Slack import, Telegram invite and chat ID, and the Channels page switch (live with no audience asks first). Then the control and those forms. Verify: `cd web && npm test`, typecheck, lint (206), `format:check`, duplicates.
6. Browser walk-through on the local stack (Slack and Telegram faked at the page edge): the import dialog with Test needs no audience and with Live still does; the Telegram invite; the Channels page "Make this a live channel" asks for an audience; "No audience" shows in the list; light mode. Verify: screenshots and the network calls.
7. PRD and `CLAUDE.md` text; `python3 build_prd_html.py` leaves no other diff. PR 2 opened: code review, CI, merge.
8. PR 3: the same control in the rest of the forms, tests first for each (Discord webhook and sync, Teams, Google Chat, LINE, WhatsApp, Mattermost and Rocket.Chat), then browser check of each form that can be opened locally. Plan status `done` in this PR's last commit. Code review, CI, merge.

### Pull requests
1. PR 1 (steps 1 to 4): api only. Gates: api tests on the local Postgres, lint ceiling not up, CI. The old web keeps working (`env` defaults to live).
2. PR 2 (steps 5 to 7): shared control, Slack, Telegram, the Channels page, PRD. Gates: browser walk-through, CI, review.
3. PR 3 (step 8): the other platforms. Gates: tests, browser check, CI, review. All three are released together with ADR 0032.

### Risks and mitigations
- Code outside what the search found may assume an audience -> step 3's read-path test and the existing channel and send tests; the repository insert guard test stays.
- A real send reaching a test channel -> the `env` gate is unchanged and not touched; the read-path test checks it.
- Twelve forms drift -> one shared control and one set of wording; tests per form.
- A test channel made live by mistake with no audience -> the api refuses without audiences, the web asks first.
- No real Slack or Telegram here -> see Not verified.

### Proof
- Tests: requirements 1, 2, 5, 6 and 7 by `test-channel-no-audience` and the changed add-route tests; 3 and 4 by the `PATCH` tests; 8 by `channel-env-and-audience` and the per-form tests; 9 and 10 by the Channels page tests; 11 by the read-path test.
- Manual: the browser walk-throughs. Not verified here: a real Slack import and a real Telegram group added as test channels. The owner tries both after release.

## Deviations log
- PR 1: the telegram invite carries its Live or Test in a small setter (`markInviteAsTest`) instead of a sixth parameter to `createInviteSession`, because lint allows five parameters and the existing invite tests call it with five.
- PR 1: the Live/Test change and the audience for a channel made live run in one transaction only when an audience is being set (`services/channel-env.ts`); otherwise it is the same single update as before. `AudienceChoice.env` is optional and defaults to live, so existing callers and tests are unchanged.
- PR 1: three existing tests were changed, not new ones: `channel-settings.test.ts` and `channels.test.ts` insert a channel straight into the table with no audience, then make a test channel live; under ADR 0032 that now needs an audience, so each fixture gives its channel one. `line-route.test.ts` expects the exact arguments of `connectLineChannel`, which now include `env: 'live'`.
- PR 1: the add-channel route table moved from `audience-add-routes.test.ts` into `helpers/add-channel-routes.ts` so the new test reuses it (email and SMS contact rows stay in the old file).
- PR 1 (review): `upsertChannel` refuses an explicit add (one that names audiences) whose Live or Test differs from the existing channel, with a plain message, instead of silently keeping the old one; a sync that names no audiences still leaves `env` alone. `PATCH /api/channels/:id` refuses `audiences` unless they make a test channel live. The route test stubs the network. The services reuse `ChannelEnv` from `types/index.ts`.
- PR 2: two existing web tests were changed: `connection-channels.test.tsx` passes the new `env` props to `SlackChannelPicker` and expects `env: 'live'` in the import body; `api-audience-bodies.test.ts` expects `env: 'live'` in the Telegram invite body (a new case covers a test invite). `ChannelEnvControl`'s menu was split into small components to stay under the lint ceiling (206).
- PR 3: the four webhook and connect forms in `integrations/page.tsx` (Discord webhook, Teams, Google Chat, LINE) share one Live or Test choice (`formEnv`), because only one is open at a time. Existing tests changed: `discord-sync-modal.test.tsx` (`onSync` now gets `(audiences, env)`), `whatsapp-connect-form.test.tsx` and `self-hosted-chat-modal.test.tsx` (bodies now carry `env: 'live'`). The Teams and Google Chat pick pages (OAuth) are changed the same way but not walked in the browser.
- PR 3 (review): a Discord server sync no longer fails when a channel it finds was already added as the other Live or Test: `upsertChannel` takes `keepEnv` and the sync passes it (api, with a test). The Live or Test choice of the four webhook forms resets to Live when none is open.
