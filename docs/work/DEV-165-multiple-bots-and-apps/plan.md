---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-24
branch: feat/dev-165-multiple-bots-and-apps
---

# Plan: Several Telegram bots and Slack apps, each with its own look

Five pull requests, Telegram first. First the foundation in the api: the new tables, the look of a bot, the audience limit, the "is the bot in this group" check for Telegram, and delete with a preview. Second, sending: announcements and reminders remember which bot to use, check it when approved, scheduled or saved and again at send time, and the worker sends with that bot and its look. Third, the screens for Telegram: list and add bots, edit looks (default and per Space), limit to audiences, delete, "Send through", and the Channels page by bot. Fourth, the Slack api: finding the right app for each incoming Slack message, adding your own app, and the channel check. Fifth, the Slack screens, "ask us to make a bot or app" for both platforms in the admin app, and the product text. Every screen pull request is walked through in the browser. Real Telegram groups and real Slack workspaces cannot be used here, so what needs them is listed as not verified for you to try after release.

## Execution detail

### Files that change
- `api/migrations/0115_bots_and_apps.sql` (new): `connection_brandings`, `channel_connections` (backfilled), `connection_audiences`, `via_connections` on `announcements` and `reminder_configs`, RLS policies; DOWN drops them.
- `api/src/db/schema.ts` (modified) and the matching Drizzle tables.
- `api/src/repositories/connection-brandings.ts`, `channel-connections.ts`, `connection-audiences.ts`, `connections.ts` (new): queries, all with `orgId`.
- `api/src/services/connection-look.ts` (new): resolves Space look, else connection look, else organisation look.
- `api/src/services/bot-presence.ts` (new): the membership check per platform, result mapping (present, absent, could not check), storage, ten-minute reuse.
- `api/src/services/connection-delete.ts` (new): the delete preview and the delete.
- `api/src/routes/connections.ts` (new): list, look, Space look, audiences, check, delete preview, delete.
- `api/src/routes/announcements.ts`, `routes/reminders.ts` and their services (modified): accept `viaConnections`, run the audience rule and the membership check on approve, schedule and save.
- `api/src/routes/connectors/telegram.ts`, `services/telegram-connector.ts` (modified): "add your own bot" as one of several; one webhook per bot kept.
- `api/src/routes/channels.ts` and `repositories/channels.ts` (modified): `connectionId` filter, each channel's bots and apps.
- `api/src/routes/connectors/slack.ts`, `services/slack-connector.ts`, `services/slack-install-links.ts`, the Slack events route (modified), `services/slack-apps.ts` (new): own app keys encrypted in `meta`, install with that app's OAuth, events found by app id and verified with that app's signing secret.
- `api/src/routes/managed-bots.ts`, `repositories/managed-bot-requests.ts` (modified): Slack requests, several pending at once.
- `worker/src/processors/channel-dispatch.ts`, `announcement.ts`, `reminder.ts`, `ack-poll.ts`, `lib/telegram-token.ts` (modified): choose the stored connection, its token and look, re-check, fail the channel in plain words.
- `web/src/app/(app)/settings/integrations/*`, `settings/branding/*`, a new connection page, `SendToPicker` and the reminder form, `channels/page.tsx`, `web/src/lib/api.ts` (modified or new).
- `admin/` request queue (modified): fulfil a Slack or Telegram request with the finished connection.
- `SAAS_PRD.md`, `SAAS_PRD.html`, `CLAUDE.md` (modified); `docs/adr/README.md` and ADR 0033 (indexed and Accepted at plan approval).
- Tests: new api and worker test files per new service and route (`connection-look`, `bot-presence`, `connection-delete`, `connections-routes`, `announcement-via-connections`, `reminder-via-connections`, `dispatch-via-connection`, `slack-apps-events`), changed tests listed in the Deviations log.

