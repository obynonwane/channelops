# 0033. An organisation can have several bots and apps per platform, a channel can be reached by more than one, and a bot or app is checked before it sends

- Status: Accepted
- Date: 2026-12-24
- Issue: #566

## Context
Today a channel row points at exactly one `platform_connections` row (`channels.platform_connection_id`, unique on `orgId, platform, externalId`), the look partners see (display name, logo, About text) is one set on the organisation, and Slack runs one ChannelOps-owned app configured by environment variables. Customers want several Telegram bots and Slack apps, each with its own name, picture and description, a Space that can brand one differently, the choice of which to send through, and a guarantee that the chosen bot or app is really in each group or channel before anything is sent or scheduled.

## Decision
1. A connection (`platform_connections`) is one bot or app. An organisation may have any number per platform; there is no limit and no price lever (ADR 0029).
2. A channel keeps its home connection (`channels.platform_connection_id`) and gains zero or more additional links in `channel_connections` (channel, connection, `presence` of `present`, `absent` or `unknown`, `checked_at`). The home connection always has a link row.
3. The look of a bot or app is stored in `connection_brandings` (connection, optional Space, display name, description, logo). The look shown to partners is the first of: the Space's row, the connection's default row, the organisation's branding.
4. A connection can be limited to audiences through `connection_audiences`. No rows means no limit. A limited connection is not offered for a channel none of whose audiences it has.
5. An announcement and a reminder store the connection chosen for each platform (`via_connections`, platform to connection id). With none stored, the channel's home connection is used, so nothing changes for one bot or app.
6. Before an announcement is approved or scheduled, before a reminder is saved, and again when the send runs, the api asks the platform whether the chosen bot or app is in each channel. Telegram: `getChatMember` for the bot's own id; Slack: `conversations.info` with that app's token. A result of "not in" refuses the step and names the channels; "could not check" is shown and the person decides. The result is stored in `channel_connections` and refreshed by a "Check again" action.
7. Deleting a connection lists the channels only it reaches and what else goes with it (look, links, audience limits, stored keys), asks for confirmation, then removes them. Channels only it reached are marked removed (`removed_at`); delivery history stays readable.
8. Secrets of a customer's own bot or app (Telegram token; Slack client secret and signing secret) are encrypted in the connection's `meta` with the existing `encryptSecret`, as the Telegram token is today, never in a plain column or a log.

## Alternatives considered
- **Make `channels` unique on `(orgId, platform, externalId, connection)`, one row per bot per group.** Duplicates the channel in every list, audience and history; a group reached by two bots would count twice.
- **A separate "brand" object attached to connections.** One more concept to name and manage; the owner chose the look on the connection with the organisation's branding as the default.
- **Check membership only when sending.** Fails late and unattended for reminders and schedules; the owner asked to check when they are set up.
- **Fix one bot per channel for good.** Rejected by the owner: the sender picks the bot or app, so a group can be reached by several.

## Consequences
Channel lists, the send picker, the dispatcher, the reminder processor and the Channels page learn about connections. The shared ChannelOps bot and Slack app remain the default connections, so customers with one see no change. Inbound webhooks (Telegram updates, Slack events) must find the right connection for each app: by the bot's own webhook path for Telegram and by the app id for Slack. PRD 5.5.8 and the Branding paragraphs describing one bot or app per organisation are superseded by this ADR.

## Later changes
- ADR 0034 (2026-12-26) removes the organisation's branding as the last fallback for a customer's own Slack app or Telegram bot.
