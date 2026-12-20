---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-096-slack-workspaces
adr: none
implements: []
external_refs: ["#376", "SAAS_PRD.md Slack connector section"]
---

# Intent: Connect a Slack workspace once, and choose which channels ChannelOps uses

## Problem
On a real first run the owner connected Slack and ended with two "NubiaPay" connections for the same workspace, the second empty. Pressing "Sync channels" then added the ChannelOps bot to every public channel of the workspace. There is no way to leave a channel out, and no way to take one out afterwards. A customer who does not want the bot in every channel (a private-ish team channel, a social channel) cannot say so.

The cause is in the api. When Slack sends the person back after installing, `exchangeSlackCode` always creates a new connection and never looks for one that already has the same Slack workspace id. The page does open a channel picker right after connecting, but the "Sync channels" button skips it: `POST /api/connectors/slack/connections/:id/sync` imports every channel and makes the bot join each public one.

## Proposed outcome
- Connecting a workspace that is already connected updates the existing connection (new access, new permissions) and keeps its channels. The person is told the workspace was already connected, and no second entry appears.
- "Sync channels" reopens the channel picker. Channels already added stay ticked, newly found channels are unticked, and the bot joins only the channels the person ticks.
- Each channel in the Slack card has a "Remove". It stops ChannelOps sending to that channel and has the bot leave the Slack channel.
- Duplicate connections that already exist are left alone; the person disconnects the extra one. No automatic merge.

## Affected users and systems
- Users: the organisation admin who connects Slack.
- Systems: api (`api/src/services/slack-connector.ts`, `api/src/routes/connectors/slack.ts`, platform connection and channel repositories); web (Settings → Integrations Slack card and channel picker).
- Governing ADRs: 0017 (layering). `SAAS_PRD.md` Slack connector section if it describes sync.

## Constraints
- Disconnecting and reconnecting must keep working, including the path that stays installed when another connection uses the same workspace.
- Never remove a channel's delivery history; "Remove" stops future sends only.
- Plain language in the UI.
- Api and web are released together.

## Open questions
- [x] A second connect of the same workspace: reuse the connection or refuse? Owner: Obinna Johnson
  Decision (owner, 2026-12-20): reuse the existing connection, update its access token and permissions, keep its channels, and say it was already connected.
- [x] What does "Sync channels" do? Owner: Obinna Johnson
  Decision: it reopens the picker. Already-added channels stay ticked, newly found ones are unticked, and the bot joins only the ticked ones.
- [x] Taking a channel out later. Owner: Obinna Johnson
  Decision: a "Remove" on each channel stops sending there and has the bot leave the Slack channel.
- [x] Existing duplicate connections: merge them automatically in a migration, or only prevent new ones and leave clean-up to the person (disconnect the empty one)? Owner: Obinna Johnson
  Decision (owner, 2026-12-20): only prevent new ones; the person disconnects an existing duplicate.

## Acceptance
- Connecting the same Slack workspace twice in a browser leaves one connection with its channels and shows that it was already connected.
- "Sync channels" shows the picker and the bot joins only the ticked channels (checked against a real Slack workspace; recorded in this unit's notes).
- "Remove" on a channel stops sends to it, the bot leaves the Slack channel, and its past deliveries are still listed.
