---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-22
---

# Spec: Picking specific channels at any size

"Specific channels" becomes one searchable list that loads a page at a time, with a row that always shows what is picked. A
channel appears once, with its audiences beside it, and an audience becomes a filter. It works the same for 3, 300 or 3,000
channels, and for a few channels it shows no more than it does today. The page stops loading every channel just to open the
compose screen.

## Requirements
1. **One flat list.** In "Specific channels" each channel appears once, with its name, platform and audience names. Audiences
   are a filter, not groups.
2. **Search.** A search box filters by channel name, workspace name or platform, asking the server. Results update after the
   sender stops typing (250 ms).
3. **Filters.** An Audience filter and a Platform filter narrow the list. Both can be cleared in one click.
4. **Paging.** The list shows 50 channels and a "Show more" button loads the next 50. The order is by name, then id, and does
   not change between pages. The total ("Showing 50 of 1,240") is shown.
5. **Picked row.** Above the list, a row shows every picked channel as a chip with a remove button, and "Clear all". A pick
   stays in the row when the search or filter changes and when it is not on the loaded page. The count is shown ("12 picked").
6. **Small Spaces stay simple.** With 8 channels or fewer in the Space, there is no search, no filters and no paging: the
   list is shown as it is today, with the picked row only once something is picked.
7. **One from each audience** still works at any size. It replaces the picks with one channel per audience, preferring a
   channel that covers several audiences, using the same rule as today, applied by the server.
8. **Same send.** Picking channels sends exactly the picked channel ids in the same field as today (`sendTo.channelIds`).
   Nothing in who receives a send changes (ADR 0027 still holds).
9. **Compose opens fast.** The new-announcement page no longer loads every channel. It asks one small question per Space:
   how many live channels there are and which platforms they are on. "Connect a channel first" and the preview platforms work
   from that answer.
10. **Reminders.** The new-reminder page uses the same picker. For a reminder tied to an announcement, the list is that
    announcement's recipients (a short list, filtered in the browser).
11. **Space access.** The new endpoints answer "not found" for a Space the person cannot see (ADR 0028) and never return
    another organisation's channels.
12. **Plain words.** Search placeholder "Search channels", filters "Audience" and "Platform", "Show more", "12 picked",
    "Clear all", empty result "No channels match. Clear the search or the filters." No jargon.
13. **Recently used, per Space.** Above the list, "Recently used" shows up to 8 channels this Space sent to most recently
    in the last 30 days, whoever sent. Each is a button that adds it to the picks. A channel that was removed, moved out of
    the Space, or is not live is not shown. The row is hidden when there is nothing recent, and in a Space of 8 channels or
    fewer.
14. **Accessible.** Every control has a label; the picked row and the list are reachable by keyboard; removing a chip is a
    button with a label such as "Remove Selkon One".

## Design
```
SendToPicker (web)
  mode Everyone | Audiences | Specific channels         (modes unchanged)
  Specific channels: search + filters  -> GET /api/channels/pick?spaceId&q&audienceId&platform&env=live&limit=50&cursor
                     list (page)       <- { channels[], total, nextCursor }
                     picked row        <- held in the component as {id,name,platform}[] (names remembered when picked)
                     Recently used     -> GET /api/channels/recent?spaceId&env=live  -> { channels[] }
                     One from each     -> GET /api/channels/one-per-audience?spaceId&env=live  -> { channels[] }
  Compose page      -> GET /api/channels/summary?spaceId&env=live  -> { total, platforms[] }
  Reminders (with an announcement) -> existing recipients list; picker filters it in the browser (same component, static source)
```
The picker takes a `source`: a function that returns one page for a query. The server source calls `/api/channels/pick`;
the static source filters a list it already has. Both return the same page shape, so one component serves both pages.

Search is `ILIKE` on `channels.name`, the connection name and the platform, scoped by `org_id` and the Space. Keyset paging on
`(lower(name), id)` so a page never repeats or skips a channel while the list changes. No new index at the intended size
(thousands of rows per Space are read by `org_id` and Space); revisit with a trigram index only if measured slow.

### Data
No migration. Read-only queries over `channels`, `channel_space_assignments`, `channel_audiences`, `audiences`,
`platform_connections`. `env=live` keeps test and production channels apart as today.

### Interfaces
- `GET /api/channels/pick` (new). Query (Zod): `spaceId` uuid (required), `q` string max 100, `audienceId` uuid, `platform`
  string, `env` `live|test` default `live`, `limit` 1 to 100 default 50, `cursor` opaque string. Returns
  `{ channels: { id, name, platform, workspaceName, audiences: {id,name}[] }[], total: number, nextCursor: string | null }`.
  `total` is the count for the current search and filters. Registered before any `/:channelId` route.
