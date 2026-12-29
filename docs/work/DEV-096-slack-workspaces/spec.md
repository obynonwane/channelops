---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-20
branch: feat/dev-096-slack-workspaces
---

# Spec: One Slack workspace, one connection, and only the channels you pick

Connecting a Slack workspace that is already connected refreshes the existing connection instead of adding a second one. "Sync channels" opens the channel picker, and the bot joins only the channels you tick. Each channel in the Slack card gets a "Remove": ChannelOps stops sending there, the bot leaves the Slack channel when Slack allows it, and past deliveries stay visible.

## Requirements
1. When Slack sends the person back and the organisation already has a Slack connection with the same workspace id (`meta.teamId`), the api updates that connection (new token, bot user id, granted scopes, workspace name, status `active`) and creates no new one. Channels already added stay.
2. The callback redirect for that case carries `connected=slack&id=<id>&already=1`, and the Integrations page shows "This Slack workspace was already connected. Its access has been refreshed." instead of the plain success message. A different workspace still creates a new connection.
3. The `already` reuse is limited to the same organisation. The same workspace connected by two organisations stays two connections (existing behaviour, `listSlackConnectionsForTeamAcrossOrgs`).
4. `POST /api/connectors/slack/connections/:id/sync` is no longer called by the web. The "Sync channels" button opens the channel picker. The route stays for older web builds but joins no channels; it imports only channels the organisation already has for that connection (refreshing their names) and returns `{ imported, skipped }` as before.
5. The picker (`GET /connections/:id/channels`) marks each Slack channel `added: true` when the organisation already has it for this connection, and the web ticks those. New channels are unticked.
6. `POST /connections/:id/channels` with `channelIds` imports and joins only those channels (today's behaviour). Ticking nothing is not allowed on this route (existing `min(1)`).
7. `DELETE /api/channels/:channelId` for a channel that has deliveries must not fail. A new route `POST /api/connectors/slack/connections/:id/channels/:channelId/remove` (org admin only, same check as install) marks the channel removed, and then asks Slack to make the bot leave (`conversations.leave`). If Slack refuses or the app lacks permission, the channel is still removed here and the response says `botLeft: false` so the page can tell the person to remove the app in Slack.
8. A removed channel is not listed in Channels, not offered when composing, not counted, not sent to (the dispatcher skips it as it skips a channel that does not exist), and not shown in the Slack card. Its delivery history, including per-channel results on past announcements, is kept and still shows the channel name.
9. Ticking a removed channel again in the picker brings it back with its settings (same row), clears the removal and joins the bot again.
10. Removing a channel does not need new Slack permissions to succeed. No reconnect is asked of existing customers.
11. Existing duplicate connections are not touched. The person disconnects the extra one with the existing disconnect button.

## Design

```
Slack OAuth callback -> exchangeSlackCode(db, code, orgId)
   -> find org's slack connection with meta.teamId = team.id
        found:  update token/scopes/name/status, return { connectionId, already: true }
        none:   create connection,               return { connectionId, already: false }
```

Layers follow ADR 0017: the route handles HTTP, `slack-connector.ts` holds the logic (reuse, picker flags, remove and leave), repositories hold the queries.

### Data
Migration `0096_channel_removed_at.sql`: `ALTER TABLE channels ADD COLUMN removed_at timestamptz` (nullable, no default needed). DOWN drops the column (code that reads it ships in the same unit, so the DOWN is safe; the column is additive). No backfill. A partial index is not needed for the volumes involved.

A hard delete is not used because `delivery_log.channel_id` references `channels.id` without a delete rule, so a channel with deliveries cannot be deleted, and the intent says history is kept.

Repository changes: a `findSlackConnectionByTeam(db, orgId, teamId)` query, `updatePlatformConnectionAccess`, `markChannelRemoved` / `clearChannelRemoved`, and the channel list, count, space-listing and dispatcher lookups exclude rows where `removed_at is not null`. `upsertChannel` clears `removed_at` (requirement 9).

### Interfaces
- `GET /callback`: adds `&already=1` to the redirect (requirement 2).
- `GET /connections/:id/channels`: each channel gets `added: boolean`.
- `POST /connections/:id/channels/:channelId/remove`: Zod params `{ id: uuid, channelId: uuid }`; response `{ removed: true, botLeft: boolean }`; 404 for a channel of another connection or organisation; 403 for non org admins.
- Web, Settings → Integrations Slack card: "Sync channels" becomes "Choose channels"; each channel row has "Remove" with a confirmation naming the channel ("ChannelOps will stop sending to #general and leave it. Past messages stay in your history."). Plain wording, no "variant" or "sync".
- No new environment variables. API contract changes (`added`, `already`, the remove route): api and web are released together.

## Policy check
+--------------------------------------------+--------+----------------------------------------------------------------+
| Policy                                     | Result | Note                                                           |
+============================================+========+================================================================+
| Consistent with SAAS_PRD.md (or the        | pass   | The PRD Slack section is checked in the plan; a line is added  |
| departure is stated)                       |        | if it describes sync as importing everything                   |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Locked stack and accepted ADRs not         | pass   | Drizzle migration, Hono route                                  |
| contradicted, or a new ADR                 |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| CLAUDE.md product rules hold (plain        | pass   | `removed_at` is a UTC timestamp; env gate untouched            |
| language, env gate, UTC, one variant per   |        |                                                                |
| platform)                                  |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Layering: routes HTTP only, services       | pass   | Routes call the service; queries in repositories               |
| logic, repositories queries                |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Migrations have a working DOWN and replay  | pass   | 0096, additive; the migration round trip runs in CI or a       |
| on an empty database                       |        | throwaway local Postgres                                       |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Tenant isolation: no query can return      | pass   | New queries take `orgId`; the duplicate check is per           |
| another org's rows                         |        | organisation                                                   |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Secrets stay out of code, logs, images,    | pass   | Tokens stay encrypted; no new variable                         |
| telemetry; new env vars in .env.example    |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| API contract change: api and web released  | pass   | Stated above                                                   |
| together                                   |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated | pass   | PRD Slack section if needed                                    |
| in this unit                               |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Decision made or changed (write the ADR    | no     | Soft removal of one table's rows is a local choice, not a      |
| now)                                       |        | stack decision                                                 |
+--------------------------------------------+--------+----------------------------------------------------------------+

## Flagged concerns
1. **Reach of `removed_at`.** About 22 non-test files read the channels table. Each query that lists or sends must skip removed channels, or a removed channel could still receive a message. The plan lists them one by one and a test checks the dispatcher refuses a removed channel. Alternative I rejected: reuse a different existing field (no field means "removed" cleanly).
2. **The bot may not be able to leave.** Slack's `conversations.leave` needs a permission the app does not ask for today. I chose not to ask existing customers to reconnect; the removal still takes effect here, and the page tells the person to remove the app from the channel in Slack when `botLeft` is false. New installs could request the permission later (a separate decision).
3. **Real Slack check.** Only you can run the connect, pick, remove and leave steps against a real workspace (the intent's acceptance asks for it).

## Open questions resolved
- Second connect of the same workspace -> reuse, refresh access, say it was already connected (requirements 1 and 2).
- What "Sync channels" does -> opens the picker (4 and 5).
- Taking a channel out later -> "Remove" stops sends, bot leaves (7 and 8).
- Existing duplicates -> left alone (11).

## Out of scope
- Merging existing duplicate connections.
- Asking Slack for extra permissions at install.
- The same behaviour for Discord or Telegram.
- Removing a channel from other platforms' cards.

## As built
The accepted text above is kept. What shipped differs in these ways (the plan's Deviations log has the dates):
- Only the Slack picker brings a removed channel back; other connectors' background upserts leave it removed (requirement 9 and the Data section).
- "Not counted" (requirement 8) covers lists, the dashboard count, snapshot, summaries, partner pages, search, the picker and every send path. Analytics, data export, the conversations list, reply dispatch and corrections keep removed channels so history stays complete.
- Requirement 7's opening sentence about `DELETE /api/channels/:channelId` is not implemented: that route is unchanged, and Remove goes through the new Slack route.
- The bot leaves only when Slack allows it and no other organisation uses the same channel; otherwise `botLeft` is false. The intent's "the bot leaves" is met only on those terms.
- Rollback: redeploy the previous api, worker and web before `migrate down` of 0096, because the current code selects `removed_at`.
- A unique index for one connection per workspace is not part of this unit (#https://github.com/obynonwane/channelops/issues/382).
