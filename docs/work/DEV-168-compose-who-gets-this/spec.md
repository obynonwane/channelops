---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-26
---

# Spec: A clearer "Who gets this" on the new announcement page

The "Send to" part of the page for writing an announcement becomes one finished card, "Who gets this", with a segmented
control, a searchable channel list with platform marks, and a short "Send Slack messages as" row. The message box gets
shorter so the card and the main button are reachable without scrolling far. The same picker is used when writing a
reminder, so it gets the same look. Nothing about what is sent, or the three steps, changes.

## Requirements
1. The Space is shown once. With more than one Space the Space dropdown stays and the "Sending in: <Space>" line is not shown; with one Space the line stays and there is no dropdown.
2. The message box on Compose starts at 10 rows (it is 18 now), and still grows by dragging.
3. "Send to" and "Send ... through" become one card titled "Who gets this", in the page's card style (surface background, border, radius) used by the Confirm page.
4. Everyone, Audiences and Specific channels are a segmented control (three joined buttons, the chosen one filled in the app's accent colour), not radio buttons. The accessible name and role stay a radio group with the same three labels, so keyboard use and screen readers work as before.
5. Audiences mode lists each audience as a selectable row (name, "N channels"), several can be chosen, with a one-line summary under the list.
6. Specific channels mode keeps the same data and behaviour (search, filters, "Recently used", "One from each audience", "Show more", picks kept across searches) and changes how it looks:
   - the search box is the first thing, full width, with the Audience and Platform filters beside it;
   - each channel is a row with a coloured platform dot (colours from `PLATFORM_COLORS`), the channel name, the platform name, and audience names as small tags, with a real checkbox in the app's accent colour;
   - the picked channels, "Clear all" and "One from each audience" are in one footer line: "3 picked · Clear all · One from each audience".
7. "Send Slack messages as" / "Send Telegram messages as" is one short row inside the card, shown only when there is a choice (two or more Telegram bots, one or more own Slack apps, as today). It names the choice ("Each channel's own app" or an app name), with the same check sentence below it in smaller text. The server rule is unchanged.
8. Under the card, the main button keeps its label. Next to it a one-line summary says who gets it, for example "Sending to 3 channels on Slack and Telegram", "Sending to everyone (5 channels)", or "Choose who gets this". When the button is disabled, the reason is shown as text beside it ("Add a title and a message first"), not only as a tooltip.
9. The Preview and Confirm pages are not changed.
10. Plain language: no new jargon. Light mode only, using the colour variables from `globals.css`; no hardcoded colours except the existing brand orange already used on this page and `PLATFORM_COLORS`.
11. The reminder form (`ReminderForm`) uses the same picker, so it gets the new look and keeps working; its channels-only mode (no "Everyone") is unchanged.
12. Tests: the existing `send-to-picker*.test.tsx` and `telegram-bots.test.tsx` keep passing with their queries unchanged (roles and names are kept). New tests cover the new parts: the summary line, the Space shown once, the disabled reason, the shorter message box, the audience rows and the channel footer.

## Design

Mock-up (Compose, "Specific channels", light mode):

```
New announcement
Sending in: Default                       (one Space) or  [Space: Default v] (several), never both

TITLE      [ ................................................ ]
MESSAGE    [ toolbar                                      AI Write ]
           [ 10 rows                                              ]
ATTACHMENTS  Attach file

+-- Who gets this ----------------------------------------------+
| [ Everyone ] [ Audiences ] [■ Specific channels ■]            |
|                                                               |
| [ Search channels ...............]  [All audiences v][All v]   |
| Recently used:  (private-2)                                   |
|                                                               |
| [x] ● private-2     Slack     (RPC Providers)                 |
| [ ] ● social        Slack     (RPC Providers)                 |
| [ ] ● Throwaway...  Telegram  (RPC Providers)                 |
|                                                               |
| 1 picked · Clear all · One from each audience                 |
| ------------------------------------------------------------- |
| Send Slack messages as   [ Each channel's own app  v ]        |
| We check the app is in every channel before sending.          |
+---------------------------------------------------------------+

[ Format for all channels -> ]   Sending to 1 channel on Slack
```

### Data
None. No api, table or migration change; the value passed to the api (`SendTo` and `Via`) is the same.

### Interfaces
- `web/src/components/SendToPicker.tsx`: segmented control and audience rows; props unchanged.
- `web/src/components/send-to/ChannelSearch.tsx`, `PickedRow.tsx`, `RecentRow.tsx`: row and footer styling. `PickedRow` becomes the footer.
- `web/src/components/SendThrough.tsx`: the short row.
- `web/src/app/(app)/announcements/new/page.tsx`: the card, one Space, the editor rows, the summary line and the disabled reason. The summary text is built by a small pure function in `web/src/lib/send-summary.ts`, so the page does not grow.
- SAAS_PRD.md: update the Compose description if it names the old controls.

### Role and route matrix
Not applicable: no route changes and no change to who may send.

## Policy check
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Policy                                                                      | Result | Note                          |
+=============================================================================+========+===============================+
| Consistent with SAAS_PRD.md (or the departure is stated)                    | pass   | PRD updated if it names the   |
|                                                                             |        | old controls                  |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR               | pass   | 0027, 0032, 0033, 0034        |
|                                                                             |        | untouched                     |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant    | pass   | UI only                       |
| per platform)                                                               |        |                               |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Layering: routes HTTP only, services logic, repositories queries            | n/a    | web only                      |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Migrations have a working DOWN and replay on an empty database              | n/a    | none                          |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Tenant isolation: no query can return another org's rows                    | n/a    | no query changes              |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Access: a role-by-route table names the role every changing route needs     | n/a    | no route changes              |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in          | pass   | none                          |
| .env.example                                                                |        |                               |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| API contract change: api and web released together                          | n/a    | none                          |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                     | pass   | PRD only                      |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Decision made or changed (write the ADR now)                                | no     |                               |
+-----------------------------------------------------------------------------+--------+-------------------------------+

## Flagged concerns
- The web lint ceiling is 204 warnings and `page.tsx` is already over 500 lines (2028). The change must not add warnings; new code goes into components and `lib/send-summary.ts`, not into `page.tsx`.

## Open questions resolved
- Shorter message box -> yes (owner accepted the intent, 2026-12-26): 10 rows.

## Out of scope
- Preview and Confirm pages, the message toolbar, attachments, the live preview panel.
- Splitting `page.tsx` into smaller files beyond what this change needs.
- Dark mode.
