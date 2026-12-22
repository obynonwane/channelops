---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-22
branch: feat/dev-156-announcements-list-at-scale
adr: none
implements: []
external_refs: ["#503", "DEV-156"]
---

# Intent: Every list page at scale

## Problem
The Announcements page loads and shows every announcement in the org (or the chosen Space) at once. The API has no limit or paging
and counts deliveries and confirmations for every row. As an org sends more, the page opens slower, the response grows without bound,
and a draft or an older message is hard to find. There is no search and no way to show only drafts, scheduled or failed messages.

The Channels page has the same problem. `GET /api/channels` returns every channel in the Space or org with no limit, the page renders
every row, and its only filter (Audience) runs in the browser over the rows already loaded. With thousands of channels it is slow and
long, and a channel cannot be found by name or platform.

An audit of the other list pages (read only, 2026-12-22) found the same gap on most of them:

- No limit and no paging: Partners (`listPartnersWithChannelCount`), Reminders, Campaigns, Templates, Suppression list
  (`listBlockedIdentifiers`), Audiences, Spaces, Team, API keys, Labels, Segments (`listSegments`).
- Segments also has a worse form: the partners that match a segment are worked out in the API's memory over every partner in the org
  (`listAllPartners`, then a JavaScript filter), not in the database.
- Capped, so older rows cannot be reached: Conversations (first 100, no paging) and Activity (the page asks for 200 audit rows, no paging).
- Staff admin app: the users search stops at 100 and the orgs list has no cap; neither pages.
- Settings > Platforms (the integrations page): each connected workspace or account lists every one of its channels inline
  (`ConnectionChannels` renders the whole array; Telegram flattens all groups into one list), and the connection reads return all
  channels with them. "Choose channels" for Slack fetches the whole workspace channel list from Slack, 200 per call in a loop
  (`listSlackChannels`), then shows every channel in one scrolling list. With hundreds of channels the page is long and slow, and a
  large workspace makes many Slack calls before anything shows.
- Fine as they are: the audit log, the channel picker, and Analytics (it totals in the database over a date range).

## Proposed outcome
- The list opens with the newest 50 announcements, with "Show more" for the next 50 and a line such as "Showing 50 of 1,240".
- A person can search by title and filter by status (Draft, Scheduled, Sent, Failed), and the two work together.
- The page stays fast with thousands of announcements; delivery and confirmation counts are worked out only for the rows shown.
- Space scoping and who can see what are unchanged; drafts keep their link to continue them.
- The Channels page does the same: 50 at a time with "Show more" and a total, search by channel name, and Audience, Platform and
  Status filters done by the server, so the filters cover all channels and not just the ones loaded. Each row keeps its audiences,
  type, status, score, "Change audiences" and "Partner kit".
- Every list above gets the same behaviour: a first page of 50, "Show more", a total for the current filters, a search or filter that
  runs on the server where the page has something to search by, and no row that cannot be reached.
- The Platforms page shows a connection with a count ("all-nubiapay and 499 more") and the first few channels, with "Show all" that
  pages and searches; "Choose channels" pages through Slack's list and searches, and does not wait for the whole list.
- Segments match partners in the database, with paging, instead of in memory.
- Lists that stay small by nature (Spaces, Team, API keys, Labels, Audiences, Templates, Campaigns) get a generous server cap and
  a "Show more", without new filters.
- It ships as several pull requests, in order: announcements, channels, partners and segments, reminders, suppression list,
  conversations and activity, the Platforms page, the small lists, then the staff admin app.
- A guard so new lists cannot repeat this: a test or lint that fails when a tenant list route returns rows with no limit. Whether
  that needs an ADR is decided in the spec.

## Affected users and systems
- Users: operators, drafters and org admins who look for a message or check on a send.
- Systems: api (the list routes for announcements, channels, partners, segments, reminders, suppression, conversations, audit, campaigns, templates, spaces, team, labels, audiences, api keys, and the staff `/admin/orgs` and `/admin/users`; its service and repository, `listAnnouncements`); web (the page for each list above and the api client); admin (orgs and users pages); possibly an index on announcements (org, created time). SAAS_PRD.md announcements section.
- Governing ADRs: 0017 (layering, `orgId` on every query), 0028 (Space scoping, "not found" never "forbidden").

## Constraints
- Plain language in the UI.
- Other callers of the list (if any) must keep working, or move with it. Api and web are released together.
- A migration, if an index is needed, has UP and DOWN.

## Open questions
Answered by the owner on 2026-12-22 ("accepted"): every recommendation below stands.
- [x] Should the list also show a total count and per-status counts, or only the total for the current filters? Recommendation: total for the current filters only.
- [x] Should search match the message text as well as the title? Recommendation: title only for now.
- [x] Should paging be "Show more" (as the channel picker) or numbered pages? Recommendation: "Show more", for consistency.
- [x] Channels: reuse the filters and paging of the channel picker reads (DEV-153) for the list, or give the list its own read, since it needs more columns (score, type, status)? Recommendation: extend the same repository query so both share one filter and paging code.
- [x] Is one shared paging helper (cursor, page size, total) used by every list, or does each keep its own? Recommendation: one shared helper in api and one shared "Show more" hook in web, so the guard can check for it.
- [x] Do the small lists get paging at all, or only a cap? Recommendation: a cap of 200 with a message when it is reached, and paging only when a list proves to need it.
- [x] Is a "Continue" link on draft rows in the list in scope? Recommendation: no, as agreed in DEV-154; it can follow.

## Acceptance
- With thousands of announcements the first page opens quickly and shows 50, and "Show more" adds the next 50 with no repeats or gaps.
- Searching a title and picking "Draft" shows only matching drafts.
- Every list page named above opens at 50 rows or fewer, and no row in any of them is unreachable at any size.
- With thousands of channels the Channels page shows 50, and searching a name or picking Slack plus an audience narrows across all channels.
