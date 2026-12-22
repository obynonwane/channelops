---
stage: intent
status: draft
author: Claude (for the owner)
created: 2026-12-22
branch: feat/dev-156-announcements-list-at-scale
adr: none
implements: []
external_refs: ["#503", "DEV-156"]
---

# Intent: Announcements and Channels lists at scale

## Problem
The Announcements page loads and shows every announcement in the org (or the chosen Space) at once. The API has no limit or paging
and counts deliveries and confirmations for every row. As an org sends more, the page opens slower, the response grows without bound,
and a draft or an older message is hard to find. There is no search and no way to show only drafts, scheduled or failed messages.

The Channels page has the same problem. `GET /api/channels` returns every channel in the Space or org with no limit, the page renders
every row, and its only filter (Audience) runs in the browser over the rows already loaded. With thousands of channels it is slow and
long, and a channel cannot be found by name or platform.

## Proposed outcome
- The list opens with the newest 50 announcements, with "Show more" for the next 50 and a line such as "Showing 50 of 1,240".
- A person can search by title and filter by status (Draft, Scheduled, Sent, Failed), and the two work together.
- The page stays fast with thousands of announcements; delivery and confirmation counts are worked out only for the rows shown.
- Space scoping and who can see what are unchanged; drafts keep their link to continue them.
- The Channels page does the same: 50 at a time with "Show more" and a total, search by channel name, and Audience, Platform and
  Status filters done by the server, so the filters cover all channels and not just the ones loaded. Each row keeps its audiences,
  type, status, score, "Change audiences" and "Partner kit".
- The work ships as two pull requests: announcements first, then channels.

## Affected users and systems
- Users: operators, drafters and org admins who look for a message or check on a send.
- Systems: api (`GET /api/announcements`, `GET /api/channels`, its service and repository, `listAnnouncements`); web (`announcements/page.tsx`, `channels/page.tsx`, the api client); possibly an index on announcements (org, created time). SAAS_PRD.md announcements section.
- Governing ADRs: 0017 (layering, `orgId` on every query), 0028 (Space scoping, "not found" never "forbidden").

## Constraints
- Plain language in the UI.
- Other callers of the list (if any) must keep working, or move with it. Api and web are released together.
- A migration, if an index is needed, has UP and DOWN.

## Open questions
- [ ] Should the list also show a total count and per-status counts, or only the total for the current filters? Recommendation: total for the current filters only.
- [ ] Should search match the message text as well as the title? Recommendation: title only for now.
- [ ] Should paging be "Show more" (as the channel picker) or numbered pages? Recommendation: "Show more", for consistency.
- [ ] Channels: reuse the filters and paging of the channel picker reads (DEV-153) for the list, or give the list its own read, since it needs more columns (score, type, status)? Recommendation: extend the same repository query so both share one filter and paging code.
- [ ] Is a "Continue" link on draft rows in the list in scope? Recommendation: no, as agreed in DEV-154; it can follow.

## Acceptance
- With thousands of announcements the first page opens quickly and shows 50, and "Show more" adds the next 50 with no repeats or gaps.
- Searching a title and picking "Draft" shows only matching drafts.
- With thousands of channels the Channels page shows 50, and searching a name or picking Slack plus an audience narrows across all channels.
