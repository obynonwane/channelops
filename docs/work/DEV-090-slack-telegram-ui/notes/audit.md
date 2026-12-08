# Audit notes: Slack and Telegram screens

Method: local api and web, throwaway Postgres, seeded data (one active and one disconnected Slack connection, one Telegram bot, five channels in different health states, one sent announcement with Slack and Telegram deliveries and notes). Browser, light mode first; dark mode still to do. Screens done so far: `settings/integrations`. Still to do: channels, announcement composer, announcement detail, partners, partner detail, dashboard, onboarding, branding, notifications, BYOK, and all of the above in dark mode.

## settings/integrations (light mode)

| # | Defect | Where | Severity |
|---|---|---|---|
| 1 | The connected Slack workspace name and the Telegram group names are drawn in a very pale grey, so the most important text on each card is the hardest to read | Slack and Telegram cards | High |
| 2 | The disconnected Slack workspace (Globex) is not shown at all, so an operator cannot see or reconnect it. The backend marks connections disconnected (DEV-089), the page has no state for it | Slack card | High |
| 3 | Telegram groups show a tick and "live" only. A group the health check found gone (disconnected) looks the same as a working one | Telegram card | High |
| 4 | The Slack card shows "Monitoring needs extra permissions" in amber, but nothing about the new read scopes (`channels:read`, `groups:read`) that make archived-channel detection work | Slack card | Medium |
| 5 | "Add another", "Add another group" and every "Connect" button use a blue gradient. The app accent is burnt orange (the sidebar button, the links). The buttons look like another product | Whole page | Medium |
| 6 | Card descriptions and secondary links ("Add a channel or group by chat ID", "Use your own named bot") are pale grey and underlined in a different style from the orange links next to them | Telegram card | Medium |
| 7 | Left menu: the active item reads "< Channels" with a back-arrow glyph, while the page title is "Integrations", so the label and the page do not match | Settings menu | Low |
| 8 | "Sync channels" and "Disconnect" are plain grey text with no button shape, so a destructive action looks like a caption | Slack card | Medium |

## Not yet looked at
Everything else in the scope of the intent. Findings continue below as each screen is done.
