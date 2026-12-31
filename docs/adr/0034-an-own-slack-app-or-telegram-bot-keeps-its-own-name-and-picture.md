# 0034. An own Slack app or Telegram bot keeps its own name and picture unless a look is set on purpose

- Status: Accepted
- Date: 2026-12-26
- Issue: #684

## Context
ADR 0033 point 3 gives the look partners see as the first of the Space's row, the connection's default row, and the organisation's branding. For the shared ChannelOps bot and Slack app the organisation's branding is the only identity the sender can carry, so it stays the last fallback. A customer who connects their own Slack app or their own Telegram bot already has a name and a picture where they made it. Falling back to the organisation's branding there overrides them: Slack gets `username` and `icon_url`, and Telegram gets the organisation name as a heading line.

## Decision
1. For a connection that is the customer's own, the organisation's branding is not a fallback. Own means a Slack connection with `meta.ownApp` true, or a Telegram connection with its own token and `sharedBot` not true.
2. The look then comes from the Space's row or the connection's default row if either has one; with neither, nothing is sent, so Slack and Telegram show the app's or bot's own name and picture.
3. The shared bot and shared app keep the full cascade of ADR 0033 point 3.
4. On a channel shared with another company the organisation name is still sent, so the message says who it is from.
5. A Slack connection made with a pasted token, not an own app, keeps the organisation's look until the owner decides otherwise.

## Alternatives considered
- **Make the organisation's look always apply and let customers clear it.** Customers would have to know to do so for every bot, and the default would misrepresent a bot they named themselves.
- **Copy the app's name and picture into the connection's look when it is connected.** Goes stale when they change it in Slack or BotFather.

## Consequences
`orgLookFor` and `sharedAwareLook` (`worker/src/lib/own-identity.ts`) decide the fallback for announcements, reminders and the older announcement path. The look form says which identity applies when its fields are empty. Existing own apps and bots with no look set stop carrying the organisation's name on their next send.

## Later changes
- Point 5 does not apply today: no Slack connection is made with a pasted token, so every Slack connection is an own app and keeps its own identity.
- A bot or app look can carry a picture the customer uploads (PNG or JPG, up to 1 MB). The file is stored under `logos/<org>/look-…` and its address is saved in the look like a pasted one. A file that is replaced or unsaved is not deleted.
- A Telegram message from a customer's own bot, or one the team set up, has no bold name line: the bot's own name already shows above it, and the look name only labels the bot in the list. The shared ChannelOps bot keeps the line unless the organisation turns it off (`showNameLine` in the connection's meta). A channel shared with another company always keeps it.
- (2026-12-31) The shared ChannelOps bot no longer opens a message with the name line by default: it shows only when the organisation turns `showNameLine` on. A connection that has never set it, which used to show the line, now hides it. A channel shared with another company still always has the line.
