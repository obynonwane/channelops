---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-22
---

# Spec: Every list page at scale

Every list that can grow without limit is read one page at a time (50 rows) from the server, with "Show more", a total, and search or
filters that run in the database. One shared paging helper in the api and one in the web app carry the behaviour, so each list is a
small change. A test then fails when a new tenant list has no limit. A new ADR records the paging rule.

## Requirements
Shared
1. A list read takes `limit` (1 to 100, default 50) and an optional `cursor`, and answers `{ <existing key>: rows, nextCursor: string | null, total?: number }`. The existing key (`announcements`, `channels`, `partners`, ...) stays, so a caller that reads only that key keeps working on the first page.
2. `total` is the number of rows matching the current search and filters, returned on the first page (no `cursor`) only.
3. Order is stable and keyset-based: a sort value then `id`. A repeated, skipped or duplicated row cannot happen while rows are added.
4. A bad or oversized cursor answers 400 with a plain message; a Space the caller cannot see answers "not found" (ADR 0028). Every query takes `orgId` (ADR 0017).
5. Search text is at most 100 characters and escapes `%` and `_` (as `channel-picker` does).
6. The web "Show more" hook resets on any search or filter change, ignores a late answer for an old filter, shows "Showing 50 of 1,240" and a plain failure message with "Try again".

Per list (full treatment: search and filters on the server)
7. **Announcements:** search by title; status filter (Draft, Needs approval, Scheduled, Sending, Sent, Failed, Cancelled); newest first. Delivery and confirmation counts are worked out only for the page's ids.
8. **Channels:** search by channel or workspace name; filters Audience, Platform, Status; name order. Rows keep audiences, type, status, score and the links. Built by extending the `channel-picker` query (DEV-153) with the extra columns.
9. **Partners:** search by name; engagement filter (active, at risk, inactive); name order; channel counts for the page's ids only.
10. **Segments:** the partners matching a segment are chosen in the database, not in memory, and paged. The saved rules, the count shown beside a segment and the preview all give the same answer as today for the same data.
11. **Reminders:** search by title; status filter; newest first.
12. **Suppression list:** search by address or number; reason filter; newest first.
13. **Conversations:** keep the status, type and held filters; add paging so rows past the first 100 are reachable; newest activity first.
14. **Activity (audit):** the audit read already pages; the page uses "Show more" instead of one request for 200.
15. **Platforms page:** a connection read returns a channel count and its first 5 channels; "Show all" opens a paged, searchable list of that connection's channels. Slack "Choose channels" reads one page from Slack per request (cursor passed through), searches by name, and shows the first page without reading the rest.
16. **Staff admin:** the users search and the orgs list page the same way (search is kept).

Per list (small by nature: cap and "Show more", no new filters)
17. Spaces, Team, API keys, Labels, Audiences, Templates, Campaigns use the same paging contract with a default limit of 50 and a maximum of 100, and the page shows "Show more". Nothing hides rows without saying so.

Guard
18. A test scans the api repositories for exported `list*` functions and fails for any that return rows from a tenant table with no limit, unless the function is named with a reason in an allowlist file (for lists that are bounded by design, such as the roles list).

## Design
### Data
- One migration (next free number, 0106) adds indexes for the new keyset orders only where one is missing: announcements `(org_id, space_id, status, created_at desc, id desc)`, reminder_configs `(org_id, space_id, created_at desc, id desc)`, blocked identifiers `(org_id, created_at desc, id desc)`, partners `(org_id, space_id, lower(name), id)`. UP creates them; DOWN drops them. In production they are created `CONCURRENTLY` (CLAUDE.md migration rules). No column changes. Search stays `ILIKE`; the channel picker was measured at about 110 ms for a search over 3,000 channels, so no trigram index now.

