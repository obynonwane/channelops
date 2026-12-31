---
stage: plan
status: approved
spec: ./spec.md
intent: ./intent.md
author: claude
created: 2026-12-31
branch: feat/dev-184-discord-own-bot
---

# Plan: A customer connects their own Discord bot

This ships in two pull requests. The first adds the two api routes that check a pasted bot token and connect a chosen server,
with the tests that prove everything else already works through the customer's own token. The second adds the "Use your own
bot" dialog to the Discord card, the "Your bot" label and the reconnect action. The shared bot is untouched, and nothing
changes for a customer who does not use this.

## Execution detail

### Files that change
- `api/src/services/discord-own-bot.ts` (new): `checkOwnBot` and `connectOwnBot`.
- `api/src/services/discord-connector.ts` (modified): export the permission integer and the Discord request helper for reuse.
- `api/src/routes/connectors/discord.ts` (modified): `POST /own-bot/check` and `POST /own-bot/connect`.
- `api/src/lib/public-connection.ts` (modified): show `own` and `botName` of the meta; `botId` stays hidden.
- `api/src/__tests__/discord-own-bot.test.ts` (new): check and connect, errors, update-not-duplicate, token never returned.
- `api/src/__tests__/discord-channel-picker.test.ts` and `worker/src/__tests__/discord-sender.test.ts` (modified or new case): an own-bot
  connection works with the shared variables unset.
- `api/src/__tests__/role-route-matrix-connectors.test.ts` (modified): rows for the two routes.
- `deploy/RUNBOOK.md`, `SAAS_PRD.md` and `SAAS_PRD.html` (modified): the own-bot path.
- `web/src/lib/api.ts` (modified): `connectors.discord.ownBot.check` and `.connect`.
- `web/src/components/DiscordOwnBotModal.tsx` (new) and `web/src/__tests__/discord-own-bot-modal.test.tsx` (new).
- `web/src/app/(app)/settings/integrations/page.tsx` (modified): "Use your own bot", "Your bot: NAME", and Reconnect on an own-bot row.

### Order of work
PR 1 (api):
1. Failing tests in `discord-own-bot.test.ts`: check lists bot and servers and stores nothing; a refused token answers the plain
   sentence; `installUrl` carries the bot id and the thread permissions; `messageContentIntent` true, false and null; connect refuses
   a server the bot is not in and a 403 channel probe; connect saves `meta` with the encrypted token and `own: true`; a second connect
   for the same server updates the row; no response or log holds the token. Verify they fail: `cd api && npx vitest run src/__tests__/discord-own-bot.test.ts`.
2. Implement `discord-own-bot.ts` and the two routes (Zod bodies, `requireConnectorAdmin`, home Space saved as the install does);
   export the shared permission integer. Verify: the same test file passes, then `cd api && npm run typecheck && npm run lint` (ceiling 92).
3. `publicConnection` gains `own` and `botName`; test that `botId` and the token are still hidden. Verify: `npx vitest run src/__tests__/public-connection*`.
4. Role matrix rows for both routes, proved with the success path against a faked Discord. Verify: `npx vitest run src/__tests__/role-route-matrix-connectors.test.ts`.
5. One test per reader of a connection's token (sync, channel list, send, reply watcher) with `DISCORD_*` unset and an own-bot meta.
   Verify: api and worker test files pass.
6. RUNBOOK and PRD text, `python3 build_prd_html.py`. Verify: `python3 tools/docs/grid-tables.py --check deploy/RUNBOOK.md` and the prd-html check.
7. Before the push: `npm run format:check`, `npm run duplicates`, env-example check, gitleaks. Open PR 1, `/code-review`, merge.

PR 2 (web):
8. Failing tests in `discord-own-bot-modal.test.tsx`: steps and token field; "Check bot" shows the name, the intent notice, the server
   picker or the add link with "Check again"; a refused token shows the plain sentence; "Connect server" calls connect and then the
   picker opens. Verify they fail on main.
9. Implement the dialog, the api client and the Discord card changes ("Use your own bot", "Your bot: NAME", Reconnect on an own bot
   opens the dialog; the channel list's Reconnect link already lands on this page). Verify: `cd web && npx vitest run src/__tests__/discord-own-bot-modal.test.tsx`,
   then typecheck, lint (ceiling 204), format, duplicates, full suite.
10. Browser check with a local api and a faked Discord: paste a token, see the bot and servers, connect, see the channel picker and
    "Your bot", reconnect with a new token and see one row. Verify in the browser.
11. Open PR 2, `/code-review`, merge. Set this plan's status to `done` in PR 2's last commit.

### Pull requests
- PR 1: steps 1 to 7. Gate: api and worker checks, review, role matrix proven.
- PR 2: steps 8 to 11. Gate: web checks, browser check, review.
- Neither PR changes the shared bot, so either can be released alone; the dialog needs PR 1 first.

### Risks and mitigations
- A real Discord answers differently from the fake (for example `/applications/@me` flags) -> `messageContentIntent` is null when the
  answer is missing, and null never blocks.
- A customer pastes a user token or a client secret by mistake -> Discord refuses it, and the plain sentence points at the Bot tab.
- The token travels twice (check, then connect) -> both over HTTPS to the api only; nothing is stored until connect; never logged.
- A rotated token breaks a connection silently -> reconnect is one dialog and updates the same row.

### Proof
- Tests: requirements 1 to 5 and 7 by `discord-own-bot.test.ts`; 6 by step 5; 8 by the role matrix; 9 and 10 by the modal test and the browser check; 11 by the unchanged shared-bot tests passing.
- Manual: a throwaway Discord application and a test server: paste, check, connect, sync channels, send, reply, then reconnect with a reset token.

## Deviations log
- 2026-12-31: PR 1 review. A server already connected through the shared bot is not rewritten by an own-bot connect: it is refused with a plain sentence (spec requirement 5 now applies to own-bot rows only). A reconnect also sets the connection active again. `own-bot/check` has the standard rate limit, and Discord's 429, 5xx and network failures answer "Discord is busy" instead of "bad token".
