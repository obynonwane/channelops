---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-26
branch: feat/dev-166-bring-telegram-bot
---

# Plan: Bring a Telegram bot you already use into ChannelOps

Three small API routes read the bot, check each pasted chat and then, on confirmation, connect the bot and add the good channels. A guided flow in the Telegram card walks the person through it, with a tick box when the bot's messages go elsewhere today and an optional, editable test message. It ships as one pull request, api first in the same PR, with no migration.

## Execution detail

### Files that change
- `api/src/services/telegram-bring-bot.ts` (new): inspect, check, bring; already written, to be trimmed to one audience per batch and `testText`.
- `api/src/routes/connectors/telegram-bring.ts` (new): the three routes; `app.ts` mounts them.
- `api/src/__tests__/telegram-bring-bot.test.ts`, `telegram-bring-route.test.ts` (new) and `connector-access-rules.test.ts` (modified, three rows).
- `web/src/lib/connections-api.ts` (modified): three client calls.
- `web/src/components/BringBotFlow.tsx` (new) and a test; `web/src/app/(app)/settings/integrations/page.tsx` (modified): one `ActionRow` in "Other ways to add".
- `SAAS_PRD.md` and its HTML (modified): connectors section.

### Order of work
1. Change the prototype to the accepted spec: one `audience` per batch (400 before anything changes for a live batch without one), `testText` instead of `sendTest`, tests first. Verify: `cd api && npx vitest run src/__tests__/telegram-bring-bot.test.ts src/__tests__/telegram-bring-route.test.ts src/__tests__/connector-access-rules.test.ts`.
2. api typecheck, lint (ceiling 94), format, duplicates. Verify: `npm run typecheck && npm run lint && npm run format:check && npm run duplicates` in `api`.
3. Web client calls and `BringBotFlow` with tests first (steps, tick box when delivered elsewhere, per-line results, edit-able test text). Verify: web vitest on the new test, typecheck, lint (ceiling 204), format, duplicates.
4. Wire the entry into the Telegram card. Verify: page renders; walk it in the browser against the local api and the throwaway bot.
5. Walk it in the browser end to end (token, list with one good and one bad chat, confirm, results, test message). Verify: the throwaway bot's private channel receives the test text; the bad chat shows its reason.
6. PRD section, then open the PR, `/code-review`, record in `review.md`, CI, merge.

### Pull requests
One PR for the whole unit.

### Risks and mitigations
- Connecting takes the bot's webhook from another system -> the tick box says so in plain words and `inspect` changes nothing.
- Partners see the test message -> off by default, text editable, prefilled "Test message, please ignore."
- Partial success leaves the bot connected with fewer channels -> per-channel results; the person can run it again for the rest.
- Telegram slow or rate limiting for 30 chats -> checks run five at a time.

### Proof
- Tests: service (inspect host only, no token in the result, check reasons, no connect when nothing can be added, one audience per batch, test text only when given), routes (validation, 30 limit, never echoes the token), access rules (Org Owner/Admin only), web flow.
- Manual: the browser walk in step 5, honestly noting what real Telegram behaviour was not covered (a bot whose webhook is elsewhere is simulated).

## Deviations log
- 2026-12-26: the api prototype was written before the intent, spec and plan; the plan's step 1 brings it in line with the accepted spec.
- 2026-12-26: step 2 of the web flow changed from a text box to rows (Chat ID and Name boxes) on the owner's request after seeing it in the browser; spec amended.
- 2026-12-26: the confirm step names the bot and the bot list refreshes after a move; both found in the browser walk and added to the web flow.
