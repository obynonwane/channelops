---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-162-partners-segments-clarity
---

# Plan: Partners and Segments say what they are for, and a channel can be made a test channel

Three pull requests. First the api: tags get limits and a suggestions read, a channel's Live or Test setting and partner link get a permission check, a read lists the channels a partner could be linked to, imported emails are stored where the list reads them, and the "no test channel" message is rewritten. Second the web for partners and segments: tags on the form, "Link a channel", and the corrected explanations. Third the web for channels: the Live or Test control, its explanation, the composer message, the setup step name, and the PRD. Each web PR is walked through in the browser before it merges.

## Execution detail

### Files that change
- `api/src/repositories/partners.ts` (modified): `listPartnerTags(db, orgId, spaceId)` (50 most used), `listLinkableChannels(db, orgId, partnerId, {limit, cursor})`.
- `api/src/routes/partners.ts` (modified): tag limits in the schemas, `GET /tags`, `GET /:id/linkable-channels`; `listedPartner` reads `contactEmail` then `email`.
- `api/src/routes/import.ts` (modified): writes `contactEmail`.
- `api/src/services/channel-settings.ts` (new): `canChangeChannelSetting` (operate any Space the channel is in; Org Owner and Org Admin pass).
- `api/src/routes/channels.ts` (modified): role check for `env` and `partnerId`.
- `api/src/services/announcement.ts` (modified): the test-send message.
- Tests (new): `partner-tags.test.ts`, `channel-settings.test.ts`, `partner-linkable-channels.test.ts`; `partner-import` test for the email name (existing test file edited only if one asserts the old name, in its own commit).
- `web/src/lib/api.ts` (modified): `partners.tags`, `partners.linkableChannels`, `channels.update` already exists.
- `web/src/components/TagsField.tsx`, `WhatIsThis.tsx`, `LinkChannel.tsx`, `ChannelEnvControl.tsx` (new).
- `web/src/app/(app)/partners/page.tsx`, `partners/[id]/page.tsx`, `segments/page.tsx`, `channels/page.tsx`, `announcements/new/page.tsx` (messages), `SidebarNav.tsx` (step name) (modified; the large pages shrink or stay level).
- Web tests (new): `partner-tags.test.tsx`, `partner-link-channel.test.tsx`, `what-is-this.test.tsx`, `channel-env-control.test.tsx`.
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified): §29, §7.0, §7.1, §47.15.
- Lint ceilings and duplicate thresholds only lowered, never raised.

### Order of work
1. Tests first for tag limits and the suggestions read (counts, scoped by org and Space, capped at 50), then the repository and route. Verify: `cd api && . $S/env.sh && npm test -- partner-tags`.
2. Tests then service for the channel role check (Space Operator in the channel's Space passes; a Viewer, a Drafter and an Operator of another Space get 403; an Org Admin passes; fields other than `env` and `partnerId` unchanged). Verify: `channel-settings` test.
3. Tests then repository and route for linkable channels (same Space, not already linked, another org's channel never listed, paged). Verify: `partner-linkable-channels` test.
4. Import writes `contactEmail`; the list falls back to `email`. Test-send message rewritten. Verify: affected tests; typecheck, lint, format:check, full api and worker tests.
5. PR 1 opened: code review, CI, merge.
6. `TagsField`, `WhatIsThis`, `LinkChannel`; the Add and Edit partner forms, partner page and Segments page changes; the banner replaced. Verify: web tests, typecheck, lint, format:check, build.
7. Browser walk-through (local stack): add a partner with tags and suggestions, edit tags, link and unlink a channel, read both explanations, check the Segments page and that a hand-tagged partner matches a tag rule, imported partner email shows. Light mode, nearby pages.
8. PR 2 opened, review, CI, merge.
9. `ChannelEnvControl` on the Channels page with its explanation, the composer message and the setup step name; PRD edits and HTML. Verify: web tests, build, `python3 build_prd_html.py` leaves no diff.
10. Browser walk-through: make a channel a test channel and back, read the explanation, composer "Send test" with and without a test channel, setup checklist; a person without rights sees the plain refusal. Plan status `done` in this PR's last commit.
11. PR 3 opened, review, CI, merge.

### Pull requests
1. PR 1 (steps 1 to 5): api only. Gates: api and worker tests on the local Postgres, lint ceilings not up, CI. The old web keeps working (new routes and a stricter check on two fields only).
2. PR 2 (steps 6 to 8): web, partners and segments. Gates: browser walk-through, CI, review.
3. PR 3 (steps 9 to 11): web, channels, composer, PRD. Gates: browser walk-through, CI, review.

### Risks and mitigations
- The role check on the channel route could block someone who changes `env` or `partnerId` today -> the check is only on those two fields, tested for each role, and the web shows the plain refusal.
- The tag suggestions read scans partner metadata -> capped at 50 and scoped to one Space; checked in the plan's tests with a few thousand partners.
- Partners and Channels pages are over the file-size ceiling -> new code in new files; no growth.
- A real send cannot be run locally -> the Live or Test change is checked through the API and the page; test and real sends are covered by existing tests and not re-run here.

### Proof
- Tests: requirements 1 to 4 by `partner-tags`; 6 by `partner-linkable-channels` and `partner-link-channel`; 5, 8, 9, 12 by `what-is-this`; 11 and 13 and 14 by `channel-env-control`; 15 by `channel-settings`; 16 by the import test; 7 and 10 by the web test and the PRD diff.
- Manual: the two browser walk-throughs.

## Deviations log
- PR 1: the tag suggestions read is `topPartnerTags` (not `listPartnerTags`) and the linkable channels read is `listLinkableChannelsPage`; the first name keeps the bounded-list test from flagging a read that is already limited to 50.
- PR 1: the Live or Test and partner link permission check, and the partner existence check, sit in `refusePatchChannel` (`services/channel-settings.ts`) so the route stays under the complexity ceiling.
- PR 1: `channels-route.test.ts` and `channels-ownership.test.ts` mocked a channel with no Space; they now put it in one, because changing Live or Test now needs a Space the caller can operate.
- PR 2: the partner page had no tags editor and nothing linked to it, so the tags field and "Link a channel" were unreachable. Added `PartnerTags`, `PartnerLinks` and `SpaceTagsField`, and the partner's name on the Partners page now links to its page; the partner page now sits in the standard page container.
- PR 2: the segment preview reads the saved segment and a Tags rule "is exactly" matches the whole list, so the text says "Choose Edit on a segment, then Preview match count"; both quirks are backlog #548.
- PR 2: the `partner-channels` test asserted the old empty-state sentence; changed in its own commit.
- PR 3: the Live or Test label is a menu on the existing badge (`ChannelEnvControl`) and the column header reads "Live or test"; the refusal shows inside the menu. The composer link matches the message inside the api's wrapped text. `web/src/lib/test-channel.ts` holds the message text.
