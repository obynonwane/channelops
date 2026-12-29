# Audit notes: Slack and Telegram screens

Method: local api and web, throwaway Postgres, seeded data (one active and one disconnected Slack connection, one Telegram bot, five channels in different health states, one sent announcement with Slack and Telegram deliveries and notes). Browser, light mode first; dark mode still to do. Screens done so far (light mode): `settings/integrations`, `channels`, `announcements` (list), `announcements/[id]`, `announcements/new`. Still to do: partners, partner detail, dashboard, onboarding, branding, notifications, BYOK, the Slack Disconnect flow, and every screen in dark mode. Items were checked against the code where marked.

## settings/integrations (light mode)

+---+--------------------------------------------------------------------------------------+----------------+----------+
| # | Defect                                                                               | Where          | Severity |
+===+======================================================================================+================+==========+
| 1 | The connected Slack workspace name and the Telegram group names are drawn in a very  | Slack and      | High     |
|   | pale grey, so the most important text on each card is the hardest to read            | Telegram cards |          |
+---+--------------------------------------------------------------------------------------+----------------+----------+
| 2 | Not a defect: a workspace the user disconnected has status `disconnected` and is     | Slack card     | None     |
|   | hidden on purpose (`IN_USE` in `platform-connections.ts`). A revoked connection      |                |          |
|   | (`revoked`) is shown with a reconnect link. Kept in the list so the numbering stays  |                |          |
|   | stable                                                                               |                |          |
+---+--------------------------------------------------------------------------------------+----------------+----------+
| 3 | Telegram groups show a tick and "live" only. A group the health check found gone     | Telegram card  | High     |
|   | (disconnected) looks the same as a working one                                       |                |          |
+---+--------------------------------------------------------------------------------------+----------------+----------+
| 4 | The Slack card shows "Monitoring needs extra permissions" in amber, but nothing      | Slack card     | Medium   |
|   | about the new read scopes (`channels:read`, `groups:read`) that make                 |                |          |
|   | archived-channel detection work                                                      |                |          |
+---+--------------------------------------------------------------------------------------+----------------+----------+
| 5 | "Add another", "Add another group" and every "Connect" button use a blue gradient.   | Whole page     | Medium   |
|   | The app accent is burnt orange (the sidebar button, the links). The buttons look     |                |          |
|   | like another product                                                                 |                |          |
+---+--------------------------------------------------------------------------------------+----------------+----------+
| 6 | Card descriptions and secondary links ("Add a channel or group by chat ID", "Use     | Telegram card  | Medium   |
|   | your own named bot") are pale grey and underlined in a different style from the      |                |          |
|   | orange links next to them                                                            |                |          |
+---+--------------------------------------------------------------------------------------+----------------+----------+
| 7 | Left menu: the active item reads "< Channels" with a back-arrow glyph, while the     | Settings menu  | Low      |
|   | page title is "Integrations", so the label and the page do not match                 |                |          |
+---+--------------------------------------------------------------------------------------+----------------+----------+
| 8 | "Sync channels" and "Disconnect" are plain grey text with no button shape, so a      | Slack card     | Medium   |
|   | destructive action looks like a caption                                              |                |          |
+---+--------------------------------------------------------------------------------------+----------------+----------+

## channels (light mode)

+----+------------------------------------------------------------------------------------------------------+----------+
| #  | Defect                                                                                               | Severity |
+====+======================================================================================================+==========+
| 9  | No health column. All five channels read "Live", including the archived channel and the one on a     | High     |
|    | disconnected Slack workspace. The only hint is a 0/100 score on one row                              |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 10 | Confirmed in code: `GET /api/channels` returns channel rows with no health, and `web/src/lib/api.ts` | High     |
|    | has no health field, so no screen can show it                                                        |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 11 | No way from this list to reconnect a channel or to see why it is disconnected                        | Medium   |
+----+------------------------------------------------------------------------------------------------------+----------+

## announcements list (light mode)

+----+------------------------------------------------------------------------------------------------------+----------+
| #  | Defect                                                                                               | Severity |
+====+======================================================================================================+==========+
| 12 | "3 channels · 3 confirmed" is wrong for the seeded data: four channels were targeted, one failed,    | High     |
|    | and only one partner confirmed (two are pending). Confirmed in code: `listAnnouncements` counts      |          |
|    | every acknowledgement row (pending ones too) as `confirmedCount`, counts only sent deliveries as     |          |
|    | "channels", and swallows a query error with `.catch(() => [[], []])`. This is an api bug             |          |
+----+------------------------------------------------------------------------------------------------------+----------+

## announcements detail (light mode)

+----+------------------------------------------------------------------------------------------------------+----------+
| #  | Defect                                                                                               | Severity |
+====+======================================================================================================+==========+
| 13 | The page has no confirmation section. Who confirmed and who has not is not shown anywhere, although  | High     |
|    | the announcement asked for confirmation                                                              |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 14 | The failed row's reason is cut off ("That Slack channel is archived, s...") with no way to read the  | High     |
|    | rest                                                                                                 |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 15 | The green "Your announcement was sent" banner is shown although one channel failed, and its text is  | Medium   |
|    | very pale                                                                                            |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 16 | A failed channel has no Retry button and no link to reconnect it                                     | High     |
+----+------------------------------------------------------------------------------------------------------+----------+
| 17 | The message is shown as raw Markdown in a monospace font (`**Friday 5pm**`), not as the partner sees | Medium   |
|    | it                                                                                                   |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 18 | "Send correction" is pale yellow on cream and looks disabled. The correction rules (edit in place or | Medium   |
|    | send a new message) are not explained anywhere                                                       |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 19 | "Delivered 3" counts a Telegram delivery whose later parts did not arrive. The note is shown in      | Medium   |
|    | amber, but the count does not say it was partial                                                     |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 20 | The page is narrower than the other pages and leaves about 500 px empty on the right                 | Low      |
+----+------------------------------------------------------------------------------------------------------+----------+

## announcements/new, the composer (light mode)

+----+------------------------------------------------------------------------------------------------------+----------+
| #  | Defect                                                                                               | Severity |
+====+======================================================================================================+==========+
| 21 | Plain-language rule: the editor placeholder says "Slack mrkdwn, Telegram HTML, WhatsApp template",   | Medium   |
|    | which is jargon                                                                                      |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 22 | The platform limit shows Telegram as 0/4096, but a longer message is now split into parts and sent.  | Medium   |
|    | The limit reads as a hard stop                                                                       |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 23 | "Format for all channels" is disabled with no reason given                                           | Low      |
+----+------------------------------------------------------------------------------------------------------+----------+
| 24 | Not a defect on a second look: the sidebar scrolls above the checklist box                           | None     |
+----+------------------------------------------------------------------------------------------------------+----------+

## dashboard, partners, notifications (light mode)

+----+------------------------------------------------------------------------------------------------------+----------+
| #  | Defect                                                                                               | Severity |
+====+======================================================================================================+==========+
| 27 | The dashboard says "All 5 channels connected" in green and lists the archived channel and the one on | High     |
|    | the disconnected workspace as connected. It has no health data                                       |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 28 | Notifications: the api supports a "channel disconnected" email (`channel_disconnected`, on by        | Medium   |
|    | default) but the page has no toggle for it, so it cannot be turned off                               |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 29 | Partners: the "All" filter chip is white on cream and nearly invisible. Partner cards show channel   | Low      |
|    | counts but no channel health or confirmation state                                                   |          |
+----+------------------------------------------------------------------------------------------------------+----------+

## Found while building PR 1

+----+------------------------------------------------------------------------------------------------------+----------+
| #  | Finding                                                                                              | Severity |
+====+======================================================================================================+==========+
| 30 | The notifications page "Save preferences" was fake: it waited 400 ms and showed "Saved" without      | High     |
|    | calling the api. The email toggles used keys the api does not know. PR 1 wires them to               |          |
|    | `/api/notification-preferences`                                                                      |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 31 | Nothing in api or worker reads the saved notification preferences to send an email, so even a saved  | High     |
|    | choice has no effect yet. Follow-up issue                                                            |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 32 | The integrations and announcement pages use dark-theme Tailwind colours (`text-slate-300`,           | High     |
|    | `text-green-300`, `gradient-btn`) on a light page. This is the cause of items 1, 6, 15 and 18. Fixed |          |
|    | in PR 2                                                                                              |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 33 | The dashboard "Channels connected" card counted all channels. PR 1 counts only connected ones        | Medium   |
+----+------------------------------------------------------------------------------------------------------+----------+

## Found while building PR 2

+----+------------------------------------------------------------------------------------------------------+----------+
| #  | Finding                                                                                              | Severity |
+====+======================================================================================================+==========+
| 34 | The new reminder form (and probably the reminder page) has dark-theme inputs: a grey fill with grey  | High     |
|    | text, close to unreadable. Reminders are not Slack or Telegram screens, so this goes to PR 3 or a    |          |
|    | follow-up                                                                                            |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 35 | The connect dialogs for email, WhatsApp, Teams and the other platforms had a dark background with    | Fixed    |
|    | the old light text. PR 2 first made their text dark without changing the background (found in        |          |
|    | review); the dialogs are now light and were checked in the browser (Mattermost, Teams)               |          |
+----+------------------------------------------------------------------------------------------------------+----------+

## Whole app (from `globals.css`)

+----+------------------------------------------------------------------------------------------------------+----------+
| #  | Finding                                                                                              | Severity |
+====+======================================================================================================+==========+
| 25 | There is no dark theme: no `prefers-color-scheme` rule or theme switch in `web/src`. The dark parts  | Decision |
|    | are the sidebar and the landing page scenes only. CLAUDE.md asks for a light and dark check on every |          |
|    | UI change, which cannot be done today. Decision needed from the owner: build a dark theme, or change |          |
|    | the rule                                                                                             |          |
+----+------------------------------------------------------------------------------------------------------+----------+
| 26 | Two palettes are in use. The app tokens (`--color-brand` #C84000, `--color-text-*`) and a second set | High     |
|    | of shadcn tokens (`--primary` indigo). The blue gradient buttons (item 5) come from the second set.  |          |
|    | Pale connection names (item 1) look like `--color-text-disabled` (#94A3B8) used for live data        |          |
+----+------------------------------------------------------------------------------------------------------+----------+

## Not yet looked at
Partners, partner detail, dashboard, onboarding, branding, notifications, BYOK, the Slack Disconnect confirmation, and dark mode on every screen.