### Interfaces
- api `src/lib/paging.ts`: `pageQuery` (Zod: `limit`, `cursor`), `encodeCursor` / `decodeCursor` (base64url JSON, max 4,000 characters, Zod-checked shape), `pageOf(rows, limit)` (reads `limit + 1` rows to know if there is a next page). Routes call it; services pass `limit` and `after` to repositories; repositories hold the queries.
- Existing list routes accept the new query parameters and answer the new fields. Existing query parameters (`spaceId`, `status`, `type`, `held`, `engagement`) keep their meaning.
- New reads: `GET /api/connectors/<platform>/connections/:id/channels?limit&cursor&q` for the Platforms "Show all" (the Slack one passes Slack's cursor through).
- Segments: `GET /api/personalization/spaces/:spaceId/segments/:id/partners?limit&cursor` answers a page, with the matching count.
- web `src/lib/use-paged-list.ts` (hook) and a `ShowMore` component (button and "Showing x of y" line). Wording: "Show more", "Showing 50 of 1,240", "Could not load. Try again.", "No announcements match." No jargon.
- admin: orgs and users pages use the same contract.

## Policy check
+------------------------------+--------+------------------------------------------------------------------------------+
| Policy                       | Result | Note                                                                         |
+==============================+========+==============================================================================+
| Consistent with SAAS_PRD.md  | pass   | A list-paging paragraph is added to the PRD with the API contract.           |
| (or the departure is stated) |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| Locked stack and accepted    | pass   | New ADR 0030 records the paging contract and the guard. No accepted ADR      |
| ADRs not contradicted, or a  |        | changes.                                                                     |
| new ADR                      |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| CLAUDE.md product rules hold | pass   | Plain wording; no env or send change.                                        |
+------------------------------+--------+------------------------------------------------------------------------------+
| Layering: routes HTTP only,  | pass   | The paging helper holds cursors only; queries stay in repositories.          |
| services logic, repositories |        |                                                                              |
| queries                      |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| Migrations have a working    | pass   | Index-only migration 0106.                                                   |
| DOWN and replay on an empty  |        |                                                                              |
| database                     |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| Tenant isolation             | pass   | Every new query takes `orgId`; the Space check uses `resolveSpaceScope`. The |
|                              |        | staff reads are the existing cross-org staff reads.                          |
+------------------------------+--------+------------------------------------------------------------------------------+
| Secrets stay out of code,    | pass   | No new variables.                                                            |
| logs, images, telemetry; new |        |                                                                              |
| env vars in .env.example     |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| API contract change: api and | flag   | See below. Release api and web together.                                     |
| web released together        |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| CLAUDE.md, deploy docs and   | pass   | PRD updated; CLAUDE.md gets one line on the paging rule.                     |
| the PRD updated in this unit |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| Decision made or changed     | yes    | ADR 0030, Proposed until the plan is approved.                               |
| (write the ADR now)          |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+

## Flagged concerns
- **Contract change for outside callers.** A read with no `limit` used to return every row; it now returns the first 50 and a `nextCursor`. The web, admin and MCP callers are updated here. A customer using an API key would see only the first page until they follow `nextCursor`. Recommendation: accept this and say so in the release notes and the PRD API section, since an unbounded read is the defect. The alternative (keep "no limit means all" for API keys) leaves the problem in place for them.
- **Status filter is wider than the intent.** The intent named four statuses; the announcements table has seven, so the filter offers all seven in plain words. Recommendation: accept.
- **Size.** About nine pull requests. Each ships alone and leaves the app working; the order is in the plan.

## Open questions resolved
- Counts: total for the current filters only (requirement 2).
- Search scope: title only for announcements and reminders; name fields for channels and partners; address for suppression (requirements 7 to 12).
- Paging style: "Show more" everywhere (requirement 6).
- Channels read: extends the picker query (requirement 8).
- Shared helper: one in api, one in web (Design).
- Small lists: a cap with "Show more", no new filters (requirement 17).
- "Continue" on list rows: out of scope.

## Out of scope
- Numbered pages, sorting by any column the owner picks, saved filters, and exporting a filtered list.
- Searching message bodies.
- A trigram or full-text search index (revisit if a search is slow in practice).
- Changing what any list row shows, other than the Platforms connection card.