- `GET /api/channels/summary` (new). Query: `spaceId` uuid, `env` default `live`. Returns `{ total, platforms: string[] }`.
- `GET /api/channels/one-per-audience` (new). Query: `spaceId`, `env` default `live`. Returns
  `{ channels: { id, name, platform }[] }`. The rule moves from the web component into `api/src/services/audiences.ts`.
- `GET /api/channels/recent` (new). Query: `spaceId`, `env` default `live`. Returns `{ channels: { id, name, platform }[] }`,
  at most 8, newest send first. It reads `delivery_log` joined to `announcements` (`org_id` and `space_id` of the
  announcement, `sent_at` in the last 30 days, status sent), one row per channel by its latest send, and keeps only channels
  still in the Space and not removed.
- `GET /api/channels` is unchanged (other pages use it).
- Layering (ADR 0017): routes parse and answer; a service picks the page and builds the cursor; repository functions hold
  the queries and take `orgId` and the Space together.
- Web: `SendToPicker` (rewritten, split into small components so no file or function grows the lint ceiling), compose and
  reminder pages. Wording as in requirement 12.

## Policy check
+--------------------------------------+--------+----------------------------------------------------------------------+
| Policy                               | Result | Note                                                                 |
+======================================+========+======================================================================+
| Consistent with SAAS_PRD.md (or the  | pass   | §47.15 says "Specific channels" and "One from each audience"; it     |
| departure is stated)                 |        | gets a short note on search, paging and the picked row               |
+--------------------------------------+--------+----------------------------------------------------------------------+
| Locked stack and accepted ADRs not   | pass   | ADR 0027 (recipients fixed at approval) is untouched; ADR 0028       |
| contradicted, or a new ADR           |        | followed (Space check, "not found")                                  |
+--------------------------------------+--------+----------------------------------------------------------------------+
| CLAUDE.md product rules hold (plain  | pass   | `env=live` default; plain wording                                    |
| language, env gate, UTC, one variant |        |                                                                      |
| per platform)                        |        |                                                                      |
+--------------------------------------+--------+----------------------------------------------------------------------+
| Layering: routes HTTP only, services | pass   |                                                                      |
| logic, repositories queries          |        |                                                                      |
+--------------------------------------+--------+----------------------------------------------------------------------+
| Migrations have a working DOWN and   | n/a    | no migration                                                         |
| replay on an empty database          |        |                                                                      |
+--------------------------------------+--------+----------------------------------------------------------------------+
| Tenant isolation: no query can       | pass   | every query takes `orgId` and the Space; tests with a second org and |
| return another org's rows            |        | a second Space                                                       |
+--------------------------------------+--------+----------------------------------------------------------------------+
| Secrets stay out of code, logs,      | pass   | no new variables                                                     |
| images, telemetry; new env vars in   |        |                                                                      |
| .env.example                         |        |                                                                      |
+--------------------------------------+--------+----------------------------------------------------------------------+
| API contract change: api and web     | pass   | new endpoints only; the web needs them, so one tag                   |
| released together                    |        |                                                                      |
+--------------------------------------+--------+----------------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD   | pass   | PRD §47.15 and its HTML                                              |
| updated in this unit                 |        |                                                                      |
+--------------------------------------+--------+----------------------------------------------------------------------+
| Decision made or changed (write the  | no     |                                                                      |
| ADR now)                             |        |                                                                      |
+--------------------------------------+--------+----------------------------------------------------------------------+

## Flagged concerns
- None. "Recently used" is in this unit, per Space (the owner's answer): 8 channels, 30 days, anyone's sends in the Space.
  The size (8) and the period (30 days) are constants; say if they should differ.

## Open questions resolved
- Recently used -> per Space (requirement 13).
- Size -> works for hundreds and thousands: server search and paging (requirements 2 and 4).
- Use -> an everyday route: full treatment, not a patch.
- A channel in several audiences -> shown once with its audiences; audience is a filter (requirements 1 and 3).
- Select everything that matches -> no.
- "Select all in this group" -> no (there are no groups now; choosing an audience in "Audiences" mode already does that).

## Out of scope
- "Audiences" mode (it lists audiences, not channels, and stays as it is).
- Recently used per person, or as a setting.
- Selecting everything that matches a search.
- The Channels page and other lists of channels.
- Changing who receives a send, or when it is fixed (ADR 0027).
