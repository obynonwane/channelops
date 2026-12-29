---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
external_refs: ["#541", "DEV-161", "SAAS_PRD.md 5.5.8 Branding"]
---

# Spec: Upload a logo once, show it where partners can see it

A customer uploads their logo on the Branding page, sees it in a preview, and can replace or remove it. Slack messages use that logo and the display name as the sender. A customer with their own Telegram bot can set the logo as the bot's picture with one button. Customers on the shared Telegram bot keep the ChannelOps picture and the name line, and the page says why in plain words. The page also tells a customer what partners see on each platform.

## Requirements

1. **Upload.** Branding shows "Logo" with a file chooser (PNG or JPG, up to 1 MB), a preview of what is saved, and "Replace" and "Remove". The "Logo URL" text field is gone. Saved addresses keep working: the preview shows them and "Remove" clears them.
2. **Who may change it.** Anyone who can edit Branding today (`requireBrandingEditAccess`). Others see the logo but no buttons.
3. **Storage.** The file is stored under `logos/<orgId>/` in the same object storage as attachments, and the saved public address goes into `orgs.logo_url`. Replace and remove delete the previous stored file. An address not under that folder (a pasted one) is never deleted by us.
4. **Rejections in plain words.** Wrong type: "Use a PNG or JPG picture." Over 1 MB: "That picture is larger than 1 MB. Use a smaller one." Storage not set up: "Picture upload is not set up on this server yet. Ask your administrator."
5. **Slack.** Messages already carry the display name and logo (`username`, `icon_url`). No sender change. Branding shows what partners see: "Slack messages show your name and logo", or without a logo "Slack messages show your name with the ChannelOps picture".
6. **Slack permission warning.** When a Slack connection's `grantedScopes` lacks `chat:write.customize`, Branding says: "Your Slack connection was made before custom names and logos were supported. Reconnect Slack to show your name and logo." with a link to the connections page. A new route field `GET /api/branding` returns `slackNeedsReconnect: boolean`.
7. **Telegram, shared bot.** Branding says: "Partners see ChannelOps as the bot's picture and your name as the first line of each message. A picture of your own needs your own Telegram bot." No picture is sent with messages.
8. **Telegram, own bot.** With an own bot connected and a JPG logo saved, a button "Use my logo as the bot's picture" appears next to the name and About text. Pressing it sets the picture through Telegram `setMyProfilePhoto` (Bot API 9.4) and shows "Done. Telegram can take a few minutes to show it." Failure shows "Telegram did not accept the picture. Try again, or set it in BotFather." With a PNG logo the button is replaced by: "Telegram needs a JPG picture. Upload your logo as a JPG to use it for your bot."
9. **Other platforms.** A test proves Teams cards, Discord and any other sender that reads `logo_url` today still receive it. No new platform is added.
10. **Own Slack app line.** One plain line under the Slack explanation: "A Slack app under your own name is planned."
11. **Wording corrections.** The Branding table rows (`PLATFORM_ROWS`) and PRD §5.5.8 and the Telegram branding text no longer say "Growth+" or "add-on"; they match ADR 0029 (every customer, every feature).
12. **Plain language.** No jargon in the page: not "icon_url", "scope" or "bot token".

## Design

### Data
No migration. `orgs.logo_url` already exists and stays the single source for every platform. The Telegram picture is not stored: it is sent from the saved file when the button is pressed.

### Interfaces
- `POST /api/branding/logo` (multipart `file`). Branding editors only. Checks type (`image/png`, `image/jpeg`) and size (≤ 1 MB). Stores `logos/<orgId>/<timestamp>.<ext>`, deletes the previous stored logo, saves `logo_url`, returns `{ logoUrl }`.
- `DELETE /api/branding/logo`. Clears `logo_url` and deletes the stored file when it is ours.
- `PATCH /api/branding` keeps accepting `logoUrl` (used by existing clients, null clears).
- `GET /api/branding` adds `slackNeedsReconnect` and `logoIsJpeg`.
- `POST /api/connectors/telegram/branding/picture`. Branding editors only. Own bot only (otherwise 409 "This needs your own Telegram bot."). Loads the saved logo bytes from storage and calls `setMyProfilePhoto` with the bot's own token.
- Layers per ADR 0017: routes validate and answer; a new `services/org-logo.ts` holds storage and rules; `repositories/orgs.ts` gets the `logo_url` update (existing `updateOrgBranding`); `services/telegram-connector.ts` gets `setTelegramBotPicture`.
- Storage client: the attachment route's R2 client moves to `lib/object-storage.ts` and both routes use it. No new env var (`R2_*` and `R2_PUBLIC_URL` exist and are documented).
- Web: `LogoField` component on `settings/branding/page.tsx`, a "What partners see" block, and a `TelegramPictureButton` inside `TelegramBrandingSection`. The Branding page is over the file-size ceiling, so the new pieces go into their own files and nothing grows.

### Release
API and web ship together (new routes and fields). No worker change.

## Policy check
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Policy                              | Result | Note                                                                  |
+=====================================+========+=======================================================================+
| Consistent with SAAS_PRD.md (or the | pass   | §5.5.8 updated in this unit to remove "Growth+" and add the upload    |
| departure is stated)                |        | and picture rules                                                     |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Locked stack and accepted ADRs not  | pass   | R2 is the locked object store; ADR 0029 respected (no plan gate)      |
| contradicted, or a new ADR          |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| CLAUDE.md product rules hold        | pass   | Plain wording above; no env or time handling involved                 |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Layering                            | pass   | Storage in a service and lib, no drizzle in routes                    |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Migrations                          | n/a    | None                                                                  |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Tenant isolation                    | pass   | Key prefix `logos/<orgId>/`; delete only inside that prefix; org id   |
|                                     |        | from context                                                          |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Secrets and env vars                | pass   | Own bot token read server side only, never returned or logged; no new |
|                                     |        | variable                                                              |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| API contract change: released       | pass   | Stated above                                                          |
| together                            |        |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| CLAUDE.md, deploy docs and PRD      | pass   | PRD §5.5.8 and Telegram branding text, HTML regenerated; deploy docs  |
| updated                             |        | unchanged (no new variable)                                           |
+-------------------------------------+--------+-----------------------------------------------------------------------+
| Decision made or changed (ADR)      | no     |                                                                       |
+-------------------------------------+--------+-----------------------------------------------------------------------+

## Flagged concerns
- **JPG only for the Telegram picture.** Telegram accepts a JPG for a bot picture, and the API has no image library to convert a PNG. I recommend no new dependency: the button works with a JPG logo and says so for a PNG. Alternative: add an image library (`sharp`) to convert; it adds a native dependency to the API image.
- **Object storage must serve files publicly.** Slack fetches the logo by address, so `R2_PUBLIC_URL` (or a public bucket) must be set in production, as already needed for attachments. If it is not, uploads still save but Slack shows no logo. I cannot check your production setup.

## Open questions resolved
1. Telegram name line: kept; nothing built.
2. Upload replaces the field: requirement 1.
3. Shared bot: requirement 7.
4. Own bot button: requirement 8.
5. Other platforms: requirement 9.
6. Own Slack app line: requirement 10.

## Out of scope
- Resizing or cropping the logo.
- Converting PNG to JPG.
- Your own Slack app, Discord or Teams branding changes, a picture on every Telegram message.
- Worker changes.

## Owner decisions

Accepted on 2026-12-23 as written, including: the Telegram picture is JPG only with no new image library, and production must serve the object storage publicly (`R2_PUBLIC_URL`).