### Order of work
1. PR 1. Migration 0115, schema, repositories. Verify: migration up, down, up on an empty local Postgres; repository tests.
2. PR 1. `connection-look` and the audience rule as services with tests first. Verify: `npx vitest run connection-look`.
3. PR 1. `bot-presence` for Telegram (`getChatMember` for the bot's own id) with mocked `fetch`: present, left, kicked, chat not found, rate limit. Verify: its test file.
4. PR 1. `connections` routes: list, look, Space look, audiences, check, delete preview and delete; tenant and role tests. Verify: route tests, `npm run typecheck`, lint ceiling 95, duplicates.
5. PR 2. `via_connections` on announcements and reminders: accept, store, refuse with the plain list when a bot is missing or not allowed. Verify: announcement and reminder route tests.
6. PR 2. Worker: dispatch with the chosen connection, its token and its look, re-check, per-channel plain failure. Verify: worker tests; `cd worker && npm test`.
7. PR 3. Web for Telegram: bot list and add, look and Space look, audience limit, delete with preview, "Send through", reminder form, Channels page filter and group by. Verify: web tests, typecheck, lint ceiling 206, browser walk-through in light mode.
8. PR 4. Slack events found by app id and verified with that app's signing secret, tested before anything else in this PR. Verify: `slack-apps-events` tests (valid, wrong secret, unknown app).
9. PR 4. Own Slack app keys and install with that app's OAuth; the channel check with `conversations.info`. Verify: Slack connector tests with mocked `fetch`.
10. PR 5. Slack screens, "ask us to make a bot or app" for both platforms, admin fulfil, PRD and CLAUDE.md, plan status `done` in the last commit. Verify: web and admin typecheck, browser walk-through, PRD HTML regenerated.

### Pull requests
- PR 1 (api): steps 1 to 4. `Refs #566`. Gate: api checks and 3000+ tests green on a local Postgres.
- PR 2 (api and worker): steps 5 and 6. `Refs #566`.
- PR 3 (web): step 7. `Refs #566`. Gate: browser walk-through.
- PR 4 (api): steps 8 and 9. `Refs #566`.
- PR 5 (web, admin, docs): step 10. `Closes #566`.
- Release: api and web together (same tag), migration 0115 first. No tag without the owner's approval.

### Risks and mitigations
- Slack events for several apps could be accepted with the wrong secret -> the event route looks the app up by its id and verifies with that app's secret only; an unknown app id is refused; tested first (step 8).
- A large send makes one membership call per channel -> calls are batched and rate limited per platform, results reused for ten minutes, and at send time a failing channel is failed and named, not skipped.
- A "could not check" taken as "not in" would block real sends -> only a definite answer from the platform means "not in"; errors and limits are "could not check".
- Deleting a bot removes channels people use -> the preview lists them and the person confirms; channels are marked removed, history stays.
- Branding rows could show another organisation's look -> every table has `org_id`, queries require it, tests cover a connection id from another organisation.
- Existing customers see a change -> with one connection per platform no new choice or screen shows; a test covers the single-bot path.

### Proof
- Requirement 1 to 3 and 12: connection list and add tests (api, web), single-bot regression test.
- Requirement 5 and 6: `connection-look` tests and the Branding screens in the browser.
- Requirement 7 to 9: announcement and reminder route tests, dispatch tests, the Send screen in the browser.
- Requirement 8: `bot-presence` tests for each platform answer.
- Requirement 10 and 11: Channels page and delete preview tests and browser walk-through.
- Requirement 13: role tests (Org Admin, Space Admin, Operator, Viewer).
- Manual after release (not verifiable here): a real Telegram group with two bots, a real Slack workspace with two apps, a bot removed from a group before a scheduled reminder.

## Deviations log
- PR 1: deleting a bot or app reuses `disconnectConnectionAtomically`: the connection row is kept as `disconnected` with its keys cleared when removed channels still point at it (history), or deleted when none do. Channels another bot or app is in move to it first; channels only it reached get `removed_at`.
- PR 1: `connectCustomBot` now looks a bot up by its own name and adds a second connection when the organisation has a different bot, instead of turning the organisation's one Telegram connection into the own bot. Groups on the shared bot stay on it. Existing tests changed: `telegram-custom-bot.test.ts` (mocks the new lookup, one new case) and `telegram-custom-bot-flow.test.ts` (connecting another bot now adds a connection and leaves the first one and its groups alone). Starting a group invite and the group-registration paths still use the organisation's oldest Telegram connection until PR 2 and PR 3 let the person choose.
- PR 1: the Space look route puts the Space in `:id` (so `requireSpaceManager` applies) and the bot in `:connectionId`.
- PR 1 (review): the other Telegram own-bot routes keep working with several bots because `findConnectionForPlatform` now returns the organisation's own bot (oldest first) before the shared one, and removing a group uses the group's own connection. A "could not check" answer is never stored over a known one; checks run eight at a time; a bot whose token cannot be read is "could not check" for that pair; deleting a bot clears it from what announcements and reminders chose; the Space look route refuses a Space that is not the organisation's. The look body is a partial update (a field left out is kept, an empty string clears it).
- PR 2: the test files are named `via-connections` (api service), `announcement-via-connections` (api routes, real Postgres), `dispatch-via-connection` and `reminder-via-connection` (worker), not the names in the plan. `announcement-ack-seed-order.test.ts` gets one added mock line for the new check, nothing else changed.
- PR 2: the gate runs in `submitAnnouncement` (before approval or send) and `approveAndSend` (so scheduling and every approval route are covered), on reminder create and on a reminder edit that changes the bot or the recipients. An answer of "could not check" never refuses: the screens show it (PR 3) and the person decides.
- PR 2: the worker checks a group at send time only when a bot was chosen for that platform (a send with no choice behaves as before), reuses a "present" answer under ten minutes old so a send right after the check asks Telegram nothing more, and fails only that channel with the plain words. A reminder round leaves a group the bot is not in pending and logs the reason, since a reminder has no delivery row. The look (Space, then bot or app, then organisation) is resolved for every send; a failed read of it falls back to the organisation's look.
- PR 2: Slack and the other platforms are not re-checked at send time until PR 4; a chosen bot or app of those platforms that was never linked to the channel is refused with "No bot or app can send here".
- PR 2 (review): the api check asks Telegram only for platforms where a bot was chosen (a default send is not slowed or refused for one group that lost the bot); a chosen app of another platform that is not linked to the channel is refused by the api too, so approval and send agree; a reminder round skipped because the bot is not in the group counts as a send so `maxSends` still ends it; a Telegram answer with no member in it is "could not check" in the worker as in the api.
- PR 3: the Channels page filters by bot (a channel matches its home bot or any bot it is linked to), which needs a `connectionId` query on `GET /api/channels` (api change, test `channels-by-bot`). "Group by bot" is not built: the filter answers "which channels does this bot reach", and grouping stays later if asked. The Space look (a Space Admin's own name and picture for a bot) has its api route since PR 1 but no screen yet; it moves to PR 5 with the Slack screens so both platforms get it together. "Send through" shows only with two or more Telegram bots, and the server (not the screen) checks and names the groups the bot is not in, so a refused send shows the api's sentence.
- PR 3: the browser walk-through covered the bot list, saving a look, the delete preview, the compose "Send through" (the choice was saved on the draft) and the Channels filter. The reminder form uses the same component and was not walked separately.
- PR 3 (review): deleting a bot reloads the page's own group list; a failed load clears on the next good one and a superseded load is ignored; the audience picker reads every audience; the chosen bot resets when the Space changes; the bot filter hides and clears for a non-Telegram platform; the delete text no longer shows an empty "Also removed"; the reminder form compares the bot choice key by key.
- PR 4: events of an own Slack app go to `/api/connectors/slack/apps/:id/events` and the app is found by the unguessable connection id in the address, not by the `api_app_id` in the body, so the app's own signing secret is checked before the body is parsed. The shared `/events` routes are unchanged. The install and callback are `/apps/:id/install` and `/apps/:id/callback`, each with that app's own client id and secret; the two addresses the customer pastes into Slack are returned when the app is saved.
- PR 4: an uninstall, token revoke or archived channel seen on an own app acts only on that connection (the shared handler acts on every connection of the team). Channel membership for Slack is read with `conversations.info` (`is_member`), at setup/schedule in the api and again at send time in the worker, with the same rule as Telegram: only a definite "no" refuses. Tests: `slack-own-app`, `slack-own-app-routes`, `slackPresence` cases in `bot-presence`, and a Slack case in `dispatch-via-connection`.
- PR 4 (review): a `tokens_revoked` event revokes an own app only when its bot id is in `tokens.bot`; the shared handler's team lookup skips own apps so uninstalling the shared app never revokes a customer's own app; the own-app install asks for `channels:history`, `groups:history` and `reactions:read` so monitoring and confirmations work; Slack "not a member" of a public channel is "could not check" (an app with `chat:write.public` posts there anyway), only a private channel is "absent"; the worker refuses a chosen Slack app that was never linked to the channel (other than its home app) even when Slack cannot answer. Accepted for later: repeated saves of the same app leave extra pending rows, and a home Space is not set for own apps (PR 5 screens).
- PR 5 is split in two. PR 5a (web): the Slack screens (add an own app with the step-by-step help, the two addresses to paste into Slack, the install button, the list with look, audience limit, delete), the Space look screen for both platforms, and "Send Slack messages through" for own apps. PR 5b: "ask us to make a bot or app" for both platforms (api, web, admin), the PRD and CLAUDE.md. `TelegramBots` is renamed `BotsAndApps` and takes a platform; the Slack list shows only a customer's own apps (workspaces connected through the shared app stay in the platform card above). The browser walk-through covered adding an app, the addresses and install button, the not-installed row, and saving a Space look (row stored for the Space). The real Slack install is not verified here.
- PR 5b: the browser walk-through covered asking for a Slack app (form, saved, listed as "We are on it") in the Integrations page; the new admin page was checked by api tests and a curl with a minted staff token, not in a browser (the admin sign-in needs an OTP email). The old staff routes under `/api/managed-bots/admin/*` read an `x-admin-token` header the admin app never sends, so no staff screen could use them. They moved to `/admin/managed-requests` (same Bearer sign-in as every other staff route), with a new admin page "Bot and app requests". The customer routes changed from `my-request` (one) to `my-requests` (a list) and `DELETE my-requests/:id`; asking now needs an org admin or connector admin. Several requests can be open (one per name and platform). The old Telegram request form inside the Integrations page was replaced by one `AskUs` component used for Telegram and Slack. A Slack request is fulfilled by pasting the app's keys (the connection is saved as not installed; the customer installs it). Lint ceilings lowered: api 95 to 94, web 206 to 205. Tests: `managed-bots`, `admin-managed-bots`, `managed-bot-staff-list`, `admin-session-revoked` (the managed-bot case now covered by the /admin routes), `ask-us` (web).
- Follow-ups (#573): staff fulfil and reject write `managed_request.fulfil` and `managed_request.reject` to the admin audit log (no keys, an audit failure never undoes the request). Saving a Slack app again with the same client id updates the not-installed row (staff fulfilling a request always add a new row); installing an own app from a Space makes that Space its home (`?spaceId=` on `/apps/:id/install`, saved in the callback). The worker reads a bot's looks once per 5 seconds per bot (short, so an edited look shows on the next send). A Slack import returns `refused: [{ name, reason }]` for a channel whose Live or Test choice cannot be applied (the rest are imported) and the picker names them. `GET /bot-info`, `POST /invite` and `POST /channels` of the Telegram connector accept `connectionId`, and the Integrations screens show "Add the group through" with two or more bots. Reminders reaching test channels by explicit id is its own issue (#574).
