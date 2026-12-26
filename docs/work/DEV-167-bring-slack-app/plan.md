---
stage: plan
status: in-progress
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-26
branch: feat/dev-167-bring-slack-app
---

# Plan: Bring a Slack app you already use into ChannelOps

We add a four-step guided flow for moving a Slack app you already run into ChannelOps, with an honest warning about what
stops working in the old system and every permission, event and address in one place, including a ready-to-paste Slack
app manifest. On the server we add the one thing an own app lacks, an address for button taps, and a check that names
any permission Slack did not grant. It ships as one pull request, with the real Slack walk-through done with the owner's
app and workspace before the review.

## Execution detail

### Files that change
- `api/src/services/slack-own-app-setup.ts` (new): the one list of scopes, bot events and the three addresses, the manifest text, and the comparison of granted against required permissions.
- `api/src/services/slack-own-app.ts` (modified): `OWN_APP_SCOPES` and the addresses move to, or are read from, the setup file so the install link and the on-screen lists cannot differ.
- `api/src/services/slack-own-app-events.ts` (modified): handle a signed button tap for one app, reusing `handleSlackConfirm`, limited to the app's own organisation.
- `api/src/services/slack-ack.ts` (modified): `handleSlackConfirm` takes an optional organisation and ignores a confirmation that belongs to another one.
- `api/src/routes/connectors/slack-own-apps.ts` (modified): `POST /:id/interactions` and `GET /:id/setup`.
- `web/src/lib/bring-slack-app-api.ts` (new): client for the setup route and the existing own-app, channel and import routes.
- `web/src/components/BringSlackAppFlow.tsx`, `BringSlackAppSteps.tsx` (new): the four steps.
- `web/src/app/(app)/settings/integrations/page.tsx` (modified): the "Move a Slack app you already use here" row in the Slack card.
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified): "Moving a Slack app" under 5.1.
- Tests (new): `api/src/__tests__/slack-own-app-setup.test.ts`, `slack-own-app-interactions.test.ts`, `slack-own-app-setup-route.test.ts`; `web/src/__tests__/bring-slack-app-flow.test.tsx`. Modified: `connector-access-rules.test.ts`, `role-route-matrix-connectors.test.ts`.

### Order of work
1. Tests first, then the setup service: lists, manifest and the granted-against-required comparison. Verify: `cd api && npx vitest run src/__tests__/slack-own-app-setup.test.ts`.
2. Tests first, then the button-tap address for an own app, with its signature checks and the organisation limit in `handleSlackConfirm`. Verify: `npx vitest run src/__tests__/slack-own-app-interactions.test.ts src/__tests__/slack-ack*.test.ts`.
3. Tests first, then `GET /apps/:id/setup`, added to the role matrix and the access-rules test. Verify: `npx vitest run src/__tests__/slack-own-app-setup-route.test.ts src/__tests__/connector-access-rules.test.ts src/__tests__/role-route-matrix-connectors.test.ts`.
4. Web steps 1 and 2: the app form, the warning with its tick, and the copyable lists, addresses and manifest. Verify: `cd web && npx vitest run src/__tests__/bring-slack-app-flow.test.tsx`.
5. Web steps 3 and 4: install return, missing-permission list, channel picking with "Invite the app first", audience buttons, Live or Test, the confirm step that names the app, and the result. Verify: same test file; `npm run typecheck && npm run lint && npm run format:check && npm run duplicates` in api and web (lint ceilings 94 and 204 not raised).
6. Walk it in the browser against a real Slack app and workspace with the owner (keys pasted by the owner), record the reinstall-token answer here, then the PRD section, open the PR, `/code-review`, record `review.md`, CI, merge. Verify: the steps in Proof.

### Pull requests
One pull request. It is not split because the new button address and the flow that tells people to use it must ship together.

### Risks and mitigations
- A button tap signed by one organisation's app could name another organisation's confirmation -> the tap is limited to the app's own organisation (step 2), with a test that another organisation's token is ignored.
- The flow tells people to change addresses we cannot change or undo for them -> the warning and the tick are read in the browser walk; nothing is promised about the old system.
- The manifest drifts from what the install link asks for -> both are built from the one list and a test compares them.
- Slack changes its manifest format -> the manifest is also shown as separate lists, so the person can enter them by hand.
- Needs a real Slack app and workspace -> the owner supplies it; until then only unit tests run, and the PR says so.

### Proof
- Tests: setup service (requirements 3, 5), interactions (4), setup route and the role matrix (5), flow (1, 2, 5, 6, 7, 8).
- Manual, in the browser with the owner's Slack app: the warning and tick, copy buttons, install, a deliberately missing permission is named, a private channel shows "Invite the app first", a button tap from a message reaches ChannelOps, and the confirm step names the app. Whether reinstalling keeps the same bot token is tried once and written in the Deviations log.

## Deviations log

- Install leaves the page (Slack's install is a full-page redirect), so steps 3 and 4 are not one in-page flow. `BringSlackAppFlow` holds steps 1 to 3 and ends at the Install button. On return the integrations page already opens the channel picker, so step 4 is that picker: it now carries `SlackSetupCheck` (names the app and workspace, lists any missing permission with "Install again") and shows "Invite the app first" for private channels the app is not in. One audience for the batch, Live or Test and the result per channel are the picker's existing behaviour; the separate confirm step that names the app is replaced by the check at the top of the picker.

- Step 2 first told people to replace their app's manifest, which would erase the other permissions, events and settings of an app already in use. The lists and addresses are now the main route (add only what is missing) and the manifest sits in a fold for a new, empty app, with a warning not to paste it over an app in use.

- Spec point 6 ("Invite the app first" for a private channel the app is not in) cannot be done: walking it in a real workspace showed Slack lists only the private channels the app is already in, so such a channel never reaches the picker. The label is removed. The picker's hint now says that a private channel appears only once the app has been added to it, and how to add it in Slack, in words that fit an own app.
- Walk: Slack's install in a workspace that needs admin approval stops at Submit Request; the install worked in a workspace where the tester is admin. A return through a public address that does not carry the sign-in cookie answers "signed out" (local testing only). A saved, not-installed app can bring its steps back from Manage > Set up in Slack.
