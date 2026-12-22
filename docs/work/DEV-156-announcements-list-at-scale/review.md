---
stage: review
status: in-progress
---

# Review: DEV-156

## PR 1 (#504): paging helper, guard, indexes, Announcements
`/code-review high`, 8 findings.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | A well-formed cursor with a bad timestamp or uuid became a 500 | Fixed: ids must be uuids, time-sorted lists check the timestamp; test added |
| 2 | The page showed "No announcements yet" before the Space loaded | Fixed: loading starts true; test added |
| 3 | Needs You reads the newest 100 pending approvals, not the oldest | Accepted: more than 100 waiting approvals in one Space is not realistic; revisit with a sort option if it happens |
| 4 | Duplicate check reads the newest sent by creation time | Fixed in part (limit 100); a long-scheduled message sent after 100 newer ones could be missed. Accepted |
| 5 | No index for the org-wide order | Accepted: the existing `announcements_org_idx` (org, created time) serves the org-wide path |
| 6 | Unused indexes in 0106 and no `CONCURRENTLY` | Accepted: the spec and plan call for one migration; the runner is transactional (plan deviation); the tables are small |
| 7 | `announcementsPage` repeated `pageOf` | Fixed |
| 8 | Guard matched the word "limit" in comments | Fixed: comments removed, needs `.limit(` or `limit:`; still a floor |

## PR 2 (#505): Channels
`/code-review high`, 8 findings.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | WhatsApp template pages could lose connections beyond the first 100 channels | Fixed: they read the connections endpoint |
| 2 | An in-row change reset the list to the first page | Fixed: `refresh` re-reads the pages already shown |
| 3 | Onboarding's `channels.list()` with no Space is now Space-scoped for non-admins | Accepted: matches ADR 0028 and the Dashboard |
| 4 | Space auto-assign write ran on every page | Fixed: first page only |
| 5 | No index for the name order | Fixed: migration 0107 |
| 6 | Effectiveness formula in a repository | Fixed: moved to `lib/effectiveness.ts` |
| 7 | A `pending` health row matched neither filter | Fixed: connected means not disconnected; test added |
| 8 | Dashboard used a stand-in `{length}` object | Fixed: `unhealthyCount` |
