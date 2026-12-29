---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for Obinna Johnson)
created: 2026-12-08
---

# Spec: Slack and Telegram screens match the backend

The web app should show what the backend already knows: which channels are disconnected, who has confirmed, and why a delivery failed. It should also look like one product: one accent colour, readable text, plain wording. This ships as three pull requests. The first fixes wrong or missing information, the second fixes how screens look and read, the third finishes the audit of the remaining screens. The app stays light-only; the rule that asks for a dark check is changed to match.

## Requirements
1. `GET /api/channels` returns each channel's health: `healthStatus` (`connected` or `disconnected`), `disconnectedAt` and `lastCheckedAt`. A channel with no health row reads `connected`.
2. The Channels page shows a Status column. A disconnected channel shows "Disconnected" with how long ago, and a link to the integrations page to reconnect.
3. The Dashboard banner counts only connected channels. When some are disconnected it is amber, reads "N of M channels need attention", and names them. All connected keeps the green banner.
4. The Telegram and Slack cards on the integrations page show each channel's health the same way as the Channels page.
5. On the announcements list, "confirmed" counts only partners whose status is `acknowledged`, and the delivery text reads "N of M channels" where M is every channel targeted. A query error is no longer swallowed.
6. The announcement page has a Confirmations section built from `GET /api/announcements/:id/acks`: who confirmed and when, and who has not. It is shown only when the announcement asked for confirmation.
7. A failed delivery shows its full reason on the page, not cut off. The banner reads "Sent to 3 of 4 channels" in amber when any channel failed, and keeps the green wording only when all arrived.
8. The "Delivered" count text says how many deliveries had a note (for example "3 delivered, 2 with a note").
9. The notifications page has a "Channel disconnected" toggle bound to `channel_disconnected`.
10. Integrations page: all primary buttons use the app accent (`--color-brand`), not the blue gradient. Connection and group names use the primary text colour. "Sync channels" and "Disconnect" are real buttons, with Disconnect styled as a destructive secondary action. The settings menu item matches its page title.
11. Announcement page: the message is shown as the partner sees it (rendered), "Send correction" is a clearly visible secondary button with one line saying a long Telegram message is corrected by sending a new message, and the page uses the same width as the other pages.
12. Composer: plain wording instead of "mrkdwn", "Telegram HTML" and "WhatsApp template". The Telegram limit line says longer messages are sent in parts. "Format for all channels" explains why it is disabled. The setup checklist no longer covers the menu.
13. The remaining screens (partners, partner detail, onboarding, branding, BYOK, the Slack Disconnect confirmation) are audited; defects found go in `notes/audit.md` and are fixed in PR 3, or deferred with a reason.
14. CLAUDE.md section 6 changes to say the app is light-only and a UI change is checked in light mode; it is changed back only when a dark theme exists.
15. The partners "All" chip is readable.

## Design
Requirements 1 to 9 need data the web does not have today, so PR 1 changes api and web together (the release rule applies). Requirements 10 to 12 and 15 are web only.

### Data
No migration. `channel_health` already exists. The channels repository joins it.

### Interfaces
- `GET /api/channels` rows gain `healthStatus: 'connected' | 'disconnected'`, `disconnectedAt: string | null`, `lastCheckedAt: string | null`. Additive, so older web builds keep working.
- `GET /api/announcements` rows: `confirmedCount` now counts `status = 'acknowledged'`; new `targetedCount` is every delivery row. `deliveredCount` is unchanged.
- `web/src/lib/api.ts` types follow. A shared `ChannelStatus` component is used by the channels page, dashboard and integrations cards, so health is drawn one way.
- Wording (plain language): "Disconnected", "Needs attention", "Reconnect", "Confirmed", "Waiting for confirmation", "Sent to 3 of 4 channels".

## Policy check
+------------------------------------------------------------------+--------+------------------------------------------+
| Policy                                                           | Result | Note                                     |
+==================================================================+========+==========================================+
| Consistent with SAAS_PRD.md (or the departure is stated)         | pass   | Shows state the PRD's channel health     |
|                                                                  |        | section already describes                |
+------------------------------------------------------------------+--------+------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR    | pass   | No stack change; ADR 0016 ceilings       |
|                                                                  |        | respected                                |
+------------------------------------------------------------------+--------+------------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one | pass   | Requirement 12 removes jargon            |
| variant per platform)                                            |        |                                          |
+------------------------------------------------------------------+--------+------------------------------------------+
| Layering: routes HTTP only, services logic, repositories queries | pass   | Health join in the repository, counts in |
|                                                                  |        | the repository                           |
+------------------------------------------------------------------+--------+------------------------------------------+
| Migrations have a working DOWN and replay on an empty database   | n/a    | None                                     |
+------------------------------------------------------------------+--------+------------------------------------------+
| Tenant isolation: no query can return another org's rows         | pass   | The health join is on channels already   |
|                                                                  |        | filtered by `orgId`                      |
+------------------------------------------------------------------+--------+------------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars  | pass   | None added                               |
| in .env.example                                                  |        |                                          |
+------------------------------------------------------------------+--------+------------------------------------------+
| API contract change: api and web released together               | pass   | Additive fields; PR 1 changes both       |
+------------------------------------------------------------------+--------+------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit          | pass   | Requirement 14                           |
+------------------------------------------------------------------+--------+------------------------------------------+
| Decision made or changed (write the ADR now)                     | no     | Light-only is the current state,         |
|                                                                  |        | recorded in CLAUDE.md                    |
+------------------------------------------------------------------+--------+------------------------------------------+

## Flagged concerns
- A Retry button on a failed delivery has no route today except for SMS. It needs a new endpoint, role rules and tests, so it is out of scope and goes to a follow-up issue. The page links to the channel instead.
- Several of these files are far over the 500-line limit (integrations page 2,707 lines). Each PR must add no lint warnings, and new components go in their own small files.

## Open questions resolved
- Scope: three screens first, then the rest -> PR 1 and 2 cover the three, PR 3 the rest.
- Design reference -> consistency with the current app.
- Audit data -> local seeded app.
- Dark mode -> light-only (owner accepted the recommendation).

## Out of scope
- A dark theme.
- A Retry button for failed deliveries.
- Other platforms' health (the backend does not check them yet).
- Rewriting the large pages into smaller files beyond what each change needs.
